// فحص SEO دائم — يُشغَّل بكل تشغيل يدور فيه التناوب على زاوية SEO
// الاستخدام: node scripts/check-seo.js [مجلد _site]
const fs = require("fs");
const path = require("path");

const SITE = process.argv[2] || "_site";
// المسار الأساسي كما بـ.eleventy.js (pathPrefix) — تحتاج لتبقى مطابقة لو تغيّر هناك.
// كان "/hakolah" وقت كتابة هذا الفحص (استضافة GitHub Pages الفرعية)، لكن الموقع
// انتقل لدومين خاص (hakolah.com، pathPrefix: "/") بتاريخ 2026-09-29 — قبل إضافة هذا
// الفحص بـ3 أيام فقط (2026-09-26) ولم يُحدَّث معه. النتيجة: فحص "روابط داخلية مكسورة"
// كان صفرياً دائماً منذ حينها لأن كل href يبدأ بـ"/" لا "/hakolah" فيُتجاهَل بالكامل —
// لم يفحص رابطاً واحداً فعلياً لنحو 7 أسابيع، لا أنه لم يجد شيئاً. صُحِّح 2026-11-17
// (زاوية SEO) — ليطابق pathPrefix الفعلي الحالي.
const BASE_PREFIX = "";

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.name.endsWith(".html")) out.push(p);
  }
  return out;
}

const files = walk(SITE);
const titles = new Map();
const descs = new Map();
const issues = [];

for (const f of files) {
  const html = fs.readFileSync(f, "utf8");
  const rel = path.relative(SITE, f);

  const titleMatch = html.match(/<title>([^<]*)<\/title>/);
  const title = titleMatch ? titleMatch[1].trim() : null;
  const descMatch = html.match(/<meta name="description" content="([^"]*)"/);
  const desc = descMatch ? descMatch[1].trim() : null;
  const canonicalMatch = html.match(/<link rel="canonical" href="([^"]*)"/);
  const h1Count = (html.match(/<h1[ >]/g) || []).length;
  const noindex = /<meta name="robots" content="noindex|http-equiv="refresh"/.test(html);

  if (!title) issues.push(`${rel}: بلا <title>`);

  if (!noindex) {
    if (title) {
      if (title.length > 60) issues.push(`${rel}: عنوان طويل (${title.length} حرف): "${title}"`);
      if (!titles.has(title)) titles.set(title, []);
      titles.get(title).push(rel);
    }
    if (!desc) issues.push(`${rel}: بلا meta description`);
    else {
      if (desc.length > 160) issues.push(`${rel}: وصف طويل (${desc.length} حرف)`);
      if (desc.length < 50) issues.push(`${rel}: وصف قصير جداً (${desc.length} حرف): "${desc}"`);
      if (!descs.has(desc)) descs.set(desc, []);
      descs.get(desc).push(rel);
    }
    if (!canonicalMatch) issues.push(`${rel}: بلا canonical`);
    if (h1Count === 0) issues.push(`${rel}: بلا أي h1`);
    if (h1Count > 1) issues.push(`${rel}: أكثر من h1 واحد (${h1Count})`);
  }
}

console.log(`فُحص ${files.length} صفحة\n`);

const dupTitles = [...titles.entries()].filter(([, v]) => v.length > 1);
const dupDescs = [...descs.entries()].filter(([, v]) => v.length > 1);

console.log(`== عناوين مكررة بين صفحات مختلفة: ${dupTitles.length} ==`);
for (const [t, files] of dupTitles.slice(0, 20)) {
  console.log(`  "${t}" -> ${files.join(", ")}`);
}

console.log(`\n== أوصاف meta مكررة بين صفحات مختلفة: ${dupDescs.length} ==`);
for (const [d, files] of dupDescs.slice(0, 20)) {
  console.log(`  "${d.slice(0, 60)}..." -> ${files.join(", ")}`);
}

console.log(`\n== مشاكل أخرى: ${issues.length} ==`);
for (const i of issues.slice(0, 60)) console.log(`  ${i}`);
if (issues.length > 60) console.log(`  ... و${issues.length - 60} أخرى`);
// فحص روابط داخلية مكسورة (href/src تبدأ بـBASE_PREFIX وتشير لملف غير موجود فعلياً بـ_site)
function internalLinkExists(hrefPath) {
  let clean = hrefPath.split("#")[0].split("?")[0];
  if (clean.startsWith(BASE_PREFIX)) clean = clean.slice(BASE_PREFIX.length);
  if (clean === "" || clean === "/") return true;
  const fsPath = path.join(SITE, decodeURIComponent(clean));
  if (fs.existsSync(fsPath)) return true;
  if (fs.existsSync(path.join(fsPath, "index.html"))) return true;
  return false;
}

const brokenLinksByFile = new Map();
for (const f of files) {
  const html = fs.readFileSync(f, "utf8");
  const rel = path.relative(SITE, f);
  const hrefs = [...html.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map((m) => m[1]);
  for (const href of hrefs) {
    if (href.startsWith("//")) continue; // protocol-relative (خارجي)
    if (!href.startsWith(BASE_PREFIX)) continue; // رابط خارج نطاق الموقع، ليس شأننا هنا
    if (!internalLinkExists(href)) {
      if (!brokenLinksByFile.has(rel)) brokenLinksByFile.set(rel, new Set());
      brokenLinksByFile.get(rel).add(href);
    }
  }
}

console.log(`\n== روابط داخلية مكسورة: ${brokenLinksByFile.size} صفحة متأثرة ==`);
for (const [rel, links] of [...brokenLinksByFile.entries()].slice(0, 30)) {
  console.log(`  ${rel} -> ${[...links].join(", ")}`);
}

// فحص صلاحية JSON-LD (Schema.org)، og:image مطلق، ومeta viewport — يُضاف 2026-09-26 (زاوية SEO)
const ldJsonIssues = [];
const ogImageIssues = [];
const viewportIssues = [];
for (const f of files) {
  const html = fs.readFileSync(f, "utf8");
  const rel = path.relative(SITE, f);
  const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  for (const m of ldBlocks) {
    try {
      JSON.parse(m[1]);
    } catch (e) {
      ldJsonIssues.push(`${rel}: JSON-LD غير صالح — ${e.message}`);
    }
  }
  const ogImageMatch = html.match(/<meta property="og:image" content="([^"]*)"/);
  if (ogImageMatch && !/^https?:\/\//.test(ogImageMatch[1])) {
    ogImageIssues.push(`${rel}: og:image غير مطلق ("${ogImageMatch[1]}")`);
  }
  if (!/<meta name="viewport"/.test(html)) {
    viewportIssues.push(`${rel}: بلا meta viewport`);
  }
}

console.log(`\n== صلاحية JSON-LD (Schema.org): ${ldJsonIssues.length} خطأ ==`);
for (const i of ldJsonIssues.slice(0, 30)) console.log(`  ${i}`);

console.log(`\n== og:image غير مطلق (لن يظهر صحيحاً بمشاركات السوشال): ${ogImageIssues.length} ==`);
for (const i of ogImageIssues.slice(0, 30)) console.log(`  ${i}`);

console.log(`\n== صفحات بلا meta viewport: ${viewportIssues.length} ==`);
for (const i of viewportIssues.slice(0, 30)) console.log(`  ${i}`);

// فحص صلاحية روابط hreflang (alternate) — يتأكد أن كل href بـ<link rel="alternate" hreflang>
// يشير فعلياً لملف موجود بـ_site، لا لصفحة محذوفة/منقولة. يُضاف 2026-11-11 (زاوية SEO).
function urlToFsPath(urlStr) {
  try {
    const u = new URL(urlStr);
    let p = u.pathname;
    if (p.startsWith(BASE_PREFIX)) p = p.slice(BASE_PREFIX.length);
    if (p === "" || p === "/") p = "/index.html";
    if (p.endsWith("/")) p += "index.html";
    return path.join(SITE, decodeURIComponent(p));
  } catch {
    return null;
  }
}

const hreflangTagRe = /<link rel="alternate" hreflang="([^"]*)" href="([^"]*)"\s*\/?>/g;
const brokenHreflang = [];
const missingHreflang = [];
for (const f of files) {
  const html = fs.readFileSync(f, "utf8");
  const rel = path.relative(SITE, f);
  const noindex = /<meta name="robots" content="noindex|http-equiv="refresh"/.test(html);
  const tags = [...html.matchAll(hreflangTagRe)];
  if (tags.length === 0 && !noindex) missingHreflang.push(rel);
  for (const m of tags) {
    const [, hreflang, href] = m;
    const fsPath = urlToFsPath(href);
    if (!fsPath || !fs.existsSync(fsPath)) {
      brokenHreflang.push(`${rel}: hreflang="${hreflang}" href="${href}" -> غير موجود`);
    }
  }
}

console.log(`\n== روابط hreflang مكسورة (تشير لصفحة غير موجودة): ${brokenHreflang.length} ==`);
for (const i of brokenHreflang.slice(0, 30)) console.log(`  ${i}`);

console.log(`\n== صفحات قابلة للفهرسة بلا أي وسم hreflang: ${missingHreflang.length} ==`);
for (const i of missingHreflang.slice(0, 30)) console.log(`  ${i}`);

// فحص تبادلية واكتمال hreflang (كل صفحة تتضمّن: نفسها + مقابلها بالغة الأخرى + x-default) —
// دائم، يُشغَّل بكل تشغيل يدور فيه التناوب على زاوية SEO. قبل هذا كان الفحص على عيّنة يدوية
// فقط (index.html/en/index.html، 2026-11-14) — هذا يعمّمه برمجياً على كل صفحة قابلة للفهرسة،
// ويكشف خطأ حقيقي محتمل: صفحة A تشير إلى B (hreflang) لكن B لا تشير رجوعاً إلى A (بيانات
// langSwitchUrl غير متطابقة بالطرفين، لا يكشفه فحص "الرابط موجود" وحده). يُضاف 2026-11-17.
function urlsEqual(a, b) {
  const norm = (u) => u.replace(/\/+$/, "").toLowerCase();
  return norm(a) === norm(b);
}

function pageUrlFromFsPath(fsPath) {
  let rel = path.relative(SITE, fsPath).split(path.sep).join("/");
  if (rel === "index.html") rel = "";
  else if (rel.endsWith("/index.html")) rel = rel.slice(0, -"index.html".length);
  // صفحة بامتداد صريح (مثل foo.html) تبقى كما هي — لا تحويل مطلوب
  return `https://hakolah.com${BASE_PREFIX}/${rel}`.replace(/([^:])\/{2,}/g, "$1/");
}

const reciprocityIssues = [];
for (const f of files) {
  const html = fs.readFileSync(f, "utf8");
  const rel = path.relative(SITE, f);
  const noindex = /<meta name="robots" content="noindex|http-equiv="refresh"/.test(html);
  if (noindex) continue;
  const tags = [...html.matchAll(hreflangTagRe)];
  if (tags.length === 0) continue; // مُسجَّل مسبقاً أعلاه بـmissingHreflang

  const ownUrl = pageUrlFromFsPath(f);
  const hasXDefault = tags.some((m) => m[1] === "x-default");
  if (!hasXDefault) reciprocityIssues.push(`${rel}: بلا hreflang="x-default"`);

  const nonDefaultTags = tags.filter((m) => m[1] !== "x-default");
  const selfTag = nonDefaultTags.find((m) => urlsEqual(m[2], ownUrl));
  if (!selfTag) {
    reciprocityIssues.push(`${rel}: hreflang لا يتضمّن رابطاً للصفحة نفسها (${ownUrl})`);
  }

  for (const m of nonDefaultTags) {
    const [, hreflang, href] = m;
    if (urlsEqual(href, ownUrl)) continue; // هذا هو self tag، فُحص أعلاه
    const targetFsPath = urlToFsPath(href);
    if (!targetFsPath || !fs.existsSync(targetFsPath)) continue; // مُسجَّل مسبقاً بـbrokenHreflang
    const targetHtml = fs.readFileSync(targetFsPath, "utf8");
    const targetTags = [...targetHtml.matchAll(hreflangTagRe)];
    const pointsBack = targetTags.some((tm) => tm[1] !== "x-default" && urlsEqual(tm[2], ownUrl));
    if (!pointsBack) {
      reciprocityIssues.push(
        `${rel}: يشير إلى ${href} (hreflang="${hreflang}") لكنها لا تشير رجوعاً لهذه الصفحة`,
      );
    }
  }
}

console.log(
  `\n== مشاكل تبادلية/اكتمال hreflang (reciprocal/self/x-default): ${reciprocityIssues.length} ==`,
);
for (const i of reciprocityIssues.slice(0, 40)) console.log(`  ${i}`);

// فحص تطابق canonical الذاتي، اكتمال Open Graph/Twitter Card، وتطابق lang/dir مع مسار
// الصفحة — دائم، يُشغَّل بكل تشغيل يدور فيه التناوب على زاوية SEO. الثلاثة كانت فحوصاً
// مؤقتة فقط (سكربت تحقّق غير دائم، تشغيل 2026-11-24 الصباحي) أعطت صفر مشكلة حينها على
// 170 صفحة — تحوّلت هنا لفحص دائم بدل إعادة الحساب يدوياً كل مرة يدور فيها التناوب على
// زاوية SEO (سياسة الملف #6 بسجل المشاكل). يُضاف 2026-11-27 (زاوية SEO).
const canonicalSelfIssues = [];
const ogTwitterIssues = [];
const langDirIssues = [];
const OG_TWITTER_REQUIRED = [
  [/<meta property="og:title" content="[^"]*"/, "og:title"],
  [/<meta property="og:description" content="[^"]*"/, "og:description"],
  [/<meta property="og:type" content="[^"]*"/, "og:type"],
  [/<meta name="twitter:card" content="[^"]*"/, "twitter:card"],
];

for (const f of files) {
  const html = fs.readFileSync(f, "utf8");
  const rel = path.relative(SITE, f);
  const noindex = /<meta name="robots" content="noindex|http-equiv="refresh"/.test(html);
  if (noindex) continue; // نفس استثناء بقية فحوصات SEO أعلاه — noindex ليست فرصة ظهور حقيقية

  // (1) تطابق canonical الذاتي — يكشف صفحة تعلن كانونيكال خاطئاً يشير لصفحة أخرى بالخطأ،
  // عطل مختلف عن "بلا canonical" المفحوص أصلاً بالحلقة الأولى أعلى الملف.
  const canonicalMatch = html.match(/<link rel="canonical" href="([^"]*)"/);
  if (canonicalMatch) {
    const ownUrl = pageUrlFromFsPath(f);
    if (!urlsEqual(canonicalMatch[1], ownUrl)) {
      canonicalSelfIssues.push(
        `${rel}: canonical="${canonicalMatch[1]}" لا يطابق رابط الصفحة نفسها (${ownUrl})`,
      );
    }
  }

  // (2) اكتمال Open Graph / Twitter Card — check-seo.js الحالي يفحص فقط إطلاقية og:image،
  // لا وجود بقية الوسوم.
  const missing = OG_TWITTER_REQUIRED.filter(([re]) => !re.test(html)).map(([, name]) => name);
  if (missing.length) ogTwitterIssues.push(`${rel}: ناقص ${missing.join(", ")}`);

  // (3) تطابق lang/dir بوسم <html> مع مسار الصفحة (en/ → lang="en" dir="ltr"،
  // غيرها → lang="ar" dir="rtl").
  const relFwd = rel.split(path.sep).join("/");
  const isEnglish = relFwd === "en" || relFwd.startsWith("en/");
  const expectedLang = isEnglish ? "en" : "ar";
  const expectedDir = isEnglish ? "ltr" : "rtl";
  const htmlTagMatch = html.match(/<html([^>]*)>/);
  if (!htmlTagMatch) {
    langDirIssues.push(`${rel}: بلا وسم <html>`);
  } else {
    const tag = htmlTagMatch[1];
    const langMatch = tag.match(/\blang="([^"]*)"/);
    const dirMatch = tag.match(/\bdir="([^"]*)"/);
    if (!langMatch) langDirIssues.push(`${rel}: <html> بلا lang`);
    else if (langMatch[1] !== expectedLang)
      langDirIssues.push(`${rel}: lang="${langMatch[1]}" متوقَّع "${expectedLang}"`);
    if (!dirMatch) langDirIssues.push(`${rel}: <html> بلا dir`);
    else if (dirMatch[1] !== expectedDir)
      langDirIssues.push(`${rel}: dir="${dirMatch[1]}" متوقَّع "${expectedDir}"`);
  }
}

console.log(`\n== عدم تطابق canonical مع رابط الصفحة نفسها: ${canonicalSelfIssues.length} ==`);
for (const i of canonicalSelfIssues.slice(0, 30)) console.log(`  ${i}`);

console.log(`\n== نقص وسوم Open Graph/Twitter Card: ${ogTwitterIssues.length} ==`);
for (const i of ogTwitterIssues.slice(0, 30)) console.log(`  ${i}`);

console.log(`\n== عدم تطابق lang/dir مع مسار الصفحة (صفحات قابلة للفهرسة فقط): ${langDirIssues.length} ==`);
for (const i of langDirIssues.slice(0, 30)) console.log(`  ${i}`);
