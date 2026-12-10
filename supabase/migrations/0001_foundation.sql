-- رِفْق — المرحلة 1: الأساس (مؤسسات، مقارئ، حلقات، أشخاص، طلاب، أولياء أمور، عضويات)
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create type public.org_role as enum ('owner', 'admin', 'supervisor', 'teacher', 'staff');
create type public.gender_t as enum ('male', 'female');

-- المؤسسات
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  settings jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- المقارئ / الفروع
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  address text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.locations (org_id);

-- الحلقات
create table public.halaqat (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
  name text not null,
  settings jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.halaqat (org_id, location_id);

-- عضويات المستخدمين (حساب دخول ↔ مؤسسة ↔ دور ↔ نطاق اختياري)
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.org_role not null,
  location_id uuid references public.locations(id) on delete cascade,
  halaqa_id uuid references public.halaqat(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (org_id, user_id, role, location_id, halaqa_id)
);
create index on public.memberships (user_id);
create index on public.memberships (org_id);

-- الأشخاص (طالب، ولي أمر، محفظ … نفس السجل بدور مختلف)
create table public.persons (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null,
  national_id text,
  birth_date date,
  gender public.gender_t,
  phone text,
  notes text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.persons (org_id);
create index persons_name_trgm on public.persons using gin (full_name extensions.gin_trgm_ops);
create unique index persons_national_id_uq on public.persons (org_id, national_id) where national_id is not null and deleted_at is null;

-- ملف الطالب (بدون حساب دخول)
create table public.students (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  status text not null default 'active',
  joined_on date not null default current_date,
  created_at timestamptz not null default now(),
  unique (org_id, person_id)
);
create index on public.students (org_id);

-- أولياء الأمور
create table public.student_guardians (
  student_id uuid not null references public.students(id) on delete cascade,
  guardian_person_id uuid not null references public.persons(id) on delete cascade,
  relation text,
  is_primary boolean not null default false,
  primary key (student_id, guardian_person_id)
);

-- انتساب الطالب للحلقة بتواريخ (يحفظ التاريخ عند النقل)
create table public.halaqa_enrollments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  halaqa_id uuid not null references public.halaqat(id) on delete cascade,
  starts_on date not null default current_date,
  ends_on date,
  check (ends_on is null or ends_on >= starts_on)
);
create index on public.halaqa_enrollments (org_id, halaqa_id);
create index on public.halaqa_enrollments (student_id);

-- تكليف المحفظ بالحلقة بتواريخ
create table public.halaqa_teachers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  halaqa_id uuid not null references public.halaqat(id) on delete cascade,
  starts_on date not null default current_date,
  ends_on date,
  check (ends_on is null or ends_on >= starts_on)
);
create index on public.halaqa_teachers (org_id, halaqa_id);

-- سجل التدقيق
create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid references public.organizations(id) on delete cascade,
  actor uuid default auth.uid(),
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb,
  at timestamptz not null default now()
);
create index on public.audit_log (org_id, at desc);

-- دوال الصلاحيات
create or replace function public.is_member(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = auth.uid());
$$;

create or replace function public.has_role(p_org uuid, p_roles public.org_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m
                 where m.org_id = p_org and m.user_id = auth.uid() and m.role = any (p_roles));
$$;

-- إنشاء مؤسسة جديدة + تعيين المنشئ مالكاً
create or replace function public.create_organization(p_name text, p_slug text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.organizations (name, slug) values (p_name, p_slug) returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  return v_org;
end $$;
revoke all on function public.create_organization(text, text) from public, anon;
grant execute on function public.create_organization(text, text) to authenticated;

revoke all on function public.is_member(uuid) from public, anon;
revoke all on function public.has_role(uuid, public.org_role[]) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.org_role[]) to authenticated;

-- RLS
alter table public.organizations enable row level security;
alter table public.locations enable row level security;
alter table public.halaqat enable row level security;
alter table public.memberships enable row level security;
alter table public.persons enable row level security;
alter table public.students enable row level security;
alter table public.student_guardians enable row level security;
alter table public.halaqa_enrollments enable row level security;
alter table public.halaqa_teachers enable row level security;
alter table public.audit_log enable row level security;

create policy org_select on public.organizations for select to authenticated using (public.is_member(id));
create policy org_update on public.organizations for update to authenticated
  using (public.has_role(id, array['owner','admin']::public.org_role[]));

create policy mem_select on public.memberships for select to authenticated
  using (user_id = auth.uid() or public.has_role(org_id, array['owner','admin']::public.org_role[]));
create policy mem_write on public.memberships for all to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.org_role[]))
  with check (public.has_role(org_id, array['owner','admin']::public.org_role[]));

-- جداول بيانات المؤسسة: قراءة للأعضاء، كتابة للمالك/المدير/المشرف/الموظف
do $$
declare t text;
begin
  foreach t in array array['locations','halaqat','persons','students','halaqa_enrollments','halaqa_teachers'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_member(org_id))', t || '_sel', t);
    execute format($f$create policy %I on public.%I for all to authenticated
      using (public.has_role(org_id, array['owner','admin','supervisor','staff']::public.org_role[]))
      with check (public.has_role(org_id, array['owner','admin','supervisor','staff']::public.org_role[]))$f$, t || '_wr', t);
  end loop;
end $$;

create policy guardians_sel on public.student_guardians for select to authenticated
  using (exists (select 1 from public.students s where s.id = student_id and public.is_member(s.org_id)));
create policy guardians_wr on public.student_guardians for all to authenticated
  using (exists (select 1 from public.students s where s.id = student_id
         and public.has_role(s.org_id, array['owner','admin','supervisor','staff']::public.org_role[])))
  with check (exists (select 1 from public.students s where s.id = student_id
         and public.has_role(s.org_id, array['owner','admin','supervisor','staff']::public.org_role[])));

create policy audit_sel on public.audit_log for select to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.org_role[]));
