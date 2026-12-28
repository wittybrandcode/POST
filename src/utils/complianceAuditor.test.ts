import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';
import {
  buildExternalAuditSourceText,
  formatComplianceReportMarkdown,
  runExternalComplianceAudit,
} from './complianceAuditor';

const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

test('runExternalComplianceAudit flags outdated institutional terms, 58 wilayas, and Articles 31/91 misstatement with doc refs', () => {
  const sample =
    'قال المجلس الدستوري الحالي إن دستور الجزائر يجيز التدخل العسكري في الخارج، وتضم الجزائر 58 ولاية فقط.';
  const report = runExternalComplianceAudit(sample, { rules });

  assert.ok(report.violations.length >= 3);
  assert.ok(report.violations.some((v) => v.id === 'LEX-069'));
  assert.ok(report.violations.some((v) => v.id === 'LEX-071'));
  assert.ok(report.violations.some((v) => v.id === 'LEX-073'));
  assert.ok(report.warningCount >= 3);

  const lex73 = report.violations.find((v) => v.id === 'LEX-073');
  assert.ok(lex73);
  assert.ok(lex73.ruleRef.includes('5.6'));
  assert.ok(lex73.recommendation.includes('حفظ السلام'));
  assert.ok(lex73.resolvedDocId);

  const md = formatComplianceReportMarkdown(report);
  assert.ok(md.includes('LEX-073') || md.includes('5.6'));
  assert.ok(md.includes('نسبة التوافق'));
});

test('runExternalComplianceAudit aligns compliant Algerian constitutional text accurately', () => {
  const compliant =
    'أكدت وزارة الشؤون الخارجية في بيان رسمي بتاريخ 15 أكتوبر 2026 أن دستور 2020 يرفض التدخلات العسكرية الأجنبية ويُقيّد أي مشاركة في عمليات حفظ السلام بإطار الأمم المتحدة أو الاتحاد الإفريقي أو جامعة الدول العربية، وبقرار من رئيس الجمهورية بعد مصادقة البرلمان بأغلبية ثلثي أعضاء كل غرفة (المادتان 31 و91). كما أوضح الديوان الوطني للإحصائيات أن التغطية شملت 69 ولاية.';
  const report = runExternalComplianceAudit(compliant, { rules });

  assert.equal(report.errorCount, 0);
  assert.equal(report.violations.some((v) => v.id === 'LEX-073'), false);
  assert.equal(report.violations.some((v) => v.id === 'LEX-069'), false);
  assert.equal(report.violations.some((v) => v.id === 'LEX-071'), false);
  assert.ok(report.alignmentScore >= 70);
  assert.ok(report.criteria.length === 5);
});

test('buildExternalAuditSourceText combines pasted text and document attachments cleanly', () => {
  const built = buildExternalAuditSourceText('فقرة خارجية', [
    {
      id: 'att-1',
      name: 'draft.docx',
      kind: 'docx',
      text: 'محتوى المرفق',
      charCount: 12,
    },
  ]);
  assert.ok(built.combinedText.includes('فقرة خارجية'));
  assert.ok(built.combinedText.includes('محتوى المرفق'));
  assert.ok(built.sourceLabel.includes('مرفق'));
});

test('runExternalComplianceAudit catches V7.2 2026 legislative and timeline drifts (LEX-074..LEX-077)', () => {
  const sample =
    'تواصل الجزائر عضويتها غير الدائمة في مجلس الأمن، وتطبق قانون المناجم 14-05 الساري، بينما خط غارا جبيلات لا يزال قيد الإنجاز، وتداول مقال عبارة منافع الاستعمار الفرنسي.';
  const report = runExternalComplianceAudit(sample, { rules });

  for (const id of ['LEX-074', 'LEX-075', 'LEX-076', 'LEX-077']) {
    assert.ok(report.violations.some((v) => v.id === id), `Expected violation ${id}`);
  }
  assert.ok(report.errorCount >= 1);
  assert.equal(report.verdict, 'non_compliant');
});

