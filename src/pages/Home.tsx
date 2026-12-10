import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { useOrg } from "../lib/useOrg";
import CreateOrg from "./CreateOrg";
import Students from "./Students";
import Structure from "./Structure";
import Teachers from "./Teachers";
import StudentProfile from "./StudentProfile";
import SessionPage from "./Session";
import Reports from "./Reports";
import Audit from "./Audit";
import Settings from "./Settings";

export default function Home({ session }: { session: Session }) {
  const { orgs, reload } = useOrg();
  const [tab, setTab] = useState<"students" | "session" | "reports" | "teachers" | "structure" | "audit" | "settings">("students");
  const [openId, setOpenId] = useState<string | null>(null);
  const org = orgs?.[0];

  return (
    <main className="max-w-4xl mx-auto p-4 space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-brand-700">رِفْق</h1>
          {org && <p className="text-sm text-slate-500">{org.organizations?.name}</p>}
        </div>
        <button className="text-sm underline" onClick={() => supabase.auth.signOut()} title={session.user.email ?? ""}>خروج</button>
      </header>
      {orgs === null && <p>جارٍ التحميل…</p>}
      {orgs && !org && <CreateOrg onDone={reload} />}
      {org && (
        <>
          <nav className="flex gap-2">
            {([["students", "الطلاب"], ["session", "الحضور والتسميع"], ["reports", "التقارير"], ["teachers", "المحفظون"], ["structure", "المقارئ والحلقات"], ...(org.role === "owner" || org.role === "admin" ? [["audit", "السجل"] as const, ["settings", "الإعدادات"] as const] : [])] as const).map(([k, label]) => (
              <button key={k} onClick={() => { setTab(k); setOpenId(null); }} className={`px-4 py-2 rounded-lg ${tab === k ? "bg-brand-600 text-white" : "bg-white"}`}>{label}</button>
            ))}
          </nav>
          {tab === "students" && (openId
            ? <StudentProfile orgId={org.org_id} studentId={openId} onBack={() => setOpenId(null)} />
            : <Students orgId={org.org_id} onOpen={setOpenId} />)}
          {tab === "session" && <SessionPage orgId={org.org_id} />}
          {tab === "reports" && <Reports orgId={org.org_id} />}
          {tab === "teachers" && <Teachers orgId={org.org_id} />}
          {tab === "structure" && <Structure orgId={org.org_id} />}
          {tab === "audit" && <Audit orgId={org.org_id} />}
          {tab === "settings" && <Settings orgId={org.org_id} onSaved={reload} />}
        </>
      )}
    </main>
  );
}
