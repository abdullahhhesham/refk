import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { loadOrgSettings } from "../lib/settings";

type Person = { deleted_at: string | null; id: string; full_name: string; phone: string | null; birth_date: string | null; gender: "male" | "female" | null; notes: string | null };
type Enr = { id: string; starts_on: string; ends_on: string | null; halaqat: { name: string } | null };
type Guardian = { guardian_person_id: string; relation: string | null; persons: { full_name: string; phone: string | null } | null };
type Halaqa = { id: string; name: string };
type Rec = { id: string; held_on: string; kind: string; surah_from: number; ayah_from: number; surah_to: number; ayah_to: number; rating: string | null };

export default function StudentProfile({ orgId, studentId, onBack }: { orgId: string; studentId: string; onBack: () => void }) {
  const [person, setPerson] = useState<Person | null>(null);
  const [enrs, setEnrs] = useState<Enr[]>([]);
  const [guardians, setGuardians] = useState<Guardian[]>([]);
  const [halaqat, setHalaqat] = useState<Halaqa[]>([]);
  const [target, setTarget] = useState("");
  const [g, setG] = useState({ name: "", phone: "", relation: "" });
  const [msg, setMsg] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [reason, setReason] = useState("");
  const [recs, setRecs] = useState<Rec[]>([]);
  const [KIND, setKIND] = useState<Record<string, string>>({});
  const [surahNames, setSurahNames] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    const s = await supabase.from("students").select("persons(id, full_name, phone, birth_date, gender, notes, deleted_at)").eq("id", studentId).single();
    setPerson((s.data as unknown as { persons: Person } | null)?.persons ?? null);
    const [e, gu, h] = await Promise.all([
      supabase.from("halaqa_enrollments").select("id, starts_on, ends_on, halaqat(name)").eq("student_id", studentId).order("starts_on", { ascending: false }),
      supabase.from("student_guardians").select("guardian_person_id, relation, persons:guardian_person_id(full_name, phone)").eq("student_id", studentId),
      supabase.from("halaqat").select("id, name").eq("org_id", orgId).order("name"),
    ]);
    const [rc, sn] = await Promise.all([
      supabase.from("recitations").select("id, held_on, kind, surah_from, ayah_from, surah_to, ayah_to, rating").eq("student_id", studentId).eq("status", "completed").order("held_on", { ascending: false }).limit(20),
      supabase.from("quran_surahs").select("id, name_ar"),
    ]);
    setRecs((rc.data as Rec[]) ?? []);
    loadOrgSettings(orgId).then((r) => setKIND(Object.fromEntries(r.settings.kinds.map((k) => [k.key, k.label]))));
    setSurahNames(Object.fromEntries(((sn.data ?? []) as { id: number; name_ar: string }[]).map((x) => [x.id, x.name_ar])));
    setEnrs((e.data as unknown as Enr[]) ?? []);
    setGuardians((gu.data as unknown as Guardian[]) ?? []);
    setHalaqat((h.data as Halaqa[]) ?? []);
  }, [studentId, orgId]);
  useEffect(() => { load(); }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!person) return;
    const { error } = await supabase.from("persons").update({
      full_name: person.full_name, phone: person.phone || null, birth_date: person.birth_date || null,
      gender: person.gender, notes: person.notes || null }).eq("id", person.id);
    setMsg(error ? "تعذر الحفظ" : "تم الحفظ");
  }

  async function transfer() {
    if (!target) return;
    const today = new Date().toISOString().slice(0, 10);
    const a = await supabase.from("halaqa_enrollments").update({ ends_on: today }).eq("student_id", studentId).is("ends_on", null);
    if (a.error) return setMsg("تعذر النقل");
    const b = await supabase.from("halaqa_enrollments").insert({ org_id: orgId, student_id: studentId, halaqa_id: target, starts_on: today });
    setMsg(b.error ? "تعذر النقل" : "تم النقل"); setTarget(""); load();
  }

  async function addGuardian(e: React.FormEvent) {
    e.preventDefault();
    const p = await supabase.from("persons").insert({ org_id: orgId, full_name: g.name, phone: g.phone || null }).select("id").single();
    if (p.error) return setMsg("تعذر الحفظ");
    const r = await supabase.from("student_guardians").insert({ student_id: studentId, guardian_person_id: p.data.id, relation: g.relation || null, is_primary: guardians.length === 0 });
    setMsg(r.error ? "تعذر الحفظ" : ""); setG({ name: "", phone: "", relation: "" }); load();
  }

  async function archive() {
    if (!person) return;
    const { error } = await supabase.rpc("archive_person", { p_person: person.id, p_reason: reason || null });
    if (error) setMsg("تعذر الأرشفة"); else onBack();
  }
  async function restore() {
    if (!person) return;
    const { error } = await supabase.rpc("restore_person", { p_person: person.id });
    setMsg(error ? "تعذرت الاستعادة (قد يكون الرقم القومي مستخدماً لسجل آخر)" : "تمت الاستعادة. أضفه لحلقة من جديد."); load();
  }

  if (!person) return <p>جارٍ التحميل…</p>;
  const set = (k: keyof Person, v: string) => setPerson({ ...person, [k]: v === "" ? null : v } as Person);

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-sm underline">← رجوع للطلاب</button>
      <form onSubmit={save} className="bg-white rounded-2xl shadow p-4 grid gap-2 md:grid-cols-2">
        <input className="border rounded-lg p-2 md:col-span-2" value={person.full_name} onChange={(e) => setPerson({ ...person, full_name: e.target.value })} required />
        <input className="border rounded-lg p-2" placeholder="الهاتف" value={person.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
        <input className="border rounded-lg p-2" type="date" value={person.birth_date ?? ""} onChange={(e) => set("birth_date", e.target.value)} />
        <select className="border rounded-lg p-2" value={person.gender ?? ""} onChange={(e) => set("gender", e.target.value)}>
          <option value="">الجنس</option><option value="male">ذكر</option><option value="female">أنثى</option>
        </select>
        <textarea className="border rounded-lg p-2 md:col-span-2" placeholder="ملاحظات" value={person.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
        <button className="bg-brand-600 text-white rounded-lg p-2 md:col-span-2">حفظ</button>
      </form>
      {msg && <p className="text-sm text-amber-700">{msg}</p>}

      <section className="bg-white rounded-2xl shadow p-4 space-y-3">
        <h2 className="font-bold">الحلقات</h2>
        <ul className="divide-y text-sm">
          {enrs.map((x) => (
            <li key={x.id} className="py-2 flex justify-between">
              <span>{x.halaqat?.name}</span>
              <span className="text-slate-500">{x.starts_on} ← {x.ends_on ?? "حتى الآن"}</span>
            </li>
          ))}
          {enrs.length === 0 && <li className="py-2 text-slate-500">غير منتسب لحلقة.</li>}
        </ul>
        <div className="flex gap-2">
          <select className="flex-1 border rounded-lg p-2" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">نقل / إسناد إلى حلقة…</option>
            {halaqat.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
          <button type="button" onClick={transfer} className="border rounded-lg px-4">تنفيذ</button>
        </div>
      </section>

      <section className="bg-white rounded-2xl shadow p-4 space-y-3">
        <h2 className="font-bold">آخر التسميعات</h2>
        <ul className="divide-y text-sm">
          {recs.map((x) => (
            <li key={x.id} className="py-2 flex justify-between gap-2">
              <span>{KIND[x.kind] ?? x.kind}: {surahNames[x.surah_from]} {x.ayah_from}{(x.surah_to !== x.surah_from || x.ayah_to !== x.ayah_from) && <> ← {x.surah_to !== x.surah_from ? surahNames[x.surah_to] + " " : ""}{x.ayah_to}</>}</span>
              <span className="text-slate-500 whitespace-nowrap">{x.rating ?? ""} {x.held_on}</span>
            </li>
          ))}
          {recs.length === 0 && <li className="py-2 text-slate-500">لا توجد تسميعات مسجلة.</li>}
        </ul>
      </section>

      <section className="bg-white rounded-2xl shadow p-4 space-y-3">
        <h2 className="font-bold">أولياء الأمور</h2>
        <ul className="divide-y text-sm">
          {guardians.map((x) => (
            <li key={x.guardian_person_id} className="py-2 flex justify-between">
              <span>{x.persons?.full_name} {x.relation && <span className="text-slate-500">({x.relation})</span>}</span>
              <span dir="ltr" className="text-slate-500">{x.persons?.phone}</span>
            </li>
          ))}
          {guardians.length === 0 && <li className="py-2 text-slate-500">لم يُسجَّل ولي أمر.</li>}
        </ul>
        <form onSubmit={addGuardian} className="grid gap-2 md:grid-cols-4">
          <input className="border rounded-lg p-2 md:col-span-2" placeholder="اسم ولي الأمر" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} required />
          <input className="border rounded-lg p-2" placeholder="الهاتف" value={g.phone} onChange={(e) => setG({ ...g, phone: e.target.value })} />
          <input className="border rounded-lg p-2" placeholder="الصلة (أب، أم…)" value={g.relation} onChange={(e) => setG({ ...g, relation: e.target.value })} />
          <button className="bg-brand-600 text-white rounded-lg p-2 md:col-span-4">إضافة ولي أمر</button>
        </form>
      </section>

      <section className="bg-white rounded-2xl shadow p-4 space-y-2 border border-red-100">
        {person.deleted_at ? (
          <>
            <p className="text-sm text-slate-600">هذا الطالب مؤرشف. بياناته وتاريخه محفوظان.</p>
            <button onClick={restore} className="border rounded-lg px-3 py-2 text-sm">استعادة</button>
          </>
        ) : confirmArchive ? (
          <>
            <p className="text-sm">سيتم إخراجه من حلقاته الحالية مع حفظ تاريخه. يمكنك استعادته لاحقاً.</p>
            <input className="w-full border rounded-lg p-2 text-sm" placeholder="السبب (اختياري)" value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex gap-2">
              <button onClick={archive} className="bg-red-600 text-white rounded-lg px-3 py-2 text-sm">تأكيد الأرشفة</button>
              <button onClick={() => setConfirmArchive(false)} className="border rounded-lg px-3 py-2 text-sm">تراجع</button>
            </div>
          </>
        ) : (
          <button onClick={() => setConfirmArchive(true)} className="text-red-700 text-sm underline">أرشفة الطالب</button>
        )}
      </section>
    </div>
  );
}
