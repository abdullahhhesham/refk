import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { STATUS, type Exam } from "./Exams";

type Criterion = { id: string; name: string; max_score: number };
type Level = { id: string; name: string };
type Part = { id: string; person_id: string; student_id: string | null; level_id: string | null; status: string; exclusion_reason: string | null; persons: { full_name: string } | null };
type Result = { participant_id: string; total: number; max_total: number; percent: number; status: string };
type Rank = { level_id: string | null; level_name: string | null; participant_id: string; full_name: string; total: number | null; percent: number | null; rank: number | null; tied: boolean; level_complete: boolean };
type Tab = "setup" | "participants" | "judges" | "score" | "results";

const ERR: Record<string, string> = {
  "incomplete scores": "أكمل درجات كل المعايير قبل التسليم", "score out of range": "درجة خارج الحد الأقصى للمعيار",
  "result approved": "النتيجة معتمدة ولا يمكن تعديلها", "evaluation submitted": "التقييم مُسلَّم", "exam closed": "الامتحان مغلق",
  "criteria locked": "لا يمكن تعديل المعايير بعد بدء الرصد", "no submitted evaluation": "لا يوجد تقييم مُسلَّم مكتمل", "reason required": "اكتب السبب",
  "user not found": "لا يوجد حساب بهذا الإيميل. اطلب منه إنشاء حساب أولاً.", "not allowed": "غير مسموح لك",
};
const fail = (m: string) => { const k = Object.keys(ERR).find((x) => m.includes(x)); return k ? ERR[k] : "تعذر تنفيذ العملية"; };

export default function ExamDetail({ examId, orgId, canManage, isAdmin, onBack }: { examId: string; orgId: string; canManage: boolean; isAdmin: boolean; onBack: () => void }) {
  const [exam, setExam] = useState<Exam | null>(null);
  const [criteria, setCriteria] = useState<Criterion[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [judgeCount, setJudgeCount] = useState(0);
  const [tab, setTab] = useState<Tab>(canManage ? "setup" : "score");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const [e, c, l, p, r, j] = await Promise.all([
      supabase.from("exams").select("id, name, status, description, kind, starts_on, ends_on, location, pass_percent, honorees").eq("id", examId).single(),
      supabase.from("exam_criteria").select("id, name, max_score").eq("exam_id", examId).order("sort"),
      supabase.from("exam_levels").select("id, name").eq("exam_id", examId).order("name"),
      supabase.from("exam_participants").select("id, person_id, student_id, level_id, status, exclusion_reason, persons(full_name)").eq("exam_id", examId),
      supabase.from("exam_results").select("participant_id, total, max_total, percent, status").eq("exam_id", examId),
      supabase.from("exam_judges").select("user_id", { count: "exact", head: true }).eq("exam_id", examId),
    ]);
    setExam(e.data as Exam); setCriteria((c.data as Criterion[]) ?? []); setLevels((l.data as Level[]) ?? []);
    setParts(((p.data as unknown as Part[]) ?? []).sort((a, b) => (a.persons?.full_name ?? "").localeCompare(b.persons?.full_name ?? "", "ar")));
    setResults(Object.fromEntries(((r.data as Result[]) ?? []).map((x) => [x.participant_id, x])));
    setJudgeCount(j.count ?? 0);
  }, [examId]);
  useEffect(() => { load(); }, [load]);

  if (!exam) return <p>جارٍ التحميل…</p>;
  const closed = exam.status === "closed" || exam.status === "cancelled";
  const tabs: [Tab, string][] = canManage
    ? [["setup", "الإعداد"], ["participants", "المشاركون"], ["judges", "المحكمون"], ["score", "الرصد"], ["results", "النتائج"]]
    : [["score", "الرصد"]];
  const ctx = { exam, criteria, levels, parts, results, judgeCount, examId, orgId, isAdmin, canManage, closed, reload: load, setMsg };

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-sm underline">← رجوع للامتحانات</button>
      <h2 className="text-xl font-bold">{exam.name} <span className="text-sm font-normal text-slate-500">({STATUS[exam.status]})</span></h2>
      <nav className="flex flex-wrap gap-2">
        {tabs.map(([k, l]) => <button key={k} onClick={() => { setTab(k); setMsg(""); }} className={`px-3 py-1 rounded-lg text-sm ${tab === k ? "bg-brand-600 text-white" : "bg-white"}`}>{l}</button>)}
      </nav>
      {msg && <p className="text-sm text-amber-700">{msg}</p>}
      {tab === "setup" && <Setup {...ctx} />}
      {tab === "participants" && <Participants {...ctx} />}
      {tab === "judges" && <Judges {...ctx} />}
      {tab === "score" && <Score {...ctx} />}
      {tab === "results" && <Results {...ctx} />}
    </div>
  );
}

type Ctx = { exam: Exam; criteria: Criterion[]; levels: Level[]; parts: Part[]; results: Record<string, Result>; judgeCount: number; examId: string; orgId: string; isAdmin: boolean; canManage: boolean; closed: boolean; reload: () => void; setMsg: (m: string) => void };

function Setup({ exam, criteria, levels, examId, orgId, reload, setMsg, closed }: Ctx) {
  const [f, setF] = useState({ name: exam.name, status: exam.status, pass: exam.pass_percent?.toString() ?? "", honorees: exam.honorees, location: exam.location ?? "", starts: exam.starts_on ?? "", ends: exam.ends_on ?? "" });
  const [c, setC] = useState({ name: "", max: "" });
  const [lv, setLv] = useState("");
  const total = criteria.reduce((s, x) => s + Number(x.max_score), 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("exams").update({ name: f.name, status: f.status, pass_percent: f.pass === "" ? null : Number(f.pass), honorees: f.honorees, location: f.location || null, starts_on: f.starts || null, ends_on: f.ends || null }).eq("id", examId);
    setMsg(error ? "تعذر الحفظ" : "تم الحفظ"); reload();
  }
  async function addCriterion(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("exam_criteria").insert({ exam_id: examId, org_id: orgId, name: c.name, max_score: Number(c.max), sort: criteria.length + 1 });
    if (error) setMsg(fail(error.message)); else { setC({ name: "", max: "" }); reload(); }
  }
  async function delCriterion(id: string) { const { error } = await supabase.from("exam_criteria").delete().eq("id", id); if (error) setMsg(fail(error.message)); else reload(); }
  async function addLevel(e: React.FormEvent) {
    e.preventDefault();
    await supabase.from("exam_levels").insert({ exam_id: examId, org_id: orgId, name: lv }); setLv(""); reload();
  }

  return (
    <div className="space-y-4">
      <form onSubmit={save} className="bg-white rounded-2xl shadow p-4 grid gap-2 md:grid-cols-2">
        <input className="border rounded-lg p-2 md:col-span-2" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <select className="border rounded-lg p-2" value={f.status} disabled={closed} onChange={(e) => setF({ ...f, status: e.target.value })}>
          {Object.entries(STATUS).filter(([k]) => k !== "closed").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input className="border rounded-lg p-2" placeholder="المكان" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
        <input type="date" className="border rounded-lg p-2" value={f.starts} onChange={(e) => setF({ ...f, starts: e.target.value })} />
        <input type="date" className="border rounded-lg p-2" value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} />
        <input type="number" min={0} max={100} className="border rounded-lg p-2" placeholder="نسبة النجاح %" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} />
        <input type="number" min={0} className="border rounded-lg p-2" placeholder="عدد المكرَّمين" value={f.honorees} onChange={(e) => setF({ ...f, honorees: Number(e.target.value) })} />
        <button className="bg-brand-600 text-white rounded-lg p-2 md:col-span-2">حفظ</button>
      </form>

      <section className="bg-white rounded-2xl shadow p-4 space-y-2">
        <h3 className="font-bold">معايير التقييم (الإجمالي {total})</h3>
        {criteria.map((x) => (
          <div key={x.id} className="flex justify-between border-b py-1 text-sm"><span>{x.name}</span><span>{x.max_score} <button onClick={() => delCriterion(x.id)} className="text-red-600 mr-2">حذف</button></span></div>
        ))}
        <form onSubmit={addCriterion} className="flex gap-2">
          <input className="flex-1 border rounded-lg p-2" placeholder="المعيار (الحفظ، التجويد…)" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} required />
          <input type="number" min={1} step="0.5" className="w-24 border rounded-lg p-2" placeholder="الدرجة" value={c.max} onChange={(e) => setC({ ...c, max: e.target.value })} required />
          <button className="border rounded-lg px-3">إضافة</button>
        </form>
        <p className="text-xs text-slate-500">تُقفل المعايير بمجرد بدء أول تقييم.</p>
      </section>

      <section className="bg-white rounded-2xl shadow p-4 space-y-2">
        <h3 className="font-bold">المستويات / الفروع</h3>
        <p className="text-xs text-slate-500">كل مستوى له ترتيبه المستقل (مثال: 30 جزءاً، 15 جزءاً).</p>
        <ul className="text-sm">{levels.map((x) => <li key={x.id} className="py-1 border-b">{x.name}</li>)}</ul>
        <form onSubmit={addLevel} className="flex gap-2">
          <input className="flex-1 border rounded-lg p-2" placeholder="اسم المستوى" value={lv} onChange={(e) => setLv(e.target.value)} required />
          <button className="border rounded-lg px-3">إضافة</button>
        </form>
      </section>
    </div>
  );
}

function Participants({ levels, parts, examId, orgId, reload, setMsg, closed }: Ctx) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; person_id: string; persons: { full_name: string } | null }[]>([]);
  const [halaqat, setHalaqat] = useState<{ id: string; name: string }[]>([]);
  const [h, setH] = useState("");
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  useEffect(() => { supabase.from("halaqat").select("id, name").eq("org_id", orgId).then(({ data }) => setHalaqat(data ?? [])); }, [orgId]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const t = setTimeout(async () => {
      const { data } = await supabase.from("students").select("id, person_id, persons!inner(full_name)").eq("org_id", orgId).is("persons.deleted_at", null).ilike("persons.full_name", `%${q.trim()}%`).limit(10);
      setFound((data as unknown as typeof found) ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [q, orgId]);

  const taken = new Set(parts.map((p) => p.person_id));
  async function add(rows: { student_id: string; person_id: string }[], source: string) {
    const fresh = rows.filter((r) => !taken.has(r.person_id));
    if (!fresh.length) return setMsg("الجميع مسجلون مسبقاً");
    const { error } = await supabase.from("exam_participants").insert(fresh.map((r) => ({ exam_id: examId, org_id: orgId, person_id: r.person_id, student_id: r.student_id, source })));
    setMsg(error ? "تعذرت الإضافة" : `تمت إضافة ${fresh.length} مشارك`); setQ(""); reload();
  }
  async function addHalaqa() {
    if (!h) return;
    const { data } = await supabase.from("halaqa_enrollments").select("student_id, students(person_id)").eq("halaqa_id", h).is("ends_on", null);
    const rows = ((data ?? []) as unknown as { student_id: string; students: { person_id: string } | null }[]).filter((x) => x.students).map((x) => ({ student_id: x.student_id, person_id: x.students!.person_id }));
    await add(rows, "halaqa");
  }
  async function setLevel(id: string, level_id: string) { await supabase.from("exam_participants").update({ level_id: level_id || null }).eq("id", id); reload(); }
  async function exclude(id: string) {
    const { error } = await supabase.rpc("exclude_participant", { p_participant: id, p_reason: reason });
    if (error) setMsg(fail(error.message)); else { setReasonFor(null); setReason(""); reload(); }
  }

  return (
    <div className="space-y-4">
      {!closed && (
        <section className="bg-white rounded-2xl shadow p-4 space-y-3">
          <input className="w-full border rounded-lg p-2" placeholder="ابحث عن طالب لإضافته…" value={q} onChange={(e) => setQ(e.target.value)} />
          {found.map((s) => <div key={s.id} className="flex justify-between text-sm border-b py-1"><span>{s.persons?.full_name}</span><button onClick={() => add([{ student_id: s.id, person_id: s.person_id }], "student")} className="underline">إضافة</button></div>)}
          <div className="flex gap-2">
            <select className="flex-1 border rounded-lg p-2" value={h} onChange={(e) => setH(e.target.value)}><option value="">إضافة حلقة كاملة…</option>{halaqat.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            <button onClick={addHalaqa} className="border rounded-lg px-3">إضافة</button>
          </div>
        </section>
      )}
      <ul className="bg-white rounded-2xl shadow divide-y text-sm">
        {parts.map((p) => (
          <li key={p.id} className="p-3 space-y-2">
            <div className="flex flex-wrap justify-between gap-2 items-center">
              <span className={p.status === "excluded" ? "line-through text-slate-400" : "font-semibold"}>{p.persons?.full_name}</span>
              <div className="flex gap-2 items-center">
                <select className="border rounded-lg p-1" value={p.level_id ?? ""} disabled={closed || p.status === "excluded"} onChange={(e) => setLevel(p.id, e.target.value)}>
                  <option value="">بدون مستوى</option>{levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                {p.status !== "excluded" && !closed && <button onClick={() => setReasonFor(reasonFor === p.id ? null : p.id)} className="text-red-700 underline">استبعاد</button>}
              </div>
            </div>
            {p.status === "excluded" && <p className="text-xs text-slate-500">مستبعد: {p.exclusion_reason}</p>}
            {reasonFor === p.id && (
              <div className="flex gap-2"><input className="flex-1 border rounded-lg p-2" placeholder="سبب الاستبعاد (إجباري)" value={reason} onChange={(e) => setReason(e.target.value)} /><button onClick={() => exclude(p.id)} className="bg-red-600 text-white rounded-lg px-3">تأكيد</button></div>
            )}
          </li>
        ))}
        {parts.length === 0 && <li className="p-4 text-slate-500">لا يوجد مشاركون.</li>}
      </ul>
    </div>
  );
}

function Judges({ judgeCount, examId, isAdmin, reload, setMsg }: Ctx) {
  const [email, setEmail] = useState("");
  async function assign(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("assign_judge", { p_exam: examId, p_email: email });
    setMsg(error ? fail(error.message) : "تم تكليف المحكم"); if (!error) setEmail(""); reload();
  }
  return (
    <section className="bg-white rounded-2xl shadow p-4 space-y-3">
      <p>عدد المحكمين المكلفين: <b>{judgeCount}</b></p>
      {isAdmin ? (
        <form onSubmit={assign} className="flex gap-2">
          <input dir="ltr" type="email" className="flex-1 border rounded-lg p-2" placeholder="إيميل حساب المحكم" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <button className="bg-brand-600 text-white rounded-lg px-4">تكليف</button>
        </form>
      ) : <p className="text-sm text-slate-500">تكليف المحكمين للمالك والمدير فقط.</p>}
      <p className="text-xs text-slate-500">المحكم لازم يعمل حساباً أولاً من «إنشاء حساب جديد». بعد التكليف يرى امتحاناته فقط ويرصد الدرجات.</p>
    </section>
  );
}

function Score({ criteria, parts, results, closed, reload, setMsg }: Ctx) {
  const [pid, setPid] = useState("");
  const [evId, setEvId] = useState<string | null>(null);
  const [evStatus, setEvStatus] = useState("draft");
  const [vals, setVals] = useState<Record<string, string>>({});
  const active = parts.filter((p) => p.status === "registered" || p.status === "confirmed");
  const locked = closed || evStatus === "submitted" || results[pid]?.status === "approved";

  useEffect(() => {
    setEvId(null); setEvStatus("draft"); setVals({});
    if (!pid) return;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data: ev } = await supabase.from("exam_evaluations").select("id, status").eq("participant_id", pid).eq("judge_user_id", u.user?.id ?? "").maybeSingle();
      if (!ev) return;
      setEvId(ev.id); setEvStatus(ev.status);
      const { data: sc } = await supabase.from("exam_scores").select("criterion_id, score").eq("evaluation_id", ev.id);
      setVals(Object.fromEntries((sc ?? []).map((x) => [x.criterion_id, String(x.score)])));
    })();
  }, [pid]);

  async function persist(submit: boolean) {
    setMsg("");
    let id = evId;
    if (!id) {
      const { data, error } = await supabase.from("exam_evaluations").insert({ participant_id: pid }).select("id").single();
      if (error) return setMsg(fail(error.message));
      id = data.id; setEvId(id);
    }
    const rows = criteria.filter((c) => vals[c.id] !== undefined && vals[c.id] !== "").map((c) => ({ evaluation_id: id!, criterion_id: c.id, score: Number(vals[c.id]) }));
    if (rows.length) {
      const { error } = await supabase.from("exam_scores").upsert(rows, { onConflict: "evaluation_id,criterion_id" });
      if (error) return setMsg(fail(error.message));
    }
    if (submit) {
      const { error } = await supabase.from("exam_evaluations").update({ status: "submitted" }).eq("id", id);
      if (error) return setMsg(fail(error.message));
      setEvStatus("submitted"); setMsg("تم تسليم التقييم");
    } else setMsg("تم حفظ المسودة");
    reload();
  }

  const sum = criteria.reduce((s, c) => s + (Number(vals[c.id]) || 0), 0);
  const max = criteria.reduce((s, c) => s + Number(c.max_score), 0);

  return (
    <div className="space-y-4">
      <select className="w-full border rounded-lg p-2 bg-white" value={pid} onChange={(e) => setPid(e.target.value)}>
        <option value="">اختر المشارك</option>{active.map((p) => <option key={p.id} value={p.id}>{p.persons?.full_name}</option>)}
      </select>
      {pid && (
        <section className="bg-white rounded-2xl shadow p-4 space-y-3">
          {criteria.length === 0 && <p className="text-slate-500">لم تُحدد معايير للامتحان.</p>}
          {criteria.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2">
              <span>{c.name} <span className="text-xs text-slate-500">(من {c.max_score})</span></span>
              <input type="number" min={0} max={c.max_score} step="0.5" disabled={locked} className="w-24 border rounded-lg p-2 disabled:bg-slate-100" value={vals[c.id] ?? ""} onChange={(e) => setVals({ ...vals, [c.id]: e.target.value })} />
            </div>
          ))}
          <p className="font-bold">المجموع: {sum} / {max}</p>
          {results[pid]?.status === "approved" && <p className="text-sm text-amber-700">نتيجة هذا المشارك معتمدة.</p>}
          {evStatus === "submitted" && <p className="text-sm text-brand-700">تم تسليم تقييمك.</p>}
          {!locked && (
            <div className="flex gap-2">
              <button onClick={() => persist(false)} className="border rounded-lg px-4 py-2">حفظ مسودة</button>
              <button onClick={() => persist(true)} className="bg-brand-600 text-white rounded-lg px-4 py-2">تسليم</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Results({ exam, parts, levels, results, examId, isAdmin, closed, reload, setMsg }: Ctx) {
  const [rank, setRank] = useState<Rank[]>([]);
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [forceOpen, setForceOpen] = useState(false);

  const loadRank = useCallback(async () => {
    const { data } = await supabase.rpc("exam_ranking", { p_exam: examId });
    setRank((data as Rank[]) ?? []);
  }, [examId, results]);
  useEffect(() => { loadRank(); }, [loadRank]);

  async function approve(id: string) { const { error } = await supabase.rpc("approve_result", { p_participant: id }); setMsg(error ? fail(error.message) : "تم اعتماد النتيجة"); reload(); }
  async function reopen(id: string) {
    const { error } = await supabase.rpc("reopen_result", { p_participant: id, p_reason: reason });
    if (error) setMsg(fail(error.message)); else { setReasonFor(null); setReason(""); setMsg("أُعيد فتح النتيجة وسُجل السبب"); reload(); }
  }
  async function close(force: boolean) {
    const { error } = await supabase.rpc("close_exam", { p_exam: examId, p_force: force, p_reason: force ? reason : null });
    if (error) {
      const m = error.message.match(/pending:(\d+)/);
      if (m) { setMsg(`يوجد ${m[1]} مشارك بنتيجة غير معتمدة. اعتمدها أو أغلق بموافقة استثنائية مسببة.`); setForceOpen(true); } else setMsg(fail(error.message));
    } else { setMsg("تم إغلاق الامتحان"); setForceOpen(false); reload(); }
  }

  const levelName = (id: string | null) => levels.find((l) => l.id === id)?.name ?? "بدون مستوى";
  const groups = Array.from(new Set(rank.map((r) => r.level_id ?? "")));

  return (
    <div className="space-y-4">
      <ul className="bg-white rounded-2xl shadow divide-y text-sm">
        {parts.map((p) => {
          const r = results[p.id];
          return (
            <li key={p.id} className="p-3 space-y-2">
              <div className="flex flex-wrap justify-between gap-2 items-center">
                <span className={p.status === "excluded" ? "line-through text-slate-400" : "font-semibold"}>{p.persons?.full_name} <span className="text-xs text-slate-500">{levelName(p.level_id)}</span></span>
                <div className="flex gap-2 items-center">
                  {r && <span>{r.total}/{r.max_total} ({r.percent}%) — {r.status === "approved" ? "معتمدة" : "معاد فتحها"}</span>}
                  {!r && p.status !== "excluded" && <span className="text-slate-400">بلا نتيجة</span>}
                  {p.status !== "excluded" && !closed && (!r || r.status !== "approved") && <button onClick={() => approve(p.id)} className="bg-brand-600 text-white rounded-lg px-3 py-1">اعتماد</button>}
                  {isAdmin && !closed && r?.status === "approved" && <button onClick={() => setReasonFor(reasonFor === p.id ? null : p.id)} className="underline text-amber-700">إعادة فتح</button>}
                </div>
              </div>
              {reasonFor === p.id && <div className="flex gap-2"><input className="flex-1 border rounded-lg p-2" placeholder="سبب إعادة الفتح (إجباري)" value={reason} onChange={(e) => setReason(e.target.value)} /><button onClick={() => reopen(p.id)} className="border rounded-lg px-3">تأكيد</button></div>}
            </li>
          );
        })}
        {parts.length === 0 && <li className="p-4 text-slate-500">لا يوجد مشاركون.</li>}
      </ul>

      <section className="bg-white rounded-2xl shadow p-4 space-y-3">
        <h3 className="font-bold">الترتيب (يظهر بعد اعتماد كل نتائج المستوى)</h3>
        {groups.map((g) => {
          const rows = rank.filter((r) => (r.level_id ?? "") === g);
          const complete = rows[0]?.level_complete;
          return (
            <div key={g}>
              <p className="font-semibold">{rows[0]?.level_name ?? "بدون مستوى"} {!complete && <span className="text-xs text-amber-700 font-normal">— لم تكتمل الاعتمادات</span>}</p>
              <ul className="text-sm">
                {rows.map((r) => (
                  <li key={r.participant_id} className={`flex justify-between py-1 border-b ${complete && r.rank !== null && r.rank <= exam.honorees ? "bg-brand-50" : ""}`}>
                    <span>{complete ? `${r.rank}. ` : ""}{r.full_name} {r.tied && <span className="text-xs text-amber-700">(تعادل)</span>}</span>
                    <span>{complete ? `${r.total} (${r.percent}%)` : ""}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {exam.pass_percent !== null && <p className="text-xs text-slate-500">درجة النجاح: {exam.pass_percent}%. التعادل لا يُحسم تلقائياً؛ حدد قاعدة كسر التعادل قبل التكريم.</p>}
      </section>

      {isAdmin && !closed && (
        <section className="bg-white rounded-2xl shadow p-4 space-y-2 border border-red-100">
          <button onClick={() => close(false)} className="bg-red-600 text-white rounded-lg px-4 py-2">إغلاق الامتحان</button>
          {forceOpen && (
            <div className="flex gap-2"><input className="flex-1 border rounded-lg p-2" placeholder="سبب الإغلاق الاستثنائي (إجباري)" value={reason} onChange={(e) => setReason(e.target.value)} /><button onClick={() => close(true)} className="border rounded-lg px-3">إغلاق رغم ذلك</button></div>
          )}
        </section>
      )}
    </div>
  );
}
