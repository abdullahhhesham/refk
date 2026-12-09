import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

export default function Home({ session }: { session: Session }) {
  return (
    <main className="max-w-3xl mx-auto p-6 space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-brand-700">رِفْق</h1>
        <button className="text-sm underline" onClick={() => supabase.auth.signOut()}>خروج</button>
      </header>
      <p>أهلاً {session.user.email}</p>
      <p className="text-slate-500">المرحلة 1: المؤسسات والمقارئ والحلقات والطلاب — قيد التنفيذ.</p>
    </main>
  );
}
