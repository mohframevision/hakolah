/*
  منطق ملف بيانات مجلد قسم واحد — يستدعيه كل src/<slug>/<slug>.11tydata.js
  المولَّد تلقائياً من ensureSectionFolders() بـ .eleventy.js.

  hasDetailPages (قسم كامل، من sections/*.md) أو hasDetailPage (عنصر واحد
  بقسم مختلط، من لوحة التحكم) — أي منهما يعطي العنصر صفحة مقال مستقلة، فالفحص
  eleventyComputed لازم (لا قيمة ثابتة) عشان القرار يكون لكل عنصر لا للقسم كامل.
*/
const path = require("path");
const sharp = require("sharp");

// width/height الحقيقيين لصورة الغلاف — يُدرَجان كخاصيتي <img> ثابتتين
// بـ detail-item.njk فيعرف المتصفح نسبة العرض للارتفاع قبل تحميل الصورة
// نفسها (نفس النسبة المحسوبة أصلاً وقت التصميم بـ.detail-hero-photo:
// width:100%+max-height:420px+object-fit:cover) فلا قفزة تخطيط (CLS) عند
// التحميل — صفر تغيير بالحجم/الموضع النهائي المعروض، إفصاح مسبق فقط.
// فشل القراءة (ملف مفقود/صيغة غير مدعومة) يُتجاهَل بصمت: الحقلان يرجعان
// undefined فيختفي الخاصيتان من <img> تماماً كالسلوك القديم قبل هذا التغيير.
const imageDimsCache = new Map();
async function imageDims(imagePath) {
  if (!imagePath) return null;
  if (imageDimsCache.has(imagePath)) return imageDimsCache.get(imagePath);
  const promise = (async () => {
    try {
      const file = path.join(__dirname, "src", imagePath.replace(/^\/+/, ""));
      const meta = await sharp(file).metadata();
      if (!meta.width || !meta.height) return null;
      return { width: meta.width, height: meta.height };
    } catch {
      return null;
    }
  })();
  imageDimsCache.set(imagePath, promise);
  return promise;
}

function sectionDirData(slug, sectionHasDetailPages, sectionTitle) {
  const hasDetail = (data) => sectionHasDetailPages || Boolean(data.hasDetailPage);
  return {
    tags: slug,
    eleventyExcludeFromCollections: false,
    eleventyComputed: {
      permalink: (data) => (hasDetail(data) ? `${slug}/${data.page.fileSlug}.html` : false),
      layout: (data) => (hasDetail(data) ? "detail-item.njk" : undefined),
      navActive: (data) => (hasDetail(data) ? slug : undefined),
      sectionSlug: (data) => (hasDetail(data) ? slug : undefined),
      sectionTitle: (data) => (hasDetail(data) ? sectionTitle : undefined),
      imageWidth: async (data) => {
        const dims = await imageDims(data.image);
        return dims ? dims.width : undefined;
      },
      imageHeight: async (data) => {
        const dims = await imageDims(data.image);
        return dims ? dims.height : undefined;
      },
    },
  };
}

module.exports = { sectionDirData };
