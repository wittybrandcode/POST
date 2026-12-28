import React from 'react';
import { Feather } from 'lucide-react';

interface PostLogoProps {
  size?: 'lg' | 'md' | 'inline';
  className?: string;
  testId?: string;
}

/**
 * Iconic POST brand mark: sharp crimson square with white feather quill icon
 * and white POST wordmark stacked beneath it.
 */
export function PostLogo({ size = 'lg', className = '', testId }: PostLogoProps) {
  if (size === 'inline') {
    return (
      <div
        dir="ltr"
        data-testid={testId}
        className={`h-5 px-2 bg-[#F40009] text-white inline-flex items-center gap-1 rounded-none shrink-0 ${className}`}
      >
        <Feather className="w-3 h-3 shrink-0" strokeWidth={2.2} aria-hidden="true" />
        <span className="text-[11px] font-extrabold tracking-[0.08em] leading-none whitespace-nowrap">
          POST
        </span>
      </div>
    );
  }

  const isLarge = size === 'lg';

  return (
    <div
      dir="ltr"
      data-testid={testId}
      className={`bg-[#F40009] text-white rounded-none flex flex-col items-center justify-center select-none shrink-0 ${
        isLarge
          ? 'w-24 h-24 sm:w-28 sm:h-28 gap-2'
          : 'w-20 h-20 gap-1.5'
      } ${className}`}
    >
      <Feather
        className={isLarge ? 'w-10 h-10 sm:w-11 sm:h-11' : 'w-8 h-8'}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span
        className={`font-extrabold leading-none text-white tracking-[0.12em] ${
          isLarge ? 'text-base sm:text-lg' : 'text-sm'
        }`}
      >
        POST
      </span>
    </div>
  );
}
