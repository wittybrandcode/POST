import React from 'react';
import { FlaskConical, Plus, Upload } from 'lucide-react';
import type { EditorialRuleFile } from '../../types/editorial';
import {
  extractMarkdownTitle,
  LAYER_METADATA,
  normalizeMarkdownFilename,
  validateRuleFileInput,
} from '../../utils/editorialRules';
import {
  runLiveConstitutionImpactTest,
  type LiveRuleImpactReport,
} from '../../utils/ruleImpactTester';

interface RuleAddPanelProps {
  rules: EditorialRuleFile[];
  onRulesCreated: (added: EditorialRuleFile[]) => void;
}

export function RuleAddPanel({ rules, onRulesCreated }: RuleAddPanelProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [showCreateForm, setShowCreateForm] = React.useState(false);
  const [newFilename, setNewFilename] = React.useState('');
  const [newContent, setNewContent] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [newRuleImpactReport, setNewRuleImpactReport] =
    React.useState<LiveRuleImpactReport | null>(null);

  const handleFilesAdded = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added: EditorialRuleFile[] = [];
    for (const file of Array.from(fileList)) {
      const text = await file.text();
      if (!text.trim()) continue;
      const filename = normalizeMarkdownFilename(file.name);
      added.push({
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        filename,
        relativePath: filename,
        layerId: 'custom',
        layerLabel: LAYER_METADATA.custom.label,
        priority: 0,
        title: extractMarkdownTitle(text, filename),
        content: text,
        enabled: true,
        isDefault: false,
        updatedAt: Date.now(),
      });
    }

    if (added.length > 0) {
      onRulesCreated(added);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateRuleFileInput(newFilename, newContent);
    if (!validation.valid) {
      setFormError(validation.error ?? 'يرجى التحقق من الحقول المطلوبة.');
      return;
    }
    const normalized = normalizeMarkdownFilename(newFilename);
    const created: EditorialRuleFile = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename: normalized,
      relativePath: normalized,
      layerId: 'custom',
      layerLabel: LAYER_METADATA.custom.label,
      priority: 0,
      title: extractMarkdownTitle(newContent, normalized),
      content: newContent.trim(),
      enabled: true,
      isDefault: false,
      updatedAt: Date.now(),
    };
    onRulesCreated([created]);
    setNewFilename('');
    setNewContent('');
    setFormError(null);
    setShowCreateForm(false);
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFilesAdded(e.dataTransfer.files);
        }}
        className={`p-3.5 transition-colors text-center ${
          isDragging
            ? 'bg-[#ECFDF5] dark:bg-[#12261F] border border-dashed border-[#047857] dark:border-[#34D399]'
            : 'bg-white dark:bg-[#202024]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".md,.markdown,.txt,.json"
          multiple
          onChange={(e) => void handleFilesAdded(e.target.files)}
          className="hidden"
          id="md-rule-upload-input"
        />
        <Upload className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA] mx-auto mb-1.5" />
        <p className="text-xs font-bold text-[#18181B] dark:text-white mb-0.5">
          رفع ملفات إضافية بصيغة Markdown أو JSON
        </p>
        <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] mb-2.5">
          تُضاف كملفات مخصّصة ذات أولوية عليا دون المساس بالملفات الأصلية في المجلد
        </p>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="post-press border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold text-white dark:text-[#18181B] bg-[#18181B] dark:bg-white hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            <span>اختيار ملفات من الجهاز</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="post-press border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-semibold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3 h-3" />
            <span>لصق نص يدوي</span>
          </button>
        </div>
      </div>

      <div className="post-accordion" data-open={showCreateForm ? 'true' : 'false'}>
        <div className="post-accordion-inner">
        <form
          onSubmit={handleCreateSubmit}
          className="p-3.5 bg-white dark:bg-[#202024] space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#18181B] dark:text-white">
              إضافة قاعدة تحريرية جديدة
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setFormError(null);
              }}
              className="post-press border-0 h-6 px-2.5 text-[11px] font-semibold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]"
            >
              إلغاء
            </button>
          </div>

          <div>
            <label
              htmlFor="new-rule-filename"
              className="block text-[11px] font-semibold text-[#52525B] dark:text-[#D4D4D8] mb-1"
            >
              اسم الملف (مثال: special-coverage-brief.md)
            </label>
            <input
              id="new-rule-filename"
              type="text"
              dir="ltr"
              value={newFilename}
              onChange={(e) => setNewFilename(e.target.value)}
              placeholder="special-coverage-brief.md"
              className="w-full h-8 px-2.5 text-xs font-mono text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none text-left"
            />
          </div>

          <div>
            <label
              htmlFor="new-rule-content"
              className="block text-[11px] font-semibold text-[#52525B] dark:text-[#D4D4D8] mb-1"
            >
              محتوى القاعدة (Markdown)
            </label>
            <textarea
              id="new-rule-content"
              rows={5}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="# توجيه تحريري خاص&#10;- ركّز على..."
              className="w-full px-2.5 py-2 text-xs leading-relaxed text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none"
            />
          </div>

          {formError && (
            <p className="text-[11px] font-bold text-[#991B1B] dark:text-[#FCA5A5]" role="alert">
              {formError}
            </p>
          )}

          {newRuleImpactReport && (
            <div
              data-testid="new-rule-impact-report"
              className="post-bar-slide p-2.5 bg-[#F6F6F5] dark:bg-[#18181B] text-[11px] space-y-1"
            >
              <div className="flex items-center justify-between gap-2 font-bold">
                <span>
                  اختبار الأثر قبل الحفظ: {newRuleImpactReport.passedCount} /{' '}
                  {newRuleImpactReport.totalCount} حالة ذهبية
                </span>
                <span
                  className={
                    newRuleImpactReport.validSyntax &&
                    newRuleImpactReport.regexErrors.length === 0 &&
                    newRuleImpactReport.conflictWarnings.length === 0 &&
                    newRuleImpactReport.passedCount ===
                      newRuleImpactReport.totalCount
                      ? 'text-[#047857] dark:text-[#34D399]'
                      : 'text-[#991B1B] dark:text-[#FCA5A5]'
                  }
                >
                  {newRuleImpactReport.validSyntax
                    ? 'صياغة سليمة'
                    : 'خطأ صياغة'}
                </span>
              </div>
              {newRuleImpactReport.syntaxError && (
                <div className="text-[#991B1B] dark:text-[#FCA5A5] font-bold">
                  {newRuleImpactReport.syntaxError}
                </div>
              )}
              {newRuleImpactReport.conflictWarnings.map((w, idx) => (
                <div key={idx} className="text-[#B45309] dark:text-[#FBBF24] font-bold">
                  {w}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                const normalizedName = normalizeMarkdownFilename(
                  newFilename || 'custom-preview.md',
                );
                setNewRuleImpactReport(
                  runLiveConstitutionImpactTest(
                    {
                      id: 'preview-custom',
                      filename: normalizedName,
                      relativePath: normalizedName,
                      layerId: 'custom',
                      layerLabel: LAYER_METADATA.custom.label,
                      priority: 0,
                      title: extractMarkdownTitle(newContent, normalizedName),
                      content: newContent,
                      enabled: true,
                      isDefault: false,
                      updatedAt: Date.now(),
                    },
                    rules,
                  ),
                );
              }}
              className="post-press border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] transition-colors"
            >
              <FlaskConical className="w-3 h-3" />
              <span>اختبار الأثر قبل الحفظ</span>
            </button>
            <button
              type="submit"
              className="post-press border-0 h-7 px-3.5 text-[11px] font-bold text-white bg-[#F40009] hover:bg-[#D60008] transition-colors"
            >
              حفظ وتفعيل الملف
            </button>
          </div>
        </form>
        </div>
      </div>
    </div>
  );
}
