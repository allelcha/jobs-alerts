# وظيفتي — تنبيهات الوظائف في الجزائر

تطبيق ويب عربي (RTL) يراقب مصادر التوظيف الجزائرية، ويطابق كل عرض جديد مع تخصص
المستخدم وولايته ومستواه، ويبعث التنبيه فوراً على **تلغرام**.

- الواجهة: صفحة واحدة، عربية من اليمين لليسار، بنفسجية، بلا أي مكتبة خارجية.
- المحرك: Node.js (بدون إطار عمل) — يخدم الواجهة وواجهة API، ويشغّل دورة جلب
  المصادر كل 5 دقائق، وبوت تلغرام (long polling، بلا webhook).
- قاعدة البيانات: PostgreSQL (Neon المجاني) في الإنتاج، SQLite محلياً للتطوير.
- مجاني 100%: بلا بطاقة، بلا SMS، بلا خدمة مدفوعة.

## المصادر المراقبة

| المصدر | الطريقة | الحالة |
| --- | --- | --- |
| sfnemploi.com | WordPress REST API (`/wp-json/wp/v2/posts`) | ✅ يعمل |
| تلغرام @sfnemploi | قراءة المعاينة العمومية `t.me/s/<channel>` | ✅ يعمل |
| تلغرام @Jobs_dz7 | قراءة المعاينة العمومية | ✅ يعمل |

مصادر لا يمكن مراقبتها من خارج الجزائر: **ANEM** (anem.dz لا يستجيب لعنوان أجنبي)،
**Ouedkniss** (واجهته تطلب proof-of-work captcha)، و emploi-dz.com / wadifa-dz.com
(أخطاء TLS). التفاصيل في تقرير البناء.

## تشغيل محلي

```bash
npm install
SQLITE_PATH=/tmp/jobs.db ADMIN_KEY=devkey PORT=8080 node server.js
# افتح http://localhost:8080
```

بلا `DATABASE_URL` يستعمل SQLite في `SQLITE_PATH` (الافتراضي `/tmp/jobs-alerts.db`).

## متغيرات البيئة

| المتغير | الوظيفة |
| --- | --- |
| `DATABASE_URL` | رابط PostgreSQL (Neon). إذا غاب: SQLite محلي. |
| `TELEGRAM_TOKEN` | توكن بوت تلغرام من BotFather. بدونه يعمل الموقع بلا تنبيهات. |
| `APP_URL` | رابط التطبيق العام (يُستعمل في رسائل البوت). |
| `ADMIN_KEY` | مفتاح نقاط `/api/admin/*` (sync يدوي وإحصائيات). |
| `SYNC_INTERVAL_MIN` | دورة جلب المصادر بالدقائق (افتراضي 5). |

## واجهة API

- `GET /healthz` — حالة الخدمة فقط (`{ok:true}`).
- `GET /api/stats` — عدد العروض (إحصاء عام).
- `GET /api/config` — التخصصات، الولايات، المستويات، اسم البوت.
- `GET /api/jobs?q=&wilaya=&spec=&limit=` — العروض مع فلترة.
- `POST /api/register` — `{specialty, wilaya, level, free_text?}` → `{id, deep_link}`.
- `GET /api/me` — ملف صاحب الجلسة (كوكي `wj_session` فقط، لا يقبل معرّفاً من الخارج).
- `GET /api/status/:id` — للأدمن أو لصاحب الجلسة نفسها فقط.
- `POST /api/admin/sync` — جلب فوري (يتطلب ترويسة `x-admin-key`).
- `GET /api/admin/stats` — إحصائيات (نفس المفتاح).

## أوامر البوت

`/start` · `/me` · `/mode instant|daily` · `/latest` · `/stop` · `/help`

## التنبيهات

- **instant** (افتراضي): رسالة فورية لكل عرض مطابق.
- **daily**: خلاصة واحدة كل يوم على 09:00 (08:00 UTC).

## النشر (Render مجاني)

1. Web Service من هذا المستودع، `npm install` ثم `npm start`.
2. متغيرات البيئة أعلاه.
3. ملف `.github/workflows/keepalive.yml` ينبّه الخدمة كل 10 دقائق حتى لا تنام
   (متغير المستودع `APP_URL`).

## بنية الكود

```
server.js            خادم HTTP: الواجهة + API + الدورة الدورية
lib/store.js         طبقة التخزين (Postgres / SQLite)
lib/sources.js       قارئات المصادر وتطبيع العروض
lib/matching.js      تطبيع عربي + مطابقة التخصص/الولاية/المستوى
lib/telegram.js      بوت تلغرام والأوامر
lib/alerts.js        إرسال التنبيهات الفورية والخلاصة اليومية
lib/data.js          الولايات الـ58، التخصصات، المستويات
public/              الواجهة (HTML/CSS/JS بلا بناء)
```
