import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Row = { id: number; at: string; action: string; entity: string; details: Record<string, unknown> | null };
const ACTION: Record<string, string> = { update: "تعديل", delete: "حذف", insert: "إضافة", archive: "أرشفة", restore: "استعادة" };
const ENTITY: Record<string, string> = { persons: "شخص", person: "شخص", students: "طالب", halaqa_enrollments: "انتساب حلقة", memberships: "صلاحية" };

export default function Audit({ orgId }: { orgId: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    supabase.from("audit_log").select("id, at, action, entity, details").eq("org_id", orgId).order("at", { ascending: false }).limit(100)
      .then(({ data }) => setRows((data as Row[]) ?? []));
  }, [orgId]);
  return (
    <ul className="bg-white rounded-2xl shadow divide-y text-sm">
      {rows.map((r) => (
        <li key={r.id} className="p-3 flex justify-between gap-2">
          <span>{ACTION[r.action] ?? r.action} — {ENTITY[r.entity] ?? r.entity}{r.details && "reason" in r.details && r.details.reason ? ` (${String(r.details.reason)})` : ""}</span>
          <span className="text-slate-500 whitespace-nowrap">{new Date(r.at).toLocaleString("ar-EG")}</span>
        </li>
      ))}
      {rows.length === 0 && <li className="p-4 text-slate-500">لا توجد عمليات مسجلة.</li>}
    </ul>
  );
}
