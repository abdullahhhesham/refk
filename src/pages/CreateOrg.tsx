import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function CreateOrg({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const slug = "org-" + Math.random().toString(36).slice(2, 8);
    const { error } = await supabase.rpc("create_organization", { p_name: name, p_slug: slug });
    if (error) setError("تعذر إنشاء المؤسسة"); else onDone();
  }
  return (
    <form onSubmit={submit} className="bg-white rounded-2xl shadow p-6 space-y-4 max-w-md mx-auto mt-8">
      <h2 className="text-xl font-bold">إنشاء مؤسستك</h2>
      <input className="w-full border rounded-lg p-3" placeholder="اسم المؤسسة أو الدار" value={name} onChange={(e) => setName(e.target.value)} required />
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <button className="w-full bg-brand-600 text-white rounded-lg p-3 font-semibold">إنشاء</button>
    </form>
  );
}
