// فاحص وصف قالبي — يكشف عناصر تتجاوز حد الطول الأدنى (25 حرفاً بـ
// check-data-quality.js) لكنها فعلياً مجرد قالب "الاسم: النوع في المنطقة،
// البحرين" بلا أي معلومة حقيقية عن المكان (تخصّص، أطباق، جو، إلخ). هذا
// يفوت فحص الطول وفحص التكرار الحرفي (check-duplicate-descriptions.js) لأن
// كل نص مختلف شكلياً (اسم/منطقة مختلفان) رغم كونه نفس القالب فعلياً.
// النتيجة قائمة تحتاج مراجعة بشرية (بعضها مقصود/مقبول كوصف أولي لحين توفّر
// نص أفضل من محمد) — ليس كل تطابق يعني إصلاحاً واجباً.
//   node scripts/check-template-descriptions.js            كل الأقسام
//   node scripts/check-template-descriptions.js cafes      قسم واحد
const fs = require("fs");
const path = require("path");

const SRC = path.join(__dirname, "..", "src");
const SECTIONS = ["bakeries", "cafes", "car-shops", "places", "restaurants", "stores"];
const MAX_LEN = 70; // أطول من هذا غالباً وصف حقيقي حتى لو ذكر منطقة

function frontMatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return m ? m[1] : "";
}

// يفهم صيغة YAML block scalar (desc: |- ... بأسطر تالية) وليس فقط قيمة سطر واحد
function fieldText(fm, name) {
  const lines = fm.split(/\r?\n/);
  const idx = lines.findIndex((l) => new RegExp(`^[ \\t]*${name}:[ \\t]*(\\||>)`).test(l));
  if (idx !== -1) {
    const indent = lines[idx].match(/^[ \t]*/)[0].length;
    const parts = [];
    for (let i = idx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === "") continue;
      const li = line.match(/^[ \t]*/)[0].length;
      if (li <= indent) break;
      parts.push(line.trim());
    }
    return parts.join(" ");
  }
  const m = fm.match(new RegExp(`(^|\\n)[ \\t]*${name}:[ \\t]*(.*)`));
  return m ? m[2].trim().replace(/^["']|["']$/g, "") : "";
}

// قالب "[الاسم:] نوع المحل في المنطقة[، البحرين]." — صفر تفاصيل حقيقية غير
// الاسم/النوع/الموقع (اللي أصلاً معروضة بعناصر أخرى بالصفحة: title/maps)
const TEMPLATE_EN =
  /\b(cafe|caf[ée]|restaurant|food|branch|pizza|pastries|juice bar|teahouse|shop)\b[\s\S]* in [\p{L}\p{M}' .-]+(, ?Bahrain)?\.?$/iu;

function main() {
  const only = process.argv[2];
  const sections = SECTIONS.filter((s) => !only || s === only);
  if (!sections.length) {
    console.error(`ما فيه قسم اسمه "${only}"`);
    process.exit(1);
  }

  const rows = [];
  for (const slug of sections) {
    const dir = path.join(SRC, slug);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".md"))) {
      const fm = frontMatter(fs.readFileSync(path.join(dir, file), "utf8"));
      const descEn = fieldText(fm, "desc_en");
      const desc = fieldText(fm, "desc");
      if (descEn.length > 0 && descEn.length <= MAX_LEN && TEMPLATE_EN.test(descEn)) {
        rows.push({ slug, file, desc, descEn });
      }
    }
  }

  if (!rows.length) {
    console.log("لا عنصر يطابق القالب العام — صفر نتيجة.");
    return;
  }
  console.log(
    `== ${rows.length} عنصراً بوصف يطابق قالب "اسم/نوع في منطقة" (يحتاج مراجعة، ليس كلها بالضرورة فجوة) ==\n`
  );
  for (const r of rows) {
    console.log(`${r.slug}/${r.file}`);
    console.log(`  AR: ${r.desc}`);
    console.log(`  EN: ${r.descEn}`);
  }
}

main();
