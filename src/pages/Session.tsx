import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { loadOrgSettings, resolveSettings, type OrgSettings } from "../lib/settings";

type Halaqa = { id: string; name: string };
type Surah = { id: number; name_ar: string; ayah_count: number };
type Student = { student_id: string; name: string };
type Status = "present" | "absent" | "excused" | "late";
type SessionRow = { id: string; status: "held" | "cancelled" };

const STATUS: [Status, string][] = [["present", "حاضر"], ["absent", "غائب"], ["excused", "بعذر"], ["late", "متأخر"]];
const today = () => new Date().toISOString().slice(0, 10);

export default function Session({ orgId }: { orgId: string }) {
  const [halaqat, setHalaqat] = useState<Halaqa[]>([]);
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [halaqaId, setHalaqaId] = useState("");
  const [date, setDate] = useState(today());
  const [session, setSession] = useState<SessionRow | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [marks, setMarks] = useState<Record<string, Status>>({});
  const [recOpen, setRecOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [cfg, setCfg] = useState<OrgSettings>(resolveSettings(null));

  useEffect(() => {
    supabase.from("halaqat").select("id, name").eq("org_id", orgId).order("name").then(({ data }) => setHalaqat((data as Halaqa[]) ?? []));
    loadOrgSettings(orgId).then((r) => setCfg(r.settings));
    supabase.from("quran_surahs").select("id, name_ar, ayah_count").order("id").then(({ data }) => setSurahs((data as Surah[]) ?? []));
  }, [orgId]);

  const load = useCallback(async () => {
    setSession(null); setStudents([]); setMarks({}); setRecOpen(null);
    if (!halaqaId) return;
    const [en, se] = await Promise.all([
      supabase.from("halaqa_enrollments").select("student_id, students(persons(full_name))")
        .eq("halaqa_id", halaqaId).lte("starts_on", date).or(`ends_on.is.null,ends_on.gte.${date}`),
      supabase.from("sessions").select("id, status").eq("halaqa_id", halaqaId).eq("held_on", date).eq("kind", "regular").maybeSingle(),
    ]);
    const list = ((en.data ?? []) as unknown as { student_id: string; students: { persons: { full_name: string } } | null }[])
      .map((r) => ({ student_id: r.student_id, name: r.students?.persons?.full_name ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name, "ar"));
    setStudents(list);
    const s = se.data as SessionRow | null;
    setSession(s);
    if (s) {
      const a = await supabase.from("attendance").select("student_id, status").eq("session_id", s.id);
      setMarks(Object.fromEntries(((a.data ?? []) as { student_id: string; status: Status }[]).map((x) => [x.student_id, x.status])));
    }
  }, [halaqaId, date]);
  useEffect(() => { load(); }, [load]);

  async function ensureSession(): Promise<SessionRow | null> {
    if (session) return session;
    const { data, error } = await supabase.from("sessions").insert({ org_id: orgId, halaqa_id: halaqaId, held_on: date }).select("id, status").single();
    if (error) { setMsg("تعذر فتح الجلسة"); return null; }
    setSession(data as SessionRow); return data as SessionRow;
  }

  async function saveAttendance() {
    setMsg("");
    const s = await ensureSession(); if (!s) return;
    const rows = Object.entries(marks).map(([student_id, status]) => ({ session_id: s.id, student_id, status }));
    if (!rows.length) return setMsg("لم تحدد أي حالة");
    const { error } = await supabase.from("attendance").upsert(rows, { onConflict: "session_id,student_id" });
    setMsg(error ? "تعذر حفظ الحضور" : `تم حفظ حضور ${rows.length} طالب`);
  }

  async function cancelSession() {
    const s = await ensureSession(); if (!s) return;
    const { error } = await supabase.from("sessions").update({ status: "cancelled" }).eq("id", s.id);
    setMsg(error ? "تعذر الإلغاء" : "تم إلغاء الجلسة (لا تُحسب غياباً)"); load();
  }

  const cancelled = session?.status === "cancelled";
  const allPresent = () => setMarks(Object.fromEntries(students.map((s) => [s.student_id, "present" as Status])));

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow p-4 grid gap-2 md:grid-cols-2">
        <select className="border rounded-lg p-2" value={halaqaId} onChange={(e) => setHalaqaId(e.target.value)}>
          <option value="">اختر الحلقة</option>
          {halaqat.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <input type="date" className="border rounded-lg p-2" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      {msg && <p className="text-sm text-amber-700">{msg}</p>}
      {cancelled && <p className="bg-amber-50 text-amber-800 rounded-lg p-3">هذه الجلسة ملغاة، ولا يمكن تسجيل حضور عليها.</p>}

      {halaqaId && !cancelled && (
        <>
          <div className="flex flex-wrap gap-2">
            <button onClick={allPresent} className="border rounded-lg px-3 py-2 bg-white text-sm">الكل حاضر</button>
            <button onClick={saveAttendance} className="bg-brand-600 text-white rounded-lg px-4 py-2 text-sm">حفظ الحضور</button>
            <button onClick={cancelSession} className="border border-red-300 text-red-700 rounded-lg px-3 py-2 bg-white text-sm">إلغاء الجلسة</button>
          </div>
          <ul className="bg-white rounded-2xl shadow divide-y">
            {students.map((s) => (
              <li key={s.student_id} className="p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{s.name}</span>
                  <div className="flex gap-1">
                    {STATUS.map(([k, label]) => (
                      <button key={k} onClick={() => setMarks({ ...marks, [s.student_id]: k })}
                        className={`px-3 py-1 rounded-lg text-sm border ${marks[s.student_id] === k ? "bg-brand-600 text-white border-brand-600" : "bg-white"}`}>{label}</button>
                    ))}
                    <button onClick={() => setRecOpen(recOpen === s.student_id ? null : s.student_id)} className="px-3 py-1 rounded-lg text-sm border border-brand-600 text-brand-700">تسميع</button>
                  </div>
                </div>
                {recOpen === s.student_id && <RecitationForm cfg={cfg} orgId={orgId} halaqaId={halaqaId} studentId={s.student_id} date={date} surahs={surahs} onSaved={() => { setRecOpen(null); setMsg("تم تسجيل التسميع"); }} />}
              </li>
            ))}
            {students.length === 0 && <li className="p-4 text-slate-500">لا يوجد طلاب في هذه الحلقة في هذا التاريخ.</li>}
          </ul>
        </>
      )}
    </div>
  );
}

function RecitationForm({ cfg, orgId, halaqaId, studentId, date, surahs, onSaved }: {
  cfg: OrgSettings; orgId: string; halaqaId: string; studentId: string; date: string; surahs: Surah[]; onSaved: () => void;
}) {
  const [f, setF] = useState({ kind: "new", sf: 1, af: 1, st: 1, at: 1, rating: "", notes: "", next: "" });
  const [err, setErr] = useState("");
  const max = (id: number) => surahs.find((s) => s.id === id)?.ayah_count ?? 286;

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    const { error } = await supabase.from("recitations").insert({
      org_id: orgId, student_id: studentId, halaqa_id: halaqaId, held_on: date, kind: f.kind,
      surah_from: f.sf, ayah_from: f.af, surah_to: f.st, ayah_to: f.at,
      rating: f.rating || null, notes: f.notes || null, next_assignment: f.next || null,
    });
    if (error) setErr(error.message.includes("reversed") ? "النطاق معكوس" : error.message.includes("invalid") ? "رقم آية خارج حدود السورة" : "تعذر الحفظ");
    else onSaved();
  }
  const num = (v: string) => Math.max(1, Number(v) || 1);
  const SurahSel = ({ v, on }: { v: number; on: (n: number) => void }) => (
    <select className="border rounded-lg p-2" value={v} onChange={(e) => on(Number(e.target.value))}>
      {surahs.map((s) => <option key={s.id} value={s.id}>{s.id}. {s.name_ar}</option>)}
    </select>
  );

  return (
    <form onSubmit={save} className="bg-slate-50 rounded-xl p-3 grid gap-2 md:grid-cols-4">
      <select className="border rounded-lg p-2" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
        {cfg.kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
      </select>
      <select className="border rounded-lg p-2 md:col-span-3" value={f.rating} onChange={(e) => setF({ ...f, rating: e.target.value })}>
        <option value="">التقييم (اختياري)</option>{cfg.ratings.map((r) => <option key={r}>{r}</option>)}
      </select>
      <div className="md:col-span-2 flex gap-2 items-center">من <SurahSel v={f.sf} on={(n) => setF({ ...f, sf: n, st: Math.max(n, f.st) })} />
        <input type="number" min={1} max={max(f.sf)} className="w-20 border rounded-lg p-2" value={f.af} onChange={(e) => setF({ ...f, af: num(e.target.value) })} /></div>
      <div className="md:col-span-2 flex gap-2 items-center">إلى <SurahSel v={f.st} on={(n) => setF({ ...f, st: n })} />
        <input type="number" min={1} max={max(f.st)} className="w-20 border rounded-lg p-2" value={f.at} onChange={(e) => setF({ ...f, at: num(e.target.value) })} /></div>
      <input className="border rounded-lg p-2 md:col-span-2" placeholder="ملاحظات (اختياري)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      <input className="border rounded-lg p-2 md:col-span-2" placeholder="الورد القادم (اختياري)" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
      {err && <p className="text-red-600 text-sm md:col-span-4">{err}</p>}
      <button className="bg-brand-600 text-white rounded-lg p-2 md:col-span-4">حفظ التسميع</button>
    </form>
  );
}
