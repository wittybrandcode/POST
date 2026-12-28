import React from 'react';
import {
  buildAuthorizedHeaders,
  notifyAccessGateRequired,
} from '../../utils/accessGate';
import { resolveApiUrl } from '../../utils/apiBase';
import type { AttachedEditorialDocument } from '../../types/editorial';

export const MAX_COMPOSER_ATTACHMENTS = 5;

export function extractUrlFromAttachmentDoc(
  doc: AttachedEditorialDocument,
): string {
  const match = doc.text.match(/https?:\/\/\S+/i);
  return match ? match[0] : doc.name;
}

interface UseComposerAttachmentsArgs {
  attachments: AttachedEditorialDocument[];
  onAddAttachments: (docs: AttachedEditorialDocument[]) => void;
  onRemoveAttachment: (id: string) => void;
  onUpdateAttachment?: (id: string, nextDoc: AttachedEditorialDocument) => void;
}

export function useComposerAttachments({
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  onUpdateAttachment,
}: UseComposerAttachmentsArgs) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const attachBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const attachMenuRef = React.useRef<HTMLDivElement | null>(null);
  const linkInputRef = React.useRef<HTMLInputElement | null>(null);

  const [uploadingFiles, setUploadingFiles] = React.useState(false);
  const [attachmentError, setAttachmentError] = React.useState<string | null>(
    null,
  );
  const [isDraggingFile, setIsDraggingFile] = React.useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = React.useState(false);
  const [attachMenuPos, setAttachMenuPos] = React.useState<{
    top: number;
    left: number;
    direction: 'down' | 'up';
  } | null>(null);
  const [linkInputOpen, setLinkInputOpen] = React.useState(false);
  const [linkDraft, setLinkDraft] = React.useState('');
  const [editingLinkId, setEditingLinkId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!attachMenuOpen) return;
    const updatePosition = () => {
      const btn = attachBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuHeight = 72; // two flush w-9 (36px) squares
      const spaceBelow = window.innerHeight - rect.bottom;
      const direction = spaceBelow >= menuHeight + 16 ? 'down' : 'up';
      setAttachMenuPos({
        top: direction === 'down' ? rect.bottom : rect.top - menuHeight,
        left: rect.left,
        direction,
      });
    };
    updatePosition();
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        attachBtnRef.current?.contains(target) ||
        attachMenuRef.current?.contains(target)
      ) {
        return;
      }
      setAttachMenuOpen(false);
    };
    const handleKeyDownMenu = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAttachMenuOpen(false);
      }
    };
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDownMenu);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDownMenu);
    };
  }, [attachMenuOpen]);

  React.useEffect(() => {
    if (linkInputOpen) {
      window.requestAnimationFrame(() => linkInputRef.current?.focus());
    }
  }, [linkInputOpen]);

  const urlAttachments = React.useMemo(
    () => attachments.filter((doc) => doc.id.startsWith('url-')),
    [attachments],
  );

  const visibleChips = React.useMemo(
    () =>
      linkInputOpen
        ? attachments.filter((doc) => !doc.id.startsWith('url-'))
        : attachments,
    [attachments, linkInputOpen],
  );

  const handleFilesSelected = React.useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      const remainingSlots = Math.max(
        0,
        MAX_COMPOSER_ATTACHMENTS - attachments.length,
      );
      if (remainingSlots === 0) {
        setAttachmentError(
          `الحد الأقصى للمرفقات في الطلب الواحد هو ${MAX_COMPOSER_ATTACHMENTS} مرفقات.`,
        );
        return;
      }

      const batch = files.slice(0, remainingSlots);
      setAttachmentError(null);
      setUploadingFiles(true);

      const extracted: AttachedEditorialDocument[] = [];
      const errors: string[] = [];

      for (const file of batch) {
        if (file.size > 6 * 1024 * 1024) {
          errors.push(`${file.name}: الحجم يتجاوز 6 ميجابايت.`);
          continue;
        }
        try {
          const res = await fetch(resolveApiUrl('/api/editorial/extract-document'), {
            method: 'POST',
            headers: buildAuthorizedHeaders({
              'Content-Type': 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name),
              'X-File-Mime': file.type || 'application/octet-stream',
            }),
            body: file,
          });
          if (res.status === 401 || res.status === 403) {
            notifyAccessGateRequired();
          }
          const data = (await res.json()) as {
            document?: AttachedEditorialDocument;
            error?: string;
          };
          if (!res.ok || !data.document) {
            errors.push(`${file.name}: ${data.error ?? 'تعذر استخراج النص.'}`);
            continue;
          }
          extracted.push(data.document);
        } catch {
          errors.push(`${file.name}: تعذر الاتصال بالخادم لاستخراج النص.`);
        }
      }

      if (extracted.length > 0) {
        onAddAttachments(extracted);
      }
      if (errors.length > 0) {
        setAttachmentError(errors.join(' '));
      }
      setUploadingFiles(false);
    },
    [attachments.length, onAddAttachments],
  );

  const openLinkForEdit = React.useCallback((doc: AttachedEditorialDocument) => {
    setEditingLinkId(doc.id);
    setLinkDraft(extractUrlFromAttachmentDoc(doc));
    setAttachmentError(null);
    setLinkInputOpen(true);
    window.requestAnimationFrame(() => {
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
    });
  }, []);

  const handleAddLinkAttachment = React.useCallback(() => {
    const raw = linkDraft.trim();
    if (!raw) return;
    if (!editingLinkId && attachments.length >= MAX_COMPOSER_ATTACHMENTS) {
      setAttachmentError(
        `الحد الأقصى للمرفقات في الطلب الواحد هو ${MAX_COMPOSER_ATTACHMENTS} مرفقات.`,
      );
      return;
    }
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('protocol');
      }
      if (!parsed.hostname.includes('.')) {
        throw new Error('host');
      }
    } catch {
      setAttachmentError('يرجى إدخال رابط ويب صحيح يبدأ بـ https://');
      return;
    }
    const normalizedUrl = parsed.toString();
    if (
      attachments.some(
        (doc) => doc.id !== editingLinkId && doc.text.includes(normalizedUrl),
      )
    ) {
      setAttachmentError('تم إرفاق هذا الرابط مسبقاً.');
      return;
    }
    const displayHost = parsed.hostname.replace(/^www\./i, '');
    const shortPath =
      parsed.pathname && parsed.pathname !== '/'
        ? parsed.pathname.slice(0, 28)
        : '';
    const updatedDoc: AttachedEditorialDocument = {
      id:
        editingLinkId ??
        `url-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${displayHost}${shortPath}`,
      kind: 'text',
      text: `رابط مرجعي مرفق للتحليل:\n${normalizedUrl}`,
      charCount: normalizedUrl.length,
    };
    setAttachmentError(null);
    if (editingLinkId) {
      if (onUpdateAttachment) {
        onUpdateAttachment(editingLinkId, updatedDoc);
      } else {
        onRemoveAttachment(editingLinkId);
        onAddAttachments([updatedDoc]);
      }
      setEditingLinkId(null);
      setLinkDraft('');
      window.requestAnimationFrame(() => linkInputRef.current?.focus());
    } else {
      onAddAttachments([updatedDoc]);
      setLinkDraft('');
      window.requestAnimationFrame(() => linkInputRef.current?.focus());
    }
  }, [
    attachments,
    editingLinkId,
    linkDraft,
    onAddAttachments,
    onRemoveAttachment,
    onUpdateAttachment,
  ]);

  const startNewLink = React.useCallback(() => {
    setEditingLinkId(null);
    setLinkDraft('');
    window.requestAnimationFrame(() => linkInputRef.current?.focus());
  }, []);

  const deleteEditingLink = React.useCallback(
    (id: string) => {
      onRemoveAttachment(id);
      setEditingLinkId(null);
      setLinkDraft('');
      setAttachmentError(null);
      window.requestAnimationFrame(() => linkInputRef.current?.focus());
    },
    [onRemoveAttachment],
  );

  const escapeEditingLink = React.useCallback(() => {
    if (editingLinkId) {
      setEditingLinkId(null);
      setLinkDraft('');
    } else {
      setLinkInputOpen(false);
      setLinkDraft('');
    }
  }, [editingLinkId]);

  const closeLinkBar = React.useCallback(() => {
    setEditingLinkId(null);
    setLinkInputOpen(false);
    setLinkDraft('');
  }, []);

  return {
    fileInputRef,
    attachBtnRef,
    attachMenuRef,
    linkInputRef,
    uploadingFiles,
    attachmentError,
    setAttachmentError,
    isDraggingFile,
    setIsDraggingFile,
    attachMenuOpen,
    setAttachMenuOpen,
    attachMenuPos,
    linkInputOpen,
    setLinkInputOpen,
    linkDraft,
    setLinkDraft,
    editingLinkId,
    urlAttachments,
    visibleChips,
    handleFilesSelected,
    openLinkForEdit,
    handleAddLinkAttachment,
    startNewLink,
    deleteEditingLink,
    escapeEditingLink,
    closeLinkBar,
  };
}
