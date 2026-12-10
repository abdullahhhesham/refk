-- مرجع السور
create table public.quran_surahs (
  id smallint primary key,
  name_ar text not null,
  ayah_count smallint not null
);
alter table public.quran_surahs enable row level security;
create policy surahs_sel on public.quran_surahs for select to authenticated using (true);
revoke insert, update, delete on public.quran_surahs from authenticated;

create type public.attendance_status as enum ('present', 'absent', 'excused', 'late');

-- الجلسات
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  halaqa_id uuid not null references public.halaqat(id) on delete cascade,
  held_on date not null default current_date,
  kind text not null default 'regular' check (kind in ('regular', 'makeup', 'extra')),
  status text not null default 'held' check (status in ('held', 'cancelled')),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (halaqa_id, held_on, kind)
);
create index on public.sessions (org_id, held_on);

-- الحضور (سجل واحد لكل طالب في الجلسة)
create table public.attendance (
  session_id uuid not null references public.sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  halaqa_id uuid not null references public.halaqat(id) on delete cascade,
  status public.attendance_status not null,
  reason text,
  recorded_by uuid default auth.uid(),
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (session_id, student_id)
);
create index on public.attendance (student_id);

create table public.attendance_history (
  id bigint generated always as identity primary key,
  session_id uuid not null,
  student_id uuid not null,
  old_status public.attendance_status,
  new_status public.attendance_status,
  old_reason text,
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default now()
);

create or replace function public.attendance_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select org_id, halaqa_id, status into s from public.sessions where id = new.session_id;
  if s is null then raise exception 'session not found'; end if;
  if s.status = 'cancelled' then raise exception 'session cancelled'; end if;
  new.org_id := s.org_id; new.halaqa_id := s.halaqa_id;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if old.status is distinct from new.status or old.reason is distinct from new.reason then
      insert into public.attendance_history (session_id, student_id, old_status, new_status, old_reason)
      values (old.session_id, old.student_id, old.status, new.status, old.reason);
    end if;
  end if;
  return new;
end $$;
create trigger attendance_guard_t before insert or update on public.attendance
  for each row execute function public.attendance_guard();

-- التسميع
create table public.recitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  halaqa_id uuid not null references public.halaqat(id) on delete cascade,
  held_on date not null default current_date,         -- تاريخ حدوث التسميع
  recorded_at timestamptz not null default now(),      -- تاريخ التسجيل
  recorded_by uuid default auth.uid(),
  kind text not null default 'new',                    -- new / near_review / far_review / consolidation / exam
  surah_from smallint not null references public.quran_surahs(id),
  ayah_from smallint not null,
  surah_to smallint not null references public.quran_surahs(id),
  ayah_to smallint not null,
  rating text,
  notes text,
  next_assignment text,
  status text not null default 'completed' check (status in ('draft', 'completed', 'voided'))
);
create index on public.recitations (org_id, student_id, held_on desc);
create index on public.recitations (halaqa_id, held_on);

create or replace function public.recitation_guard() returns trigger
language plpgsql set search_path = public as $$
declare cf int; ct int;
begin
  select ayah_count into cf from public.quran_surahs where id = new.surah_from;
  select ayah_count into ct from public.quran_surahs where id = new.surah_to;
  if new.ayah_from < 1 or new.ayah_from > cf then raise exception 'invalid ayah_from'; end if;
  if new.ayah_to < 1 or new.ayah_to > ct then raise exception 'invalid ayah_to'; end if;
  if new.surah_to < new.surah_from or (new.surah_to = new.surah_from and new.ayah_to < new.ayah_from) then
    raise exception 'reversed range';
  end if;
  return new;
end $$;
create trigger recitation_guard_t before insert or update on public.recitations
  for each row execute function public.recitation_guard();

-- RLS: موظفو المؤسسة يرون ويكتبون الكل، والمحفظ يرى ويكتب لحلقاته الحالية فقط
alter table public.sessions enable row level security;
alter table public.attendance enable row level security;
alter table public.attendance_history enable row level security;
alter table public.recitations enable row level security;

do $$
declare t text;
begin
  foreach t in array array['sessions','attendance','recitations'] loop
    execute format($f$create policy %I on public.%I for select to authenticated
      using (public.is_staffish(org_id) or halaqa_id in (select public.my_halaqat(org_id)))$f$, t || '_sel', t);
    execute format($f$create policy %I on public.%I for all to authenticated
      using (public.is_staffish(org_id) or halaqa_id in (select public.my_halaqat(org_id)))
      with check (public.is_staffish(org_id) or halaqa_id in (select public.my_halaqat(org_id)))$f$, t || '_wr', t);
  end loop;
end $$;

create policy att_hist_sel on public.attendance_history for select to authenticated
  using (exists (select 1 from public.sessions s where s.id = session_id and public.has_role(s.org_id, array['owner','admin','supervisor']::public.org_role[])));
