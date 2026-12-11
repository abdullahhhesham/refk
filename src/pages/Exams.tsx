import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import ExamDetail from "./ExamDetail";

export type Exam = { id: string; name: string; status: string; description: string | null; kind: string; starts_on: string | null; ends_on: string | null; location: string | null; pass_percent: number | null; honorees: number };
export const STATUS: Record<string, string> = { draft: "مسودة", registration: "تسجيل", running: "جارٍ", review: "مراجعة", approved: "معتمد", closed: "مغلق", cancelled: "ملغى" };

export default function Exams({ orgId, canManage, isAdmin }: { orgId: string; canManage: boolean; isAdmin: boolean }) {
  const [exams, setExams] = useState<Exam[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase.from("exams").select("id, name, status, description, kind, starts_on, ends_on, location, pass_percent, honorees").eq("org_id", orgId).order("created_at", { ascending: false });
    setExams((data as Exam[]) ?? []);
  }, [orgId]);
  useEffect(() => { load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    const { data, error } = await supabase.from("exams").insert({ org_id: orgId, name }).select("id").single();
    if (error) return setErr("تعذر إنشاء الامتحان");
    setName(""); await load(); setOpen(data.id);
  }

  if (open) return <ExamDetail examId={open} orgId={orgId} canManage={canManage} isAdmin={isAdmin} onBack={() => { setOpen(null); load(); }} />;

  return (
    <div className="space-y-4">
      {canManage && (
        <form onSubmit={create} className="bg-white rounded-2xl shadow p-4 flex gap-2">
          <input className="flex-1 border rounded-lg p-2" placeholder="اسم الامتحان أو المسابقة" value={name} onChange={(e) => setName(e.target.value)} required />
          <button className="bg-brand-600 text-white rounded-lg px-4">إنشاء</button>
        </form>
      )}
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <ul className="bg-white rounded-2xl shadow divide-y">
        {exams.map((x) => (
          <li key={x.id} onClick={() => setOpen(x.id)} className="p-3 flex justify-between cursor-pointer hover:bg-slate-50">
            <span>{x.name}</span><span className="text-sm text-slate-500">{STATUS[x.status]}</span>
          </li>
        ))}
        {exams.length === 0 && <li className="p-4 text-slate-500">لا توجد امتحانات.</li>}
      </ul>
    </div>
  );
}
