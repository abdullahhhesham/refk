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
  const [archived, setArchived] = useState(false);
  const [dups, setDups] = useState<{ id: string; full_name: string; phone: string | null; reason: string }[]>([]);

  const load = useCallback(async () => {
    let query = supabase.from("students").select("id, persons!inner(full_name, phone, deleted_at)").eq("org_id", orgId).limit(200);
    query = archived ? query.not("persons.deleted_at", "is", null) : query.is("persons.deleted_at", null);
    if (q.trim()) query = query.ilike("persons.full_name", `%${q.trim()}%`);
    const { data } = await query;
    setRows((data as unknown as Row[]) ?? []);
  }, [orgId, q, archived]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    supabase.from("halaqat").select("id, name").eq("org_id", orgId).then(({ data }) => setHalaqat((data as Halaqa[]) ?? []));
  }, [orgId]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); setError(""); setDups([]);
    const { data } = await supabase.rpc("find_duplicates", { p_org: orgId, p_name: form.full_name, p_phone: form.phone || null, p_national_id: null });
    if (data && data.length) return setDups(data);
    await insertStudent();
  }

  async function insertStudent() {
    setDups([]);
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
        {dups.length > 0 && (
          <div className="md:col-span-4 bg-amber-50 border border-amber-300 rounded-lg p-3 space-y-2 text-sm">
            <p className="font-semibold text-amber-800">يوجد سجلات مشابهة، هل هو نفس الشخص؟</p>
            <ul>{dups.map((d) => <li key={d.id}>{d.full_name} <span dir="ltr" className="text-slate-500">{d.phone}</span> — {d.reason === "phone" ? "نفس الهاتف" : d.reason === "national_id" ? "نفس الرقم القومي" : "اسم مشابه"}</li>)}</ul>
            <div className="flex gap-2">
              <button type="button" onClick={insertStudent} className="border rounded-lg px-3 py-1 bg-white">إضافة رغم ذلك</button>
              <button type="button" onClick={() => setDups([])} className="border rounded-lg px-3 py-1 bg-white">إلغاء</button>
            </div>
          </div>
        )}
      </form>
      <div className="flex gap-2">
        <input className="flex-1 border rounded-lg p-3 bg-white" placeholder="ابحث بالاسم…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm bg-white border rounded-lg px-3"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />المؤرشفون</label>
      </div>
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
