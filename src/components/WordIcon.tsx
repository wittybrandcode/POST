import React from 'react';

interface WordIconProps {
  className?: string;
}

/**
 * Crisp geometric Microsoft Word document emblem (W badge on a corner-folded sheet)
 * styled to align visually with compact Lucide UI icons.
 */
export function WordDocIcon({ className = 'w-3 h-3' }: WordIconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M3 1.5h6.5L13 5v9.5H3V1.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="miter"
      />
      <path
        d="M9.5 1.5V5H13"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="miter"
      />
      <path
        d="M4.8 7.5 6 12l1.4-3.2L8.8 12 10 7.5"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

/**
 * Crisp geometric Word download emblem (sheet with W + downward export arrow).
 */
export function WordDownloadIcon({ className = 'w-3 h-3' }: WordIconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M2.5 1.5h6.5l3 3v4.5M8.5 14.5h-6v-13"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="miter"
      />
      <path
        d="M4.4 6.5 5.4 10l1.1-2.5L7.6 10l1-3.5"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M12 9.5v4.5m0 0-2-2m2 2 2-2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}
