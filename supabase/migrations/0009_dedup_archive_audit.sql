-- توحيد الاسم العربي للمقارنة (همزات، ياء/ألف مقصورة، تاء مربوطة، تشكيل، تطويل)
create or replace function public.norm_ar(t text)
returns text language sql immutable parallel safe set search_path = public as $$
  select translate(regexp_replace(lower(trim(coalesce(t, ''))), E'[\\u064B-\\u0652\\u0640]', '', 'g'), 'أإآىة', 'ااايه');
$$;
create index persons_name_norm_trgm on public.persons using gin (public.norm_ar(full_name) extensions.gin_trgm_ops);

-- البحث عن مرشحين للتكرار (يحترم RLS)
create or replace function public.find_duplicates(p_org uuid, p_name text, p_phone text default null, p_national_id text default null)
returns table (id uuid, full_name text, phone text, national_id text, reason text)
language sql stable set search_path = public, extensions as $$
  select p.id, p.full_name, p.phone, p.national_id,
    case when p_national_id is not null and p.national_id = p_national_id then 'national_id'
         when p_phone is not null and p.phone = p_phone then 'phone'
         else 'name' end
  from public.persons p
  where p.org_id = p_org and p.deleted_at is null and (
    (p_national_id is not null and p.national_id = p_national_id)
    or (p_phone is not null and p.phone = p_phone and similarity(public.norm_ar(p.full_name), public.norm_ar(p_name)) >= 0.3)
    or public.norm_ar(p.full_name) = public.norm_ar(p_name)
    or (public.norm_ar(p.full_name) operator(extensions.%) public.norm_ar(p_name)
        and similarity(public.norm_ar(p.full_name), public.norm_ar(p_name)) >= 0.7))
  limit 10;
$$;

-- أرشفة / استعادة (بدل الحذف النهائي)
create or replace function public.archive_person(p_person uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select org_id into v_org from public.persons where id = p_person;
  if v_org is null or not public.is_staffish(v_org) then raise exception 'not allowed'; end if;
  update public.persons set deleted_at = now() where id = p_person and deleted_at is null;
  update public.students set status = 'archived' where person_id = p_person;
  update public.halaqa_enrollments set ends_on = current_date
    where ends_on is null and student_id in (select id from public.students where person_id = p_person);
  update public.halaqa_teachers set ends_on = current_date where ends_on is null and person_id = p_person;
  insert into public.audit_log (org_id, action, entity, entity_id, details)
  values (v_org, 'archive', 'person', p_person, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.restore_person(p_person uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select org_id into v_org from public.persons where id = p_person;
  if v_org is null or not public.is_staffish(v_org) then raise exception 'not allowed'; end if;
  update public.persons set deleted_at = null where id = p_person;
  update public.students set status = 'active' where person_id = p_person;
  insert into public.audit_log (org_id, action, entity, entity_id) values (v_org, 'restore', 'person', p_person);
end $$;

-- سجل تدقيق تلقائي للتعديل والحذف وتغيير الصلاحيات
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb; v_diff jsonb; v_row jsonb;
begin
  v_row := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old); v_new := to_jsonb(new);
    select jsonb_object_agg(o.key, jsonb_build_object('old', o.value, 'new', n.value)) into v_diff
    from jsonb_each(v_old) o join jsonb_each(v_new) n on n.key = o.key where o.value is distinct from n.value;
    if v_diff is null then return new; end if;
  elsif tg_op = 'DELETE' then v_diff := v_row; end if;
  insert into public.audit_log (org_id, action, entity, entity_id, details)
  values ((v_row->>'org_id')::uuid, lower(tg_op), tg_table_name, (v_row->>'id')::uuid, v_diff);
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger audit_persons after update or delete on public.persons for each row execute function public.audit_row();
create trigger audit_students after update or delete on public.students for each row execute function public.audit_row();
create trigger audit_enrollments after update or delete on public.halaqa_enrollments for each row execute function public.audit_row();
create trigger audit_memberships after insert or update or delete on public.memberships for each row execute function public.audit_row();

revoke all on function public.audit_row() from public, anon, authenticated;
revoke all on function public.norm_ar(text) from public, anon;
revoke all on function public.find_duplicates(uuid, text, text, text) from public, anon;
revoke all on function public.archive_person(uuid, text) from public, anon;
revoke all on function public.restore_person(uuid) from public, anon;
grant execute on function public.norm_ar(text) to authenticated;
grant execute on function public.find_duplicates(uuid, text, text, text) to authenticated;
grant execute on function public.archive_person(uuid, text) to authenticated;
grant execute on function public.restore_person(uuid) to authenticated;
