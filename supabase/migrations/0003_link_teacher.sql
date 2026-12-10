-- ربط محفظ بحساب دخول موجود (بإيميله) ومنحه دور محفظ. للمالك/المدير فقط.
create or replace function public.link_teacher_account(p_person uuid, p_email text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_org uuid; v_user uuid;
begin
  select org_id into v_org from public.persons where id = p_person;
  if v_org is null then raise exception 'person not found'; end if;
  if not public.has_role(v_org, array['owner','admin']::public.org_role[]) then
    raise exception 'not allowed';
  end if;
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then raise exception 'user not found'; end if;
  update public.persons set user_id = v_user where id = p_person;
  insert into public.memberships (org_id, user_id, role)
  select v_org, v_user, 'teacher'
  where not exists (select 1 from public.memberships m
                    where m.org_id = v_org and m.user_id = v_user and m.role = 'teacher');
end $$;
revoke all on function public.link_teacher_account(uuid, text) from public, anon;
grant execute on function public.link_teacher_account(uuid, text) to authenticated;
