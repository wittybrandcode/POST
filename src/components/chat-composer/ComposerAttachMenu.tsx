import React from 'react';
import { createPortal } from 'react-dom';
import { FileUp, Link2 } from 'lucide-react';

interface ComposerAttachMenuProps {
  menuRef: React.RefObject<HTMLDivElement | null>;
  position: { top: number; left: number; direction: 'down' | 'up' };
  disabledLocalFile: boolean;
  linkInputOpen: boolean;
  onSelectLocalFile: () => void;
  onToggleLinkInput: () => void;
}

export function ComposerAttachMenu({
  menuRef,
  position,
  disabledLocalFile,
  linkInputOpen,
  onSelectLocalFile,
  onToggleLinkInput,
}: ComposerAttachMenuProps) {
  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="خيارات الإرفاق"
      data-testid="attach-menu"
      data-direction={position.direction}
      style={{
        position: 'fixed',
        top: `${position.top}px`,
        left: `${position.left}px`,
      }}
      className={`z-50 flex flex-col gap-0 bg-[#EBEBEA] dark:bg-[#27272C] ring-1 ring-black/10 dark:ring-white/10 shadow-[0_12px_28px_-8px_rgba(24,24,27,0.22)] dark:shadow-[0_14px_32px_-8px_rgba(0,0,0,0.6)] ${
        position.direction === 'down'
          ? 'post-menu-pop-down'
          : 'post-menu-pop-up'
      }`}
    >
      <button
        type="button"
        role="menuitem"
        data-testid="attach-local-file-btn"
        disabled={disabledLocalFile}
        onClick={onSelectLocalFile}
        aria-label="إرفاق ملف محلي"
        title="إرفاق ملف محلي (PDF / Word / TXT / MD / CSV)"
        style={{ animationDelay: '20ms' }}
        className="post-menu-item-in post-press inline-flex items-center justify-center w-9 h-9 rounded-none border-0 bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
      >
        <FileUp
          className="w-[18px] h-[18px] shrink-0"
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      <button
        type="button"
        role="menuitem"
        data-testid="attach-link-btn"
        onClick={onToggleLinkInput}
        aria-label="إرفاق رابط ويب"
        title="إرفاق رابط ويب"
        style={{ animationDelay: '55ms' }}
        className={`post-menu-item-in post-press inline-flex items-center justify-center w-9 h-9 rounded-none border-0 shrink-0 ${
          linkInputOpen
            ? 'bg-[#F40009] text-white hover:bg-[#D60008] hover:text-white'
            : 'bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white'
        }`}
      >
        <Link2
          className="w-[18px] h-[18px] shrink-0"
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>
    </div>,
    document.body,
  );
}
