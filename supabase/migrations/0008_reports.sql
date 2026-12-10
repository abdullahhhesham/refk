-- موضع الآية من بداية المصحف (1..6236)
create or replace function public.ayah_pos(p_surah int, p_ayah int)
returns int language sql stable set search_path = public as $$
  select coalesce(sum(ayah_count), 0)::int + p_ayah from public.quran_surahs where id < p_surah;
$$;

-- كشف الحلقة لفترة (يحترم RLS لأنه security invoker)
create or replace function public.halaqa_report(p_halaqa uuid, p_from date, p_to date)
returns table (student_id uuid, full_name text, present int, absent int, excused int, late int, recitations int, new_ayahs int)
language sql stable set search_path = public as $$
  with st as (
    select distinct e.student_id from public.halaqa_enrollments e
    where e.halaqa_id = p_halaqa and e.starts_on <= p_to and (e.ends_on is null or e.ends_on >= p_from)
  )
  select st.student_id, p.full_name,
    coalesce(att.pr, 0), coalesce(att.ab, 0), coalesce(att.ex, 0), coalesce(att.la, 0),
    coalesce(rec.cnt, 0), coalesce(rec.ayahs, 0)
  from st
  join public.students s on s.id = st.student_id
  join public.persons p on p.id = s.person_id
  left join lateral (
    select count(*) filter (where a.status = 'present')::int pr, count(*) filter (where a.status = 'absent')::int ab,
           count(*) filter (where a.status = 'excused')::int ex, count(*) filter (where a.status = 'late')::int la
    from public.attendance a join public.sessions se on se.id = a.session_id
    where a.student_id = st.student_id and se.halaqa_id = p_halaqa and se.held_on between p_from and p_to
  ) att on true
  left join lateral (
    select count(*)::int cnt,
      coalesce(sum(public.ayah_pos(r.surah_to, r.ayah_to) - public.ayah_pos(r.surah_from, r.ayah_from) + 1)
               filter (where r.kind = 'new'), 0)::int ayahs
    from public.recitations r
    where r.student_id = st.student_id and r.halaqa_id = p_halaqa and r.status = 'completed' and r.held_on between p_from and p_to
  ) rec on true
  order by p.full_name;
$$;
revoke all on function public.ayah_pos(int, int) from public, anon;
revoke all on function public.halaqa_report(uuid, date, date) from public, anon;
grant execute on function public.ayah_pos(int, int) to authenticated;
grant execute on function public.halaqa_report(uuid, date, date) to authenticated;
