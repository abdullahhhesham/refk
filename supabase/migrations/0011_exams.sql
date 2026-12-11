-- الامتحانات: إعداد، معايير، مستويات، مشاركون، محكمون، تقييمات، نتائج معتمدة

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  description text,
  kind text not null default 'internal' check (kind in ('internal', 'competition', 'placement')),
  starts_on date,
  ends_on date,
  location text,
  status text not null default 'draft' check (status in ('draft','registration','running','review','approved','closed','cancelled')),
  pass_percent numeric check (pass_percent is null or (pass_percent >= 0 and pass_percent <= 100)),
  honorees int not null default 3 check (honorees >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.exams (org_id, status);

create table public.exam_levels (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  active boolean not null default true
);
create index on public.exam_levels (exam_id);

create table public.exam_criteria (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  max_score numeric not null check (max_score > 0),
  sort int not null default 0
);
create index on public.exam_criteria (exam_id);

create table public.exam_participants (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete restrict,
  student_id uuid references public.students(id) on delete set null,
  level_id uuid references public.exam_levels(id) on delete set null,
  source text not null default 'manual' check (source in ('manual','student','import','halaqa','form')),
  status text not null default 'registered' check (status in ('registered','confirmed','cancelled','excluded')),
  exclusion_reason text,
  registered_at timestamptz not null default now(),
  unique (exam_id, person_id)
);
create index on public.exam_participants (exam_id, level_id);
create index on public.exam_participants (person_id);

create table public.exam_judges (
  exam_id uuid not null references public.exams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (exam_id, user_id)
);

create table public.exam_evaluations (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  participant_id uuid not null references public.exam_participants(id) on delete cascade,
  judge_user_id uuid not null default auth.uid() references auth.users(id),
  status text not null default 'draft' check (status in ('draft','submitted')),
  notes text,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (participant_id, judge_user_id)
);
create index on public.exam_evaluations (exam_id, judge_user_id);

create table public.exam_scores (
  evaluation_id uuid not null references public.exam_evaluations(id) on delete cascade,
  criterion_id uuid not null references public.exam_criteria(id) on delete restrict,
  score numeric not null,
  primary key (evaluation_id, criterion_id)
);

create table public.exam_results (
  participant_id uuid primary key references public.exam_participants(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  total numeric not null,
  max_total numeric not null,
  percent numeric not null,
  status text not null check (status in ('approved','reopened')),
  approved_by uuid,
  approved_at timestamptz,
  updated_at timestamptz not null default now()
);
create index on public.exam_results (exam_id);

create table public.exam_result_history (
  id bigint generated always as identity primary key,
  participant_id uuid not null,
  exam_id uuid not null,
  org_id uuid not null,
  action text not null,
  old_total numeric,
  old_status text,
  reason text,
  by_user uuid default auth.uid(),
  at timestamptz not null default now()
);
create index on public.exam_result_history (exam_id, participant_id);

-- دوال مساعدة
create or replace function public.is_exam_judge(p_exam uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.exam_judges j where j.exam_id = p_exam and j.user_id = auth.uid());
$$;

-- حراسة المعايير: لا تعديل بعد بدء أي تقييم
create or replace function public.criteria_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_exam uuid := coalesce(case when tg_op = 'DELETE' then old.exam_id else new.exam_id end, null);
begin
  if exists (select 1 from public.exam_evaluations where exam_id = v_exam)
     and exists (select 1 from public.exams where id = v_exam) then
    raise exception 'criteria locked';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger criteria_guard_t before insert or update or delete on public.exam_criteria
  for each row execute function public.criteria_guard();

-- حراسة التقييم
create or replace function public.evaluation_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_p record; v_n int; v_c int;
begin
  if tg_op = 'INSERT' then
    select exam_id, org_id, status into v_p from public.exam_participants where id = new.participant_id;
    if v_p is null then raise exception 'participant not found'; end if;
    if v_p.status not in ('registered','confirmed') then raise exception 'participant inactive'; end if;
    new.exam_id := v_p.exam_id; new.org_id := v_p.org_id;
  else
    new.participant_id := old.participant_id; new.judge_user_id := old.judge_user_id;
    new.exam_id := old.exam_id; new.org_id := old.org_id;
    if old.status = 'submitted' and new.status = 'submitted' then raise exception 'evaluation submitted'; end if;
  end if;
  if exists (select 1 from public.exams where id = new.exam_id and status in ('closed','cancelled')) then
    raise exception 'exam closed';
  end if;
  if exists (select 1 from public.exam_results where participant_id = new.participant_id and status = 'approved') then
    raise exception 'result approved';
  end if;
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status <> 'submitted') then
    select count(*) into v_n from public.exam_criteria where exam_id = new.exam_id;
    if tg_op = 'INSERT' then v_c := 0;
    else select count(*) into v_c from public.exam_scores where evaluation_id = new.id; end if;
    if v_n = 0 or v_c <> v_n then raise exception 'incomplete scores'; end if;
    new.submitted_at := now();
  end if;
  return new;
end $$;
create trigger evaluation_guard_t before insert or update on public.exam_evaluations
  for each row execute function public.evaluation_guard();

-- حراسة الدرجة
create or replace function public.score_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_e record; v_c record;
begin
  select exam_id, participant_id, status into v_e from public.exam_evaluations where id = new.evaluation_id;
  select exam_id, max_score into v_c from public.exam_criteria where id = new.criterion_id;
  if v_e is null or v_c is null or v_c.exam_id <> v_e.exam_id then raise exception 'criterion mismatch'; end if;
  if v_e.status = 'submitted' then raise exception 'evaluation submitted'; end if;
  if new.score < 0 or new.score > v_c.max_score then raise exception 'score out of range'; end if;
  if exists (select 1 from public.exam_results where participant_id = v_e.participant_id and status = 'approved') then
    raise exception 'result approved';
  end if;
  return new;
end $$;
create trigger score_guard_t before insert or update on public.exam_scores
  for each row execute function public.score_guard();

-- RLS
alter table public.exams enable row level security;
alter table public.exam_levels enable row level security;
alter table public.exam_criteria enable row level security;
alter table public.exam_participants enable row level security;
alter table public.exam_judges enable row level security;
alter table public.exam_evaluations enable row level security;
alter table public.exam_scores enable row level security;
alter table public.exam_results enable row level security;
alter table public.exam_result_history enable row level security;

create policy exams_sel on public.exams for select to authenticated using (public.is_staffish(org_id) or public.is_exam_judge(id));
create policy exams_ins on public.exams for insert to authenticated with check (public.is_staffish(org_id));
create policy exams_upd on public.exams for update to authenticated using (public.is_staffish(org_id)) with check (public.is_staffish(org_id));
create policy exams_del on public.exams for delete to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.org_role[]) and status = 'draft');

do $$
declare t text;
begin
  foreach t in array array['exam_levels','exam_criteria','exam_participants'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_staffish(org_id) or public.is_exam_judge(exam_id))', t || '_sel', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_staffish(org_id))', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_staffish(org_id)) with check (public.is_staffish(org_id))', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_staffish(org_id))', t || '_del', t);
  end loop;
end $$;

create policy judges_sel on public.exam_judges for select to authenticated using (public.is_staffish(org_id) or user_id = (select auth.uid()));
create policy judges_del on public.exam_judges for delete to authenticated using (public.has_role(org_id, array['owner','admin']::public.org_role[]));

create policy eval_sel on public.exam_evaluations for select to authenticated
  using (public.is_staffish(org_id) or (judge_user_id = (select auth.uid()) and public.is_exam_judge(exam_id)));
create policy eval_ins on public.exam_evaluations for insert to authenticated
  with check (public.is_staffish(org_id) or (judge_user_id = (select auth.uid()) and public.is_exam_judge(exam_id)));
create policy eval_upd on public.exam_evaluations for update to authenticated
  using (public.is_staffish(org_id) or (judge_user_id = (select auth.uid()) and public.is_exam_judge(exam_id)));

create policy scores_sel on public.exam_scores for select to authenticated
  using (exists (select 1 from public.exam_evaluations ev where ev.id = evaluation_id
        and (public.is_staffish(ev.org_id) or ev.judge_user_id = (select auth.uid()))));
create policy scores_ins on public.exam_scores for insert to authenticated
  with check (exists (select 1 from public.exam_evaluations ev where ev.id = evaluation_id
        and (public.is_staffish(ev.org_id) or (ev.judge_user_id = (select auth.uid()) and public.is_exam_judge(ev.exam_id)))));
create policy scores_upd on public.exam_scores for update to authenticated
  using (exists (select 1 from public.exam_evaluations ev where ev.id = evaluation_id
        and (public.is_staffish(ev.org_id) or (ev.judge_user_id = (select auth.uid()) and public.is_exam_judge(ev.exam_id)))));

create policy results_sel on public.exam_results for select to authenticated using (public.is_staffish(org_id));
create policy rhist_sel on public.exam_result_history for select to authenticated
  using (public.has_role(org_id, array['owner','admin','supervisor']::public.org_role[]));

-- النتائج والتاريخ تُكتب عبر الدوال فقط
revoke insert, update, delete on public.exam_results, public.exam_result_history from authenticated;
revoke insert, update on public.exam_judges from authenticated;

-- المحكم يرى أسماء مشاركي امتحاناته فقط
create policy persons_judge_sel on public.persons for select to authenticated
  using (exists (select 1 from public.exam_participants ep join public.exam_judges ej on ej.exam_id = ep.exam_id
                 where ep.person_id = persons.id and ej.user_id = (select auth.uid())));

-- سجل التدقيق للامتحانات
create trigger audit_exams after update or delete on public.exams for each row execute function public.audit_row();

-- تكليف محكم بإيميله (للمالك والمدير)
create or replace function public.assign_judge(p_exam uuid, p_email text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_org uuid; v_user uuid;
begin
  select org_id into v_org from public.exams where id = p_exam;
  if v_org is null or not public.has_role(v_org, array['owner','admin']::public.org_role[]) then raise exception 'not allowed'; end if;
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then raise exception 'user not found'; end if;
  insert into public.exam_judges (exam_id, user_id, org_id) values (p_exam, v_user, v_org) on conflict do nothing;
  insert into public.memberships (org_id, user_id, role)
  select v_org, v_user, 'judge'
  where not exists (select 1 from public.memberships m where m.org_id = v_org and m.user_id = v_user);
end $$;

-- اعتماد نتيجة مشارك: متوسط التقييمات المُسلَّمة المكتملة
create or replace function public.approve_result(p_participant uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_p record; v_n int; v_max numeric; v_cnt int; v_avg numeric; v_old record;
begin
  select exam_id, org_id, status into v_p from public.exam_participants where id = p_participant;
  if v_p is null or not public.is_staffish(v_p.org_id) then raise exception 'not allowed'; end if;
  if v_p.status not in ('registered','confirmed') then raise exception 'participant inactive'; end if;
  if exists (select 1 from public.exams where id = v_p.exam_id and status in ('closed','cancelled')) then raise exception 'exam closed'; end if;
  select count(*), coalesce(sum(max_score), 0) into v_n, v_max from public.exam_criteria where exam_id = v_p.exam_id;
  select count(*), avg(t.tot) into v_cnt, v_avg from (
    select sum(s.score) tot from public.exam_evaluations ev join public.exam_scores s on s.evaluation_id = ev.id
    where ev.participant_id = p_participant and ev.status = 'submitted'
    group by ev.id having count(s.criterion_id) = v_n) t;
  if v_n = 0 or v_cnt = 0 then raise exception 'no submitted evaluation'; end if;
  select total, status into v_old from public.exam_results where participant_id = p_participant;
  insert into public.exam_results (participant_id, exam_id, org_id, total, max_total, percent, status, approved_by, approved_at)
  values (p_participant, v_p.exam_id, v_p.org_id, round(v_avg, 2), v_max, round(v_avg / v_max * 100, 2), 'approved', auth.uid(), now())
  on conflict (participant_id) do update set total = excluded.total, max_total = excluded.max_total, percent = excluded.percent,
    status = 'approved', approved_by = auth.uid(), approved_at = now(), updated_at = now();
  insert into public.exam_result_history (participant_id, exam_id, org_id, action, old_total, old_status)
  values (p_participant, v_p.exam_id, v_p.org_id, 'approve', v_old.total, v_old.status);
end $$;

-- إعادة فتح نتيجة معتمدة (سبب إجباري، للمالك والمدير)
create or replace function public.reopen_result(p_participant uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_p record; v_r record;
begin
  select exam_id, org_id into v_p from public.exam_participants where id = p_participant;
  if v_p is null or not public.has_role(v_p.org_id, array['owner','admin']::public.org_role[]) then raise exception 'not allowed'; end if;
  if p_reason is null or btrim(p_reason) = '' then raise exception 'reason required'; end if;
  if exists (select 1 from public.exams where id = v_p.exam_id and status in ('closed','cancelled')) then raise exception 'exam closed'; end if;
  select total, status into v_r from public.exam_results where participant_id = p_participant and status = 'approved';
  if v_r is null then raise exception 'not approved'; end if;
  update public.exam_results set status = 'reopened', updated_at = now() where participant_id = p_participant;
  insert into public.exam_result_history (participant_id, exam_id, org_id, action, old_total, old_status, reason)
  values (p_participant, v_p.exam_id, v_p.org_id, 'reopen', v_r.total, v_r.status, p_reason);
end $$;

-- استبعاد مشارك بقرار موثق
create or replace function public.exclude_participant(p_participant uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_p record;
begin
  select exam_id, org_id into v_p from public.exam_participants where id = p_participant;
  if v_p is null or not public.is_staffish(v_p.org_id) then raise exception 'not allowed'; end if;
  if p_reason is null or btrim(p_reason) = '' then raise exception 'reason required'; end if;
  update public.exam_participants set status = 'excluded', exclusion_reason = p_reason where id = p_participant;
  insert into public.audit_log (org_id, action, entity, entity_id, details)
  values (v_p.org_id, 'exclude', 'exam_participant', p_participant, jsonb_build_object('reason', p_reason));
end $$;

-- إغلاق الامتحان: يمنع وجود نتائج غير معتمدة إلا بموافقة استثنائية مسببة
create or replace function public.close_exam(p_exam uuid, p_force boolean default false, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_pending int;
begin
  select org_id into v_org from public.exams where id = p_exam;
  if v_org is null or not public.has_role(v_org, array['owner','admin']::public.org_role[]) then raise exception 'not allowed'; end if;
  select count(*) into v_pending from public.exam_participants ep
  where ep.exam_id = p_exam and ep.status in ('registered','confirmed')
    and not exists (select 1 from public.exam_results r where r.participant_id = ep.id and r.status = 'approved');
  if v_pending > 0 and not p_force then raise exception 'pending:%', v_pending; end if;
  if p_force and v_pending > 0 and (p_reason is null or btrim(p_reason) = '') then raise exception 'reason required'; end if;
  update public.exams set status = 'closed' where id = p_exam;
  insert into public.audit_log (org_id, action, entity, entity_id, details)
  values (v_org, 'close', 'exam', p_exam, jsonb_build_object('pending', v_pending, 'force', p_force, 'reason', p_reason));
end $$;

-- الترتيب: لا يظهر ترتيب لمستوى قبل اعتماد كل نتائجه
create or replace function public.exam_ranking(p_exam uuid)
returns table (level_id uuid, level_name text, participant_id uuid, full_name text, total numeric, percent numeric, rank int, tied boolean, level_complete boolean)
language sql stable set search_path = public as $$
  with part as (
    select ep.id pid, ep.level_id lid, p.full_name, r.total, r.percent, (r.status = 'approved') ok
    from public.exam_participants ep join public.persons p on p.id = ep.person_id
    left join public.exam_results r on r.participant_id = ep.id
    where ep.exam_id = p_exam and ep.status in ('registered','confirmed')
  ), lv as (
    select lid, bool_and(coalesce(ok, false)) complete from part group by lid
  )
  select part.lid, l.name, part.pid, part.full_name, part.total, part.percent,
    case when lv.complete then (rank() over (partition by part.lid order by part.total desc))::int end,
    case when lv.complete then count(*) over (partition by part.lid, part.total) > 1 else false end,
    lv.complete
  from part join lv on lv.lid is not distinct from part.lid
  left join public.exam_levels l on l.id = part.lid
  order by l.name nulls first, 7 nulls last, part.full_name;
$$;

revoke all on function public.is_exam_judge(uuid) from public, anon;
revoke all on function public.criteria_guard() from public, anon, authenticated;
revoke all on function public.evaluation_guard() from public, anon, authenticated;
revoke all on function public.score_guard() from public, anon, authenticated;
revoke all on function public.assign_judge(uuid, text) from public, anon;
revoke all on function public.approve_result(uuid) from public, anon;
revoke all on function public.reopen_result(uuid, text) from public, anon;
revoke all on function public.exclude_participant(uuid, text) from public, anon;
revoke all on function public.close_exam(uuid, boolean, text) from public, anon;
revoke all on function public.exam_ranking(uuid) from public, anon;
grant execute on function public.is_exam_judge(uuid) to authenticated;
grant execute on function public.assign_judge(uuid, text) to authenticated;
grant execute on function public.approve_result(uuid) to authenticated;
grant execute on function public.reopen_result(uuid, text) to authenticated;
grant execute on function public.exclude_participant(uuid, text) to authenticated;
grant execute on function public.close_exam(uuid, boolean, text) to authenticated;
grant execute on function public.exam_ranking(uuid) to authenticated;
