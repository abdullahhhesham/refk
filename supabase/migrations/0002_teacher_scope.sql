-- ربط الشخص بحساب دخول (للمحفظ)، وتقييد رؤية المحفظ بحلقاته الحالية فقط
alter table public.persons add column user_id uuid references auth.users(id) on delete set null;
create unique index persons_user_uq on public.persons (org_id, user_id) where user_id is not null;

create or replace function public.is_staffish(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(p_org, array['owner','admin','supervisor','staff']::public.org_role[]);
$$;

create or replace function public.my_halaqat(p_org uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select ht.halaqa_id
  from public.halaqa_teachers ht
  join public.persons p on p.id = ht.person_id
  where ht.org_id = p_org and p.user_id = auth.uid()
    and ht.starts_on <= current_date and (ht.ends_on is null or ht.ends_on >= current_date);
$$;

revoke all on function public.is_staffish(uuid) from public, anon;
revoke all on function public.my_halaqat(uuid) from public, anon;
grant execute on function public.is_staffish(uuid) to authenticated;
grant execute on function public.my_halaqat(uuid) to authenticated;

drop policy halaqat_sel on public.halaqat;
drop policy persons_sel on public.persons;
drop policy students_sel on public.students;
drop policy halaqa_enrollments_sel on public.halaqa_enrollments;
drop policy halaqa_teachers_sel on public.halaqa_teachers;

create policy halaqat_sel on public.halaqat for select to authenticated
  using (public.is_staffish(org_id) or id in (select public.my_halaqat(org_id)));

create policy halaqa_enrollments_sel on public.halaqa_enrollments for select to authenticated
  using (public.is_staffish(org_id) or halaqa_id in (select public.my_halaqat(org_id)));

create policy students_sel on public.students for select to authenticated
  using (public.is_staffish(org_id) or exists (
    select 1 from public.halaqa_enrollments e
    where e.student_id = students.id and e.halaqa_id in (select public.my_halaqat(org_id))
      and e.starts_on <= current_date and (e.ends_on is null or e.ends_on >= current_date)));

create policy persons_sel on public.persons for select to authenticated
  using (public.is_staffish(org_id) or user_id = auth.uid() or exists (
    select 1 from public.students s
    join public.halaqa_enrollments e on e.student_id = s.id
    where s.person_id = persons.id and e.halaqa_id in (select public.my_halaqat(persons.org_id))
      and e.starts_on <= current_date and (e.ends_on is null or e.ends_on >= current_date)));

create policy halaqa_teachers_sel on public.halaqa_teachers for select to authenticated
  using (public.is_staffish(org_id) or halaqa_id in (select public.my_halaqat(org_id)));
