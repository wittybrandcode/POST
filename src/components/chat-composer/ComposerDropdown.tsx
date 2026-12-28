import React from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface ComposerDropdownOption {
  value: string;
  label: string;
  hint?: string;
}

export interface ComposerDropdownGroup {
  label: string;
  options: ComposerDropdownOption[];
}

interface ComposerDropdownProps {
  id: string;
  ariaLabel: string;
  title?: string;
  testId?: string;
  menuTestId?: string;
  value: string;
  displayLabel: string;
  icon: React.ReactNode;
  groups: ComposerDropdownGroup[];
  showGroupLabels?: boolean;
  showHints?: boolean;
  disabled?: boolean;
  accent?: boolean;
  triggerClassName?: string;
  minMenuWidth?: number;
  maxMenuHeight?: number;
  onSelect: (value: string) => void;
}

interface MenuCoords {
  top: number;
  left: number;
  width: number;
  direction: 'down' | 'up';
  maxHeight: number;
}

export function ComposerDropdown({
  id,
  ariaLabel,
  title,
  testId,
  menuTestId,
  value,
  displayLabel,
  icon,
  groups,
  showGroupLabels = false,
  showHints = false,
  disabled = false,
  accent = false,
  triggerClassName = '',
  minMenuWidth = 220,
  maxMenuHeight = 520,
  onSelect,
}: ComposerDropdownProps) {
  const [open, setOpen] = React.useState(false);
  const [coords, setCoords] = React.useState<MenuCoords | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const flatOptions = React.useMemo(
    () => groups.flatMap((g) => g.options),
    [groups],
  );

  const computeCoords = React.useCallback((): MenuCoords | null => {
    const btn = triggerRef.current;
    if (!btn) return null;
    const rect = btn.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;

    const width = Math.min(
      Math.max(rect.width, minMenuWidth),
      viewportW - margin * 2,
    );

    // Align menu's right edge with trigger's right edge (RTL natural alignment)
    let left = rect.right - width;
    if (left < margin) left = margin;
    if (left + width > viewportW - margin) {
      left = Math.max(margin, viewportW - width - margin);
    }

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const rowEstimate = showHints ? 52 : 36;
    const estimatedH = Math.min(
      maxMenuHeight,
      flatOptions.length * rowEstimate + (showGroupLabels ? groups.length * 26 : 0) + 8,
    );

    const openUp =
      spaceBelow < Math.min(estimatedH, showHints ? 360 : 180) &&
      spaceAbove > spaceBelow;
    const available = Math.max(160, openUp ? spaceAbove : spaceBelow);
    const maxHeight = Math.min(maxMenuHeight, available);

    return {
      top: openUp ? rect.top : rect.bottom,
      left,
      width,
      direction: openUp ? 'up' : 'down',
      maxHeight,
    };
  }, [flatOptions.length, groups.length, maxMenuHeight, minMenuWidth, showGroupLabels, showHints]);

  React.useEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    const update = () => {
      const next = computeCoords();
      if (next) setCoords(next);
    };
    update();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, computeCoords]);

  React.useEffect(() => {
    if (!open || !coords) return;
    const selectedIdx = flatOptions.findIndex((opt) => opt.value === value);
    const targetIdx = selectedIdx >= 0 ? selectedIdx : 0;
    window.requestAnimationFrame(() => {
      optionRefs.current[targetIdx]?.focus({ preventScroll: true });
    });
  }, [open, coords, flatOptions, value]);

  React.useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  const handleOptionKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = (idx + 1) % flatOptions.length;
      optionRefs.current[nextIdx]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIdx = (idx - 1 + flatOptions.length) % flatOptions.length;
      optionRefs.current[prevIdx]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      optionRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      optionRefs.current[flatOptions.length - 1]?.focus();
    }
  };

  let runningIndex = 0;

  return (
    <div className="relative inline-flex items-center shrink-0">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        data-testid={testId}
        aria-label={ariaLabel}
        title={title ?? ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-listbox` : undefined}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`post-press inline-flex items-center justify-between gap-2 h-9 px-2.5 text-[13px] rounded-none border-0 focus:outline-none disabled:opacity-55 disabled:cursor-not-allowed ${
          disabled
            ? 'bg-[#DFDFDC] dark:bg-[#202024] text-[#71717A] dark:text-[#52525B]'
            : accent || open
              ? 'bg-[#F40009] text-white font-bold hover:bg-[#D60008]'
              : 'bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#313138]'
        } ${triggerClassName}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <span className="shrink-0 inline-flex items-center">{icon}</span>
          <span className="truncate">{displayLabel}</span>
        </span>
        {!disabled && (
          <ChevronDown
            aria-hidden="true"
            className={`w-4 h-4 shrink-0 post-chevron ${
              open ? 'rotate-180' : ''
            } ${accent || open ? 'text-white' : 'text-[#18181B] dark:text-white'}`}
          />
        )}
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            id={`${id}-listbox`}
            dir="rtl"
            role="listbox"
            aria-label={ariaLabel}
            data-testid={menuTestId}
            data-direction={coords.direction}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
              ...(coords.direction === 'down'
                ? { top: `${coords.top}px` }
                : { bottom: `${window.innerHeight - coords.top}px` }),
            }}
            className={`z-50 overflow-y-auto bg-[#EBEBEA] dark:bg-[#27272C] border-0 ring-1 ring-black/10 dark:ring-white/10 rounded-none shadow-[0_12px_28px_-8px_rgba(24,24,27,0.22)] dark:shadow-[0_14px_32px_-8px_rgba(0,0,0,0.6)] ${
              coords.direction === 'down'
                ? 'post-menu-pop-down'
                : 'post-menu-pop-up'
            } ${
              accent
                ? coords.direction === 'up'
                  ? 'border-b border-b-white/30'
                  : 'border-t border-t-white/30'
                : ''
            }`}
          >
            {groups.map((group, groupIdx) => (
              <div
                key={group.label}
                className={
                  groupIdx > 0 && showGroupLabels
                    ? 'border-t border-[#DCDCD9] dark:border-[#34343D]'
                    : ''
                }
              >
                {showGroupLabels && (
                  <div className="px-3 py-1.5 text-[10px] font-extrabold tracking-wide text-[#52525B] dark:text-[#A1A1AA] bg-[#E2E2DF]/70 dark:bg-[#202024]/70 select-none">
                    {group.label}
                  </div>
                )}

                <div className="flex flex-col">
                  {group.options.map((opt) => {
                    const currentIdx = runningIndex++;
                    const isSelected = opt.value === value;
                    const delayMs = Math.min(currentIdx * 20, 180);

                    return (
                      <button
                        key={opt.value}
                        ref={(el) => {
                          optionRefs.current[currentIdx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-value={opt.value}
                        title={opt.hint}
                        style={{ animationDelay: `${delayMs}ms` }}
                        onClick={() => {
                          onSelect(opt.value);
                          setOpen(false);
                          triggerRef.current?.focus();
                        }}
                        onKeyDown={(e) => handleOptionKeyDown(e, currentIdx)}
                        className={`post-menu-item-in post-press w-full px-3 text-right flex items-center justify-between gap-2 rounded-none border-0 text-[12.5px] focus:outline-none ${
                          showHints ? 'py-2 min-h-[46px]' : 'min-h-9 py-1.5'
                        } ${
                          isSelected
                            ? 'bg-[#F40009] text-white font-bold hover:bg-[#D60008]'
                            : 'bg-transparent text-[#18181B] dark:text-white font-semibold hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white focus:bg-[#FFFFFF] dark:focus:bg-[#313138]'
                        }`}
                      >
                        <span className="flex flex-col min-w-0 flex-1 gap-0.5">
                          <span className="truncate">{opt.label}</span>
                          {showHints && opt.hint && (
                            <span
                              className={`text-[11px] font-normal truncate ${
                                isSelected
                                  ? 'text-white/90'
                                  : 'text-[#52525B] dark:text-[#A1A1AA]'
                              }`}
                            >
                              {opt.hint}
                            </span>
                          )}
                        </span>
                        {isSelected && (
                          <Check
                            className="w-3.5 h-3.5 shrink-0 post-btn-pop"
                            strokeWidth={2.5}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
