import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { BUILTIN_KINDS, Kind, loadOrgSettings } from "../lib/settings";

export default function Settings({ orgId, onSaved }: { orgId: string; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [raw, setRaw] = useState<Record<string, unknown>>({});
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [ratings, setRatings] = useState("");
  const [newKind, setNewKind] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    loadOrgSettings(orgId).then((r) => { setName(r.name); setRaw(r.raw); setKinds(r.settings.kinds); setRatings(r.settings.ratings.join("\n")); });
  }, [orgId]);

  const isBuiltin = (k: string) => BUILTIN_KINDS.some((b) => b.key === k);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg("");
    const list = ratings.split("\n").map((x) => x.trim()).filter(Boolean);
    if (!name.trim() || kinds.some((k) => !k.label.trim()) || list.length === 0) return setMsg("أكمل الاسم والأنواع والتقييمات");
    const { error } = await supabase.from("organizations").update({ name: name.trim(), settings: { ...raw, kinds, ratings: list } }).eq("id", orgId);
    setMsg(error ? "تعذر الحفظ (للمالك والمدير فقط)" : "تم حفظ الإعدادات"); if (!error) onSaved();
  }

  function addKind() {
    const label = newKind.trim(); if (!label) return;
    setKinds([...kinds, { key: "custom_" + Date.now().toString(36), label }]); setNewKind("");
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <section className="bg-white rounded-2xl shadow p-4 space-y-2">
        <h2 className="font-bold">اسم المؤسسة</h2>
        <input className="w-full border rounded-lg p-2" value={name} onChange={(e) => setName(e.target.value)} required />
      </section>
      <section className="bg-white rounded-2xl shadow p-4 space-y-2">
        <h2 className="font-bold">أنواع التسميع</h2>
        <p className="text-sm text-slate-500">يمكنك تغيير الأسماء وإضافة أنواع جديدة. نوع «حفظ جديد» هو الذي يُحتسب في آيات الحفظ بالتقارير.</p>
        {kinds.map((k, i) => (
          <div key={k.key} className="flex gap-2">
            <input className="flex-1 border rounded-lg p-2" value={k.label} onChange={(e) => setKinds(kinds.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            {!isBuiltin(k.key) && <button type="button" onClick={() => setKinds(kinds.filter((_, j) => j !== i))} className="border rounded-lg px-3 text-sm">حذف</button>}
          </div>
        ))}
        <div className="flex gap-2">
          <input className="flex-1 border rounded-lg p-2" placeholder="نوع جديد" value={newKind} onChange={(e) => setNewKind(e.target.value)} />
          <button type="button" onClick={addKind} className="border rounded-lg px-3 text-sm">إضافة</button>
        </div>
      </section>
      <section className="bg-white rounded-2xl shadow p-4 space-y-2">
        <h2 className="font-bold">التقييمات</h2>
        <p className="text-sm text-slate-500">تقييم في كل سطر، بالترتيب من الأعلى للأدنى.</p>
        <textarea className="w-full border rounded-lg p-2 h-32" value={ratings} onChange={(e) => setRatings(e.target.value)} />
      </section>
      {msg && <p className="text-sm text-amber-700">{msg}</p>}
      <button className="w-full bg-brand-600 text-white rounded-lg p-3 font-semibold">حفظ الإعدادات</button>
    </form>
  );
}
