/*
  خطوة بعد البناء: تصغير مخرجات _site (CSS/JS/HTML) وضغط صور لوحة التحكم
  المرفوعة (src/assets/uploads) وصور الأدلة (src/assets/guides) وصور منيو
  العرض التجريبي (src/assets/menu-demo) لتقليل حجم التحميل. يعمل على مخرجات
  البناء فقط — لا يغيّر أي ملف مصدر تحت src/ (الصورة الأصلية تبقى بالمستودع
  كما رفعها المستخدم)، والتصغير/الضغط يصير مرة وحدة أثناء npm run build.
  (2026-11-18: وسّعنا النطاق من uploads فقط إلى guides/menu-demo أيضاً —
  كانت صورهما تُنشر بلا أي ضغط، 24% توفير بالقياس، بلا أي قيد ترخيص يمنع
  إعادة الترميز: صور guides ملك الموقع "AI illustration · Hakolah"، وصور
  menu-demo من Unsplash برخصتها المجانية التي تسمح بالتعديل — انظر
  src/assets/menu-demo/SOURCES.txt.)
*/
const fs = require("fs");
const path = require("path");
const CleanCSS = require("clean-css");
const { minify: minifyJs } = require("terser");
const { minify: minifyHtml } = require("html-minifier-terser");
const sharp = require("sharp");

const SITE_DIR = path.join(__dirname, "..", "_site");
const COMPRESSED_IMAGE_DIRS = ["uploads", "guides", "menu-demo"].map((d) =>
  path.join(SITE_DIR, "assets", d)
);
const IMAGE_MAX_WIDTH = 1600;
const PHOTO_COPYRIGHT =
  "Copyright Mohamed - CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) - hakolah.com";
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

function walk(dir) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) {
      out.push(...walk(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

// أبعاد الصور المحلية بوسم <img> (width/height) عشان المتصفح يحجز مكانها قبل
// التحميل فما تقفز الصفحة (CLS). النسبة هي المهم؛ الـCSS (height: auto) يحدد الحجم الفعلي
const imgDimsCache = new Map();
async function addImgDims(html) {
  const tags = [...html.matchAll(/<img\b[^>]*>/g)].filter((m) => !/\swidth=/.test(m[0]));
  for (const [tag] of tags) {
    const src = (tag.match(/\ssrc="(\/assets\/[^"?#]+)"/) || [])[1];
    if (!src || !IMAGE_EXTENSIONS.has(path.extname(src).toLowerCase())) continue;
    if (!imgDimsCache.has(src)) {
      const file = path.join(SITE_DIR, decodeURIComponent(src));
      let dims = null;
      if (fs.existsSync(file)) {
        const m = await sharp(file).metadata();
        const o = m.autoOrient || m;
        if (o.width && o.height) dims = o;
      }
      imgDimsCache.set(src, dims);
    }
    const d = imgDimsCache.get(src);
    if (d)
      html = html.replace(
        tag,
        tag.replace(/^<img\b/, `<img width="${d.width}" height="${d.height}"`)
      );
  }
  return html;
}

async function run() {
  if (!fs.existsSync(SITE_DIR)) {
    console.error("لا يوجد مجلد _site — شغّل npm run build أولاً");
    process.exit(1);
  }

  // لون لوحة التحكم (theme.css المولَّد من theme.json) يُلحق بآخر style.css: نفس ترتيب التطبيق
  // (بعد القيم الافتراضية) بلا ملف ثانٍ يؤخّر رسم كل صفحة
  const themeCss = path.join(SITE_DIR, "theme.css");
  if (fs.existsSync(themeCss)) {
    fs.appendFileSync(
      path.join(SITE_DIR, "css", "style.css"),
      "\n" + fs.readFileSync(themeCss, "utf8")
    );
    try {
      fs.rmSync(themeCss);
    } catch (err) {
      // بعض بيئات الملفات الشبكية (مثل مجلد متصل بجلسة سحابية) ترفض unlink حتى
      // على ملف أُنشئ للتو بنفس العملية — المحتوى أُلحق أعلاه فعلاً، فهذا الملف
      // الزائد لا يؤثر على الموقع المنشور (ليس جزءاً من أي صفحة)؛ نتجاهل فقط فشل حذفه
      console.warn(
        `تنبيه: تعذّر حذف ${themeCss} (${err.code || err.message}) — المحتوى أُلحق بـstyle.css، لا أثر على الموقع`
      );
    }
  }

  let cssCount = 0;
  let jsCount = 0;
  let htmlCount = 0;
  let imageCount = 0;
  let imageBytesBefore = 0;
  let imageBytesAfter = 0;

  for (const file of walk(SITE_DIR)) {
    const ext = path.extname(file).toLowerCase();

    if (COMPRESSED_IMAGE_DIRS.some((d) => file.startsWith(d)) && IMAGE_EXTENSIONS.has(ext)) {
      const before = fs.readFileSync(file);
      let pipeline = sharp(before)
        .rotate()
        .resize({ width: IMAGE_MAX_WIDTH, withoutEnlargement: true });

      if (ext === ".jpg" || ext === ".jpeg") {
        pipeline = pipeline.jpeg({ quality: 80, mozjpeg: true });
      } else if (ext === ".png") {
        pipeline = pipeline.png({ quality: 80, compressionLevel: 9 });
      } else if (ext === ".webp") {
        pipeline = pipeline.webp({ quality: 80 });
      }

      // صور صاحب الموقع: نُبقي الحقوق والرخصة داخل الملف (sharp يحذف الـEXIF افتراضياً)
      if (before.includes(PHOTO_COPYRIGHT)) {
        pipeline = pipeline.withExif({ IFD0: { Artist: "Mohamed", Copyright: PHOTO_COPYRIGHT } });
      }
      const after = await pipeline.toBuffer();
      fs.writeFileSync(file, after);
      imageCount++;
      imageBytesBefore += before.length;
      imageBytesAfter += after.length;
      continue;
    }

    if (ext === ".css") {
      const src = fs.readFileSync(file, "utf8");
      const result = new CleanCSS({}).minify(src);
      if (result.errors.length) {
        console.error(`تعذّر تصغير ${file}:`, result.errors);
        continue;
      }
      fs.writeFileSync(file, result.styles);
      cssCount++;
      continue;
    }

    if (ext === ".js") {
      const src = fs.readFileSync(file, "utf8");
      const result = await minifyJs(src, { format: { comments: false } });
      if (result.code) {
        fs.writeFileSync(file, result.code);
        jsCount++;
      }
      continue;
    }

    if (ext === ".html") {
      const src = await addImgDims(fs.readFileSync(file, "utf8"));
      const result = await minifyHtml(src, {
        collapseWhitespace: true,
        removeComments: true,
        minifyCSS: true,
        minifyJS: true,
      });
      fs.writeFileSync(file, result);
      htmlCount++;
    }
  }

  const savedMb = ((imageBytesBefore - imageBytesAfter) / 1024 / 1024).toFixed(1);
  console.log(`تصغير ما بعد البناء: ${cssCount} ملف CSS، ${jsCount} ملف JS، ${htmlCount} ملف HTML`);
  if (imageCount > 0) {
    console.log(`ضغط الصور: ${imageCount} صورة، توفير ~${savedMb} ميجابايت`);
  }
}

run();
