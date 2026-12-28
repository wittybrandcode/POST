import { Globe, Image as ImageIcon } from 'lucide-react';
import type { EnginePreferences } from '../../types/editorial';

interface DefaultsPanelProps {
  draft: EnginePreferences;
  onUpdateDraft: (updater: (prev: EnginePreferences) => EnginePreferences) => void;
}

export function DefaultsPanel({ draft, onUpdateDraft }: DefaultsPanelProps) {
  return (
    <section
      aria-labelledby="room-defaults-heading"
      className="pt-2.5 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-2"
    >
      <h3
        id="room-defaults-heading"
        className="text-[11px] font-extrabold text-[#18181B] dark:text-white"
      >
        إعدادات غرفة التحرير الافتراضية
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="bg-white dark:bg-[#202024] p-2.5 space-y-1.5">
          <div
            className="text-[10.5px] font-bold text-[#18181B] dark:text-white"
            title="يظهر الوضعان (نشر صافي / بتدقيق الوثائق) معاً على كل مقال منتَج للاختيار بينهما"
          >
            العرض الافتراضي بعد إنتاج المقال
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  defaultArticleFormat: 'clean',
                }))
              }
              className={`border-0 h-7 text-[10.5px] font-bold transition-colors ${
                draft.defaultArticleFormat === 'clean'
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#52525B] dark:text-[#D4D4D8] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              نشر صافي
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  defaultArticleFormat: 'audited',
                }))
              }
              className={`border-0 h-7 text-[10.5px] font-bold transition-colors ${
                draft.defaultArticleFormat === 'audited'
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#52525B] dark:text-[#D4D4D8] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              بتدقيق الوثائق
            </button>
          </div>
        </div>

        <button
          type="button"
          aria-pressed={draft.defaultWebSearch}
          onClick={() =>
            onUpdateDraft((prev) => ({
              ...prev,
              defaultWebSearch: !prev.defaultWebSearch,
            }))
          }
          className={`post-press text-right p-2.5 transition-colors flex items-center justify-between gap-2 ${
            draft.defaultWebSearch
              ? 'bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1F4A3A] text-[#065F46] dark:text-[#6EE7B7]'
              : 'border border-transparent bg-white dark:bg-[#202024] text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#EBEBEA] dark:hover:bg-[#27272C]'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Globe
              className={`w-3.5 h-3.5 shrink-0 ${
                draft.defaultWebSearch
                  ? 'text-[#047857] dark:text-[#34D399]'
                  : 'text-[#71717A] dark:text-[#A1A1AA]'
              }`}
            />
            <div>
              <div className="text-[10.5px] font-bold">بحث الويب الحي</div>
              <div className="text-[9.5px] opacity-85">
                {draft.defaultWebSearch ? 'مفعّل افتراضياً' : 'معطّل افتراضياً'}
              </div>
            </div>
          </div>
          <span
            className={`text-[10.5px] font-bold ${
              draft.defaultWebSearch ? 'text-[#047857] dark:text-[#34D399]' : ''
            }`}
          >
            {draft.defaultWebSearch ? 'نعم' : 'لا'}
          </span>
        </button>

        <button
          type="button"
          aria-pressed={draft.defaultIncludeImages}
          onClick={() =>
            onUpdateDraft((prev) => ({
              ...prev,
              defaultIncludeImages: !prev.defaultIncludeImages,
            }))
          }
          className={`post-press text-right p-2.5 transition-colors flex items-center justify-between gap-2 ${
            draft.defaultIncludeImages
              ? 'bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1F4A3A] text-[#065F46] dark:text-[#6EE7B7]'
              : 'border border-transparent bg-white dark:bg-[#202024] text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#EBEBEA] dark:hover:bg-[#27272C]'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <ImageIcon
              className={`w-3.5 h-3.5 shrink-0 ${
                draft.defaultIncludeImages
                  ? 'text-[#047857] dark:text-[#34D399]'
                  : 'text-[#71717A] dark:text-[#A1A1AA]'
              }`}
            />
            <div>
              <div className="text-[10.5px] font-bold">الصور الموثقة</div>
              <div className="text-[9.5px] opacity-85">
                {draft.defaultIncludeImages
                  ? 'مفعّلة افتراضياً'
                  : 'معطّلة افتراضياً'}
              </div>
            </div>
          </div>
          <span
            className={`text-[10.5px] font-bold ${
              draft.defaultIncludeImages ? 'text-[#047857] dark:text-[#34D399]' : ''
            }`}
          >
            {draft.defaultIncludeImages ? 'نعم' : 'لا'}
          </span>
        </button>
      </div>
    </section>
  );
}
