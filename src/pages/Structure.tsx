import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Loc = { id: string; name: string };
type Halaqa = { id: string; name: string; location_id: string | null };

export default function Structure({ orgId }: { orgId: string }) {
  const [locs, setLocs] = useState<Loc[]>([]);
  const [halaqat, setHalaqat] = useState<Halaqa[]>([]);
  const [locName, setLocName] = useState("");
  const [hName, setHName] = useState("");
  const [hLoc, setHLoc] = useState("");

  const load = useCallback(async () => {
    const [l, h] = await Promise.all([
      supabase.from("locations").select("id, name").eq("org_id", orgId).order("name"),
      supabase.from("halaqat").select("id, name, location_id").eq("org_id", orgId).order("name"),
    ]);
    setLocs((l.data as Loc[]) ?? []);
    setHalaqat((h.data as Halaqa[]) ?? []);
  }, [orgId]);
  useEffect(() => { load(); }, [load]);

  async function addLoc(e: React.FormEvent) {
    e.preventDefault();
    await supabase.from("locations").insert({ org_id: orgId, name: locName });
    setLocName(""); load();
  }
  async function addHalaqa(e: React.FormEvent) {
    e.preventDefault();
    await supabase.from("halaqat").insert({ org_id: orgId, name: hName, location_id: hLoc || null });
    setHName(""); load();
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="bg-white rounded-2xl shadow p-4 space-y-3">
        <h2 className="font-bold">المقارئ</h2>
        <form onSubmit={addLoc} className="flex gap-2">
          <input className="flex-1 border rounded-lg p-2" placeholder="اسم المقرأ" value={locName} onChange={(e) => setLocName(e.target.value)} required />
          <button className="bg-brand-600 text-white rounded-lg px-4">إضافة</button>
        </form>
        <ul className="divide-y">{locs.map((l) => <li key={l.id} className="py-2">{l.name}</li>)}</ul>
      </section>
      <section className="bg-white rounded-2xl shadow p-4 space-y-3">
        <h2 className="font-bold">الحلقات</h2>
        <form onSubmit={addHalaqa} className="grid gap-2">
          <input className="border rounded-lg p-2" placeholder="اسم الحلقة" value={hName} onChange={(e) => setHName(e.target.value)} required />
          <select className="border rounded-lg p-2" value={hLoc} onChange={(e) => setHLoc(e.target.value)}>
            <option value="">بدون مقرأ</option>
            {locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <button className="bg-brand-600 text-white rounded-lg p-2">إضافة حلقة</button>
        </form>
        <ul className="divide-y">{halaqat.map((h) => <li key={h.id} className="py-2">{h.name}</li>)}</ul>
      </section>
    </div>
  );
}
