# شرائح المعجم السيادي (`editorial-lexicon/`)

هذا المجلد هو **المصدر التحريري الوحيد** لملف `ALGERIA_EDITORIAL_LINE/02_Editorial_Layer/2.3A_Sovereign_Lexicon_Guardrails.json`، وموضوعٌ خارج `ALGERIA_EDITORIAL_LINE/` حتى لا تُحمَّل الشرائح كوثائق مكررة في لوحة القواعد أو سياق الذكاء الاصطناعي.

## هيكل الملفات
- `meta.json`: الإصدار وتاريخ المراجعة والترتيب المعتمد للمجالات (`domain_order`).
- `domains/*.json`: شريحة مستقلة لكل مجال تخصصي (15 مجالاً حالياً).
- `guards.json`: القواعد الحتمية (`LEX-001..050`).
- `advisories.json`: الفحوصات الاستشارية (`ADV-001..031`).
- `diplomatic.json`: القواعد الدبلوماسية الإضافية.
- `contrast_pairs.json`: أزواج المقارنة (المرفوض مقابل المعتمد).
- `trilingual.json`: مصفوفة التكافؤ ثلاثي اللغة (`TRI-001..080`).

## طريقة التعديل
1. عدّل الشريحة المطلوبة فقط (لا تعدّل `2.3A` أو `00_AI_Policy_Pack.json` يدوياً).
2. شغّل `npm run compile:policy` لإعادة توليد `2.3A_Sovereign_Lexicon_Guardrails.json` و`00_AI_Policy_Pack.json` و`7.3_Design_Tokens.csv`.
3. شغّل `npm run validate:constitution` للتحقق من تطابق الشرائح مع المخرجات المولّدة وخلو المعرّفات من التكرار.
