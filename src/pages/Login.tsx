import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError("بيانات الدخول غير صحيحة");
  }

  async function signUp() {
    setError("");
    const { error } = await supabase.auth.signUp({ email, password });
    setError(error ? "تعذر إنشاء الحساب" : "تم إنشاء الحساب. إن طُلب تأكيد البريد فافتح الرسالة ثم سجّل الدخول.");
  }

  return (
    <main className="min-h-screen grid place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-2xl shadow p-6 space-y-4">
        <h1 className="text-2xl font-bold text-brand-700">رِفْق</h1>
        <input className="w-full border rounded-lg p-3" type="email" placeholder="البريد الإلكتروني" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className="w-full border rounded-lg p-3" type="password" placeholder="كلمة المرور" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="text-red-600 text-sm">{error}</p>}
        <button className="w-full bg-brand-600 hover:bg-brand-700 text-white rounded-lg p-3 font-semibold">دخول</button>
        <button type="button" onClick={signUp} className="w-full text-sm underline">إنشاء حساب جديد</button>
      </form>
    </main>
  );
}
