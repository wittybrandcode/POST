import type { InlineLintSpan } from '../../utils/inlineLinter';

export interface PartialRewriteSegmentTarget {
  index: number;
  raw: string;
  start: number;
  end: number;
}

export interface ActiveLintPopoverItem {
  blockIndex: number;
  id: string;
  ref: string;
  severity: 'error' | 'warn' | 'advisory';
  label: string;
  message: string;
  replacement?: string;
  guidance?: string;
}

export interface InlineLintRenderContext {
  blockIndex: number;
  spans: InlineLintSpan[];
  onSelectLint: (item: ActiveLintPopoverItem) => void;
}
