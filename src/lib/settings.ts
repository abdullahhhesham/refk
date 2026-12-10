import { supabase } from "./supabase";

export type Kind = { key: string; label: string };
export type OrgSettings = { kinds: Kind[]; ratings: string[] };

// الأنواع الأساسية (المفتاح new يُحتسب في آيات الحفظ الجديد بالتقارير ولا يُحذف)
export const BUILTIN_KINDS: Kind[] = [
  { key: "new", label: "حفظ جديد" },
  { key: "near_review", label: "مراجعة قريبة" },
  { key: "far_review", label: "مراجعة بعيدة" },
  { key: "consolidation", label: "تثبيت" },
  { key: "exam", label: "اختبار شامل" },
];
export const DEFAULT_RATINGS = ["ممتاز", "جيد جداً", "جيد", "مقبول", "يحتاج إعادة"];

export function resolveSettings(raw: Record<string, unknown> | null | undefined): OrgSettings {
  const kinds = Array.isArray(raw?.kinds) ? (raw!.kinds as Kind[]).filter((k) => k && k.key && k.label) : [];
  const merged = BUILTIN_KINDS.map((b) => kinds.find((k) => k.key === b.key) ?? b);
  const custom = kinds.filter((k) => !BUILTIN_KINDS.some((b) => b.key === k.key));
  const ratings = Array.isArray(raw?.ratings) && (raw!.ratings as string[]).length ? (raw!.ratings as string[]) : DEFAULT_RATINGS;
  return { kinds: [...merged, ...custom], ratings };
}

export async function loadOrgSettings(orgId: string) {
  const { data } = await supabase.from("organizations").select("name, settings").eq("id", orgId).single();
  return { name: (data?.name as string) ?? "", raw: (data?.settings as Record<string, unknown>) ?? {}, settings: resolveSettings(data?.settings as Record<string, unknown>) };
}
