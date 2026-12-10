// نفس منطق norm_ar في قاعدة البيانات
export function normAr(t: string): string {
  return t.trim().toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ");
}
