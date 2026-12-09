// بيانات أقسام الأماكن (انتقلت إلى توريلو) — لا تحمّلها أي صفحة؛ تقرؤها سكربتات الفحص وحدها
exports.data = {
  permalink: "js/places.js",
  eleventyExcludeFromCollections: true,
};

const { siteDataParts } = require("./data.js.11ty.js");

exports.render = function (data) {
  return `/* يُنشأ تلقائياً مع data.js */\nconst SITE_DATA = ${JSON.stringify(siteDataParts(data).places)};\n`;
};
