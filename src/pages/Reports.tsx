import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Halaqa = { id: string; name: string };
type Row = { student_id: string; full_name: string; present: number; absent: number; excused: number; late: number; recitations: number; new_ayahs: number };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const now = new Date();

export default function Reports({ orgId }: { orgId: string }) {
  const [halaqat, setHalaqat] = useState<Halaqa[]>([]);
  const [halaqaId, setHalaqaId] = useState("");
  const [from, setFrom] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(iso(now));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    supabase.from("halaqat").select("id, name").eq("org_id", orgId).order("name").then(({ data }) => setHalaqat((data as Halaqa[]) ?? []));
  }, [orgId]);

  async function run() {
    setErr(""); setRows(null);
    const { data, error } = await supabase.rpc("halaqa_report", { p_halaqa: halaqaId, p_from: from, p_to: to });
    if (error) setErr("تعذر تحميل الكشف"); else setRows((data as Row[]) ?? []);
  }

  function exportCsv() {
    if (!rows) return;
    const head = "الاسم,حاضر,غائب,بعذر,متأخر,عدد التسميعات,آيات الحفظ الجديد";
    const body = rows.map((r) => [`"${r.full_name.replace(/"/g, '""')}"`, r.present, r.absent, r.excused, r.late, r.recitations, r.new_ayahs].join(","));
    const url = URL.createObjectURL(new Blob(["\uFEFF" + [head, ...body].join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `report-${from}_${to}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  const hName = halaqat.find((h) => h.id === halaqaId)?.name ?? "";
  const total = (k: keyof Row) => (rows ?? []).reduce((s, r) => s + (r[k] as number), 0);

  return (
    <div className="space-y-4">
      <div className="no-print bg-white rounded-2xl shadow p-4 grid gap-2 md:grid-cols-4">
        <select className="border rounded-lg p-2 md:col-span-2" value={halaqaId} onChange={(e) => setHalaqaId(e.target.value)}>
          <option value="">اختر الحلقة</option>{halaqat.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <input type="date" className="border rounded-lg p-2" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" className="border rounded-lg p-2" value={to} onChange={(e) => setTo(e.target.value)} />
        <button disabled={!halaqaId} onClick={run} className="bg-brand-600 text-white rounded-lg p-2 md:col-span-4 disabled:opacity-50">عرض الكشف</button>
      </div>
      {err && <p className="text-red-600 text-sm">{err}</p>}
      {rows && (
        <section className="bg-white rounded-2xl shadow p-4 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-bold">كشف {hName} — من {from} إلى {to}</h2>
            <div className="no-print flex gap-2">
              <button onClick={exportCsv} className="border rounded-lg px-3 py-1 text-sm">تصدير CSV</button>
              <button onClick={() => window.print()} className="border rounded-lg px-3 py-1 text-sm">طباعة</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-right border-b">
                {["الاسم", "حاضر", "غائب", "بعذر", "متأخر", "تسميعات", "آيات حفظ جديد"].map((h) => <th key={h} className="p-2">{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.student_id} className="border-b">
                    <td className="p-2">{r.full_name}</td><td className="p-2">{r.present}</td><td className="p-2">{r.absent}</td>
                    <td className="p-2">{r.excused}</td><td className="p-2">{r.late}</td><td className="p-2">{r.recitations}</td><td className="p-2">{r.new_ayahs}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={7}>لا يوجد طلاب في هذه الفترة.</td></tr>}
              </tbody>
              {rows.length > 0 && (
                <tfoot><tr className="font-bold">
                  <td className="p-2">الإجمالي ({rows.length} طالب)</td><td className="p-2">{total("present")}</td><td className="p-2">{total("absent")}</td>
                  <td className="p-2">{total("excused")}</td><td className="p-2">{total("late")}</td><td className="p-2">{total("recitations")}</td><td className="p-2">{total("new_ayahs")}</td>
                </tr></tfoot>
              )}
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
