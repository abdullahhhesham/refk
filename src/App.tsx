import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, supabase } from "./lib/supabase";
import Login from "./pages/Login";
import Home from "./pages/Home";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isConfigured) { setReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!ready) return <p className="p-6">جارٍ التحميل…</p>;
  if (!isConfigured)
    return <p className="p-6 text-amber-700">لم يتم ضبط الاتصال بقاعدة البيانات بعد (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).</p>;
  return session ? <Home session={session} /> : <Login />;
}
