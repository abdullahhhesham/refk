import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import ImportStudents from "./ImportStudents";

type Row = { id: string; persons: { full_name: string; phone: string | null } | null };
type Halaqa = { id: string; name: string };

export default function Students({ orgId, onOpen }: { orgId: string; onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [halaqat, setHalaqat] = useState<Halaqa[]>([]);
  const [q, setQ] = useState("");
  const [form, setForm] = useState({ full_name: "", phone: "", halaqa_id: "" });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    let query = supabase.from("students").select("id, persons!inner(full_name, phone)").eq("org_id", orgId).limit(200);
    if (q.trim()) query = query.ilike("persons.full_name", `%${q.trim()}%`);
    const { data } = await query;
    setRows((data as unknown as Row[]) ?? []);
  }, [orgId, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    supabase.from("halaqat").select("id, name").eq("org_id", orgId).then(({ data }) => setHalaqat((data as Halaqa[]) ?? []));
  }, [orgId]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); setError("");
    const p = await supabase.from("persons").insert({ org_id: orgId, full_name: form.full_name, phone: form.phone || null }).select("id").single();
    if (p.error) return setError("تعذر الحفظ");
    const s = await supabase.from("students").insert({ org_id: orgId, person_id: p.data.id }).select("id").single();
    if (s.error) return setError("تعذر الحفظ");
    if (form.halaqa_id) await supabase.from("halaqa_enrollments").insert({ org_id: orgId, student_id: s.data.id, halaqa_id: form.halaqa_id });
    setForm({ full_name: "", phone: "", halaqa_id: "" }); load();
  }

  return (
    <div className="space-y-4">
      <ImportStudents orgId={orgId} onDone={load} />
      <form onSubmit={add} className="bg-white rounded-2xl shadow p-4 grid gap-2 md:grid-cols-4">
        <input className="border rounded-lg p-2 md:col-span-2" placeholder="اسم الطالب" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
        <input className="border rounded-lg p-2" placeholder="الهاتف" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <select className="border rounded-lg p-2" value={form.halaqa_id} onChange={(e) => setForm({ ...form, halaqa_id: e.target.value })}>
          <option value="">بدون حلقة</option>
          {halaqat.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <button className="bg-brand-600 text-white rounded-lg p-2 md:col-span-4">إضافة طالب</button>
        {error && <p className="text-red-600 text-sm md:col-span-4">{error}</p>}
      </form>
      <input className="w-full border rounded-lg p-3 bg-white" placeholder="ابحث بالاسم…" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="bg-white rounded-2xl shadow divide-y">
        {rows.map((r) => (
          <li key={r.id} onClick={() => onOpen(r.id)} className="p-3 flex justify-between cursor-pointer hover:bg-slate-50">
            <span>{r.persons?.full_name}</span>
            <span className="text-slate-500 text-sm" dir="ltr">{r.persons?.phone}</span>
          </li>
        ))}
        {rows.length === 0 && <li className="p-4 text-slate-500">لا يوجد طلاب.</li>}
      </ul>
    </div>
  );
}
