import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Row = {
  id: string;
  person_id: string;
  halaqat: { name: string } | null;
  persons: { full_name: string; phone: string | null; user_id: string | null } | null;
};
type Halaqa = { id: string; name: string };

export default function Teachers({ orgId }: { orgId: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [halaqat, setHalaqat] = useState<Halaqa[]>([]);
  const [form, setForm] = useState({ full_name: "", phone: "", halaqa_id: "" });
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const [t, h] = await Promise.all([
      supabase.from("halaqa_teachers").select("id, person_id, halaqat(name), persons(full_name, phone, user_id)")
        .eq("org_id", orgId).is("ends_on", null),
      supabase.from("halaqat").select("id, name").eq("org_id", orgId).order("name"),
    ]);
    setRows((t.data as unknown as Row[]) ?? []);
    setHalaqat((h.data as Halaqa[]) ?? []);
  }, [orgId]);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); setMsg("");
    const p = await supabase.from("persons").insert({ org_id: orgId, full_name: form.full_name, phone: form.phone || null }).select("id").single();
    if (p.error) return setMsg("تعذر الحفظ");
    const r = await supabase.from("halaqa_teachers").insert({ org_id: orgId, person_id: p.data.id, halaqa_id: form.halaqa_id });
    if (r.error) return setMsg("تعذر تكليف المحفظ بالحلقة");
    setForm({ full_name: "", phone: "", halaqa_id: "" }); load();
  }

  async function link(personId: string) {
    setMsg("");
    const { error } = await supabase.rpc("link_teacher_account", { p_person: personId, p_email: emails[personId] ?? "" });
    if (error) setMsg(error.message.includes("user not found") ? "لا يوجد حساب بهذا الإيميل. اطلب منه إنشاء حساب أولاً." : "تعذر الربط (للمالك والمدير فقط)");
    else { setMsg("تم الربط"); load(); }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="bg-white rounded-2xl shadow p-4 grid gap-2 md:grid-cols-4">
        <input className="border rounded-lg p-2 md:col-span-2" placeholder="اسم المحفظ" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
        <input className="border rounded-lg p-2" placeholder="الهاتف" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <select className="border rounded-lg p-2" value={form.halaqa_id} onChange={(e) => setForm({ ...form, halaqa_id: e.target.value })} required>
          <option value="">اختر الحلقة</option>
          {halaqat.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <button className="bg-brand-600 text-white rounded-lg p-2 md:col-span-4">إضافة محفظ</button>
      </form>
      {msg && <p className="text-sm text-amber-700">{msg}</p>}
      <ul className="bg-white rounded-2xl shadow divide-y">
        {rows.map((r) => (
          <li key={r.id} className="p-3 space-y-2">
            <div className="flex justify-between">
              <span className="font-semibold">{r.persons?.full_name}</span>
              <span className="text-slate-500 text-sm">{r.halaqat?.name}</span>
            </div>
            {r.persons?.user_id ? (
              <p className="text-sm text-brand-700">مربوط بحساب دخول</p>
            ) : (
              <div className="flex gap-2">
                <input dir="ltr" className="flex-1 border rounded-lg p-2 text-sm" placeholder="إيميل حسابه لربطه" value={emails[r.person_id] ?? ""} onChange={(e) => setEmails({ ...emails, [r.person_id]: e.target.value })} />
                <button type="button" onClick={() => link(r.person_id)} className="border rounded-lg px-3 text-sm">ربط</button>
              </div>
            )}
          </li>
        ))}
        {rows.length === 0 && <li className="p-4 text-slate-500">لا يوجد محفظون.</li>}
      </ul>
    </div>
  );
}
