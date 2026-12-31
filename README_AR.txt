قارئ العداد - حزمة مشروع Android (Capacitor 6)

محتويات الحزمة:
- www/index.html: أحدث نسخة v41.
- www/vendor/: يتم تجهيز مكتبات JSZip وPDF.js وXLSX محليًا أثناء البناء؛ لا تعتمد وظائف الاستيراد/التصدير على CDN بعد البناء.
- assets/icon.png وassets/splash.png: أيقونة وشاشة بداية الهوية المعتمدة.
- capacitor.config.json: اسم التطبيق ومعرّف الحزمة.
- .github/workflows/build-apk.yml: بناء APK تلقائيًا عبر GitHub Actions.

معرّف التطبيق:
com.sharks20001cell.qarealadad

طريقة البناء:
1) ارفع محتويات هذه الحزمة إلى جذر مستودع GitHub:
   https://github.com/sharks20001-cell/qare-aladad
2) تأكد أن الفرع اسمه main.
3) افتح Actions ثم Build Qare Aladad APK ثم Run workflow.
4) بعد نجاح التشغيل افتح نتيجة التشغيل (workflow run) ونزّل Artifact باسم qare-aladad-apk.
5) فك ZIP الناتج لتحصل على app-debug.apk.

ملاحظات مهمة:
- هذا مشروع مصدر جاهز للبناء، وليس ملف APK مبنيًا بالفعل.
- البناء الفعلي يحتاج GitHub Actions لتنزيل Gradle/Android SDK ومكتبات npm.
- ملف HTML الأساسي هو v41. المكتبات الخارجية الثلاثة حُوّلت إلى مسارات محلية، ويقوم سكربت البناء بنسخها من node_modules.
- لم يتم اختبار APK على هاتف فعلي بعد.
- احتفظ بنسخة احتياطية من المستودع قبل استبدال ملفاته الحالية.

إصلاح فشل البناء:
- تمت إضافة خطوة تلقائية قبل assembleDebug لتوحيد Java وKotlin على JVM 17.
- هذا يعالج الخطأ: Inconsistent JVM-target compatibility detected.
