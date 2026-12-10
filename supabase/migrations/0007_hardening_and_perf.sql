-- 1) دوال التريجر لا يجب استدعاؤها كـ RPC
revoke all on function public.attendance_guard() from public, anon, authenticated;
revoke all on function public.recitation_guard() from public, anon, authenticated;

-- 2) نقل pg_trgm خارج public
create schema if not exists extensions;
do $$ begin if (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm') <> 'extensions' then alter extension pg_trgm set schema extensions; end if; end $$;

-- 3) تقسيم سياسات ALL إلى insert/update/delete لتفادي ازدواج سياسات SELECT
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname, qual, with_check
           from pg_policies where schemaname = 'public' and cmd = 'ALL' loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    execute format('create policy %I on %I.%I for insert to authenticated with check (%s)',
      p.policyname || '_ins', p.schemaname, p.tablename, coalesce(p.with_check, p.qual));
    execute format('create policy %I on %I.%I for update to authenticated using (%s) with check (%s)',
      p.policyname || '_upd', p.schemaname, p.tablename, p.qual, coalesce(p.with_check, p.qual));
    execute format('create policy %I on %I.%I for delete to authenticated using (%s)',
      p.policyname || '_del', p.schemaname, p.tablename, p.qual);
  end loop;
end $$;

-- 4) تقييم auth.uid() مرة واحدة لكل استعلام
drop policy mem_select on public.memberships;
create policy mem_select on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role(org_id, array['owner','admin']::public.org_role[]));

drop policy persons_sel on public.persons;
create policy persons_sel on public.persons for select to authenticated
  using (public.is_staffish(org_id) or user_id = (select auth.uid()) or exists (
    select 1 from public.students s
    join public.halaqa_enrollments e on e.student_id = s.id
    where s.person_id = persons.id and e.halaqa_id in (select public.my_halaqat(persons.org_id))
      and e.starts_on <= current_date and (e.ends_on is null or e.ends_on >= current_date)));
