import type { ReaderTocItem } from '../../utils/constitutionReader';

interface ReaderTocRailProps {
  items: ReaderTocItem[];
  activeId: string | null;
  onJumpTo: (id: string) => void;
}

export function ReaderTocRail({
  items,
  activeId,
  onJumpTo,
}: ReaderTocRailProps) {
  if (items.length === 0) return null;

  return (
    <aside
      aria-label="محتويات الوثيقة"
      className="hidden xl:block w-[220px] shrink-0"
    >
      <div className="sticky top-6 max-h-[calc(100vh-110px)] overflow-y-auto pl-2 pr-4 border-r border-[#EAEAE6] dark:border-[#26262C]">
        <div className="text-[11px] font-bold text-[#71717A] dark:text-[#9CA3AF] mb-2.5">
          في هذه الوثيقة
        </div>
        <ul className="space-y-1.5">
          {items.map((item) => {
            const isActive = item.id === activeId;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onJumpTo(item.id)}
                  className={`w-full text-right bg-transparent border-0 p-0 text-[12px] leading-snug transition-colors cursor-pointer ${
                    item.level === 3 ? 'pr-3 text-[11.5px]' : ''
                  } ${
                    isActive
                      ? 'text-[#F40009] dark:text-[#FF6B6F] font-bold'
                      : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
                  }`}
                >
                  {item.text}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
