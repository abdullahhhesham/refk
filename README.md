# رِفْق

نظام مجاني وغير ربحي لإدارة التحفيظ والمقارئ. واجهة عربية RTL (PWA).

## التقنية
React + TypeScript + Tailwind على Cloudflare، وSupabase (Postgres + Auth + RLS).

## التشغيل محلياً
```
cp .env.example .env   # املأ بيانات Supabase
npm install
npm run dev
```

## قاعدة البيانات
الملفات في `supabase/migrations`. المرحلة 1: المؤسسات، المقارئ، الحلقات، العضويات والصلاحيات، الأشخاص، الطلاب، أولياء الأمور.

## النشر
`wrangler.jsonc` جاهز: يخدم مجلد `dist` كتطبيق صفحة واحدة. الأمر: `npm run build`.
