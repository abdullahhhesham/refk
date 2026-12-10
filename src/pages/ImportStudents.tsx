import { useState } from "react";
import { supabase } from "../lib/supabase";
import { parseCSV } from "../lib/csv";
import { normAr } from "../lib/text";

type Parsed = { name: string; phone: string; birth: string; gender: "male" | "female" | null; halaqa: string };

const TEMPLATE = "\uFEFFالاسم,الهاتف,تاريخ الميلاد,الجنس,الحلقة\nأحمد محمد,01000000000,2012-05-20,ذكر,حلقة النور\n";

export default function ImportStudents({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const [items, setItems] = useState<Parsed[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  function template() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "students-template.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    const rows = parseCSV(await f.text());
    const body = rows.slice(1).map((r) => ({
      name: (r[0] ?? "").trim(), phone: (r[1] ?? "").trim(), birth: (r[2] ?? "").trim(),
      gender: ((): "male" | "female" | null => { const g = (r[3] ?? "").trim(); return g === "ذكر" || g === "male" ? "male" : g === "أنثى" || g === "female" ? "female" : null; })(),
      halaqa: (r[4] ?? "").trim(),
    })).filter((x) => x.name);
    setItems(body); setMsg(body.length ? `جاهز لاستيراد ${body.length} طالب` : "الملف لا يحتوي على بيانات صالحة");
  }

  async function run() {
    setBusy(true); setMsg("");
    const { data: hs } = await supabase.from("halaqat").select("id, name").eq("org_id", orgId);
    const byName = new Map((hs ?? []).map((h) => [h.name.trim(), h.id as string]));
    const persons: object[] = [], students: object[] = [], enrolls: object[] = [];
    let unknown = 0, skipped = 0;
    const seen = new Set<string>();
    for (let from = 0; ; from += 1000) {
      const { data } = await supabase.from("persons").select("full_name, phone").eq("org_id", orgId).is("deleted_at", null).range(from, from + 999);
      (data ?? []).forEach((x) => seen.add(normAr(x.full_name) + "|" + (x.phone ?? "")));
      if (!data || data.length < 1000) break;
    }
    for (const it of items) {
      const key = normAr(it.name) + "|" + it.phone;
      if (seen.has(key)) { skipped++; continue; }
      seen.add(key);
      const pid = crypto.randomUUID(), sid = crypto.randomUUID();
      persons.push({ id: pid, org_id: orgId, full_name: it.name, phone: it.phone || null,
        birth_date: /^\d{4}-\d{2}-\d{2}$/.test(it.birth) ? it.birth : null, gender: it.gender });
      students.push({ id: sid, org_id: orgId, person_id: pid });
      if (it.halaqa) {
        const hid = byName.get(it.halaqa);
        if (hid) enrolls.push({ org_id: orgId, student_id: sid, halaqa_id: hid }); else unknown++;
      }
    }
    const chunk = <T,>(a: T[], n = 500) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
    for (const [table, list] of [["persons", persons], ["students", students], ["halaqa_enrollments", enrolls]] as const) {
      for (const part of chunk(list)) {
        const { error } = await supabase.from(table).insert(part);
        if (error) { setBusy(false); return setMsg("توقف الاستيراد: " + error.message); }
      }
    }
    setBusy(false); setItems([]);
    setMsg(`تم استيراد ${students.length} طالب` + (skipped ? `. تم تخطي ${skipped} سجل مكرر (نفس الاسم والهاتف).` : "") + (unknown ? ` ${unknown} طالب اسم حلقته غير موجود فتم إضافتهم بدون حلقة.` : ""));
    onDone();
  }

  return (
    <details className="bg-white rounded-2xl shadow p-4">
      <summary className="cursor-pointer font-semibold">استيراد طلاب من ملف CSV</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-slate-500">من Excel احفظ الملف بصيغة CSV UTF-8. الأعمدة: الاسم، الهاتف، تاريخ الميلاد (2012-05-20)، الجنس (ذكر/أنثى)، الحلقة.</p>
        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" onClick={template} className="border rounded-lg px-3 py-2 text-sm">تنزيل نموذج</button>
          <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} className="text-sm" />
          {items.length > 0 && <button disabled={busy} onClick={run} className="bg-brand-600 text-white rounded-lg px-4 py-2 disabled:opacity-50">{busy ? "جارٍ الاستيراد…" : "استيراد"}</button>}
        </div>
        {msg && <p className="text-sm text-amber-700">{msg}</p>}
      </div>
    </details>
  );
}
