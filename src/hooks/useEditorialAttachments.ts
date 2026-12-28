import React from 'react';
import type {
  AttachedEditorialDocument,
  CalibrationEventType,
  EditorialMode,
} from '../types/editorial';
import { sanitizeDocumentWithSourceShield } from '../utils/sourceShield';

export const MAX_EDITORIAL_ATTACHMENTS = 5;

interface UseEditorialAttachmentsOptions {
  mode: EditorialMode;
  onLogCalibration?: (event: {
    type: CalibrationEventType;
    ruleRef?: string;
    detail: string;
    mode?: EditorialMode;
  }) => void;
}

export function useEditorialAttachments({
  mode,
  onLogCalibration,
}: UseEditorialAttachmentsOptions) {
  const [attachments, setAttachments] = React.useState<AttachedEditorialDocument[]>(
    [],
  );

  const handleAddAttachments = React.useCallback(
    (docs: AttachedEditorialDocument[]) => {
      setAttachments((prev) => {
        const seen = new Set(prev.map((d) => `${d.name}::${d.charCount}`));
        const merged = [...prev];
        for (const doc of docs) {
          const key = `${doc.name}::${doc.charCount}`;
          if (!seen.has(key) && merged.length < MAX_EDITORIAL_ATTACHMENTS) {
            seen.add(key);
            merged.push(doc);
          }
        }
        return merged;
      });
    },
    [],
  );

  const handleRemoveAttachment = React.useCallback((id: string) => {
    setAttachments((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const handleUpdateAttachment = React.useCallback(
    (id: string, nextDoc: AttachedEditorialDocument) => {
      setAttachments((prev) => prev.map((d) => (d.id === id ? nextDoc : d)));
    },
    [],
  );

  const handleRedactAttachment = React.useCallback(
    (id: string) => {
      setAttachments((prev) =>
        prev.map((doc) => {
          if (doc.id !== id) return doc;
          const shielded = sanitizeDocumentWithSourceShield(doc.text, {
            redactSensitiveIds: true,
          });
          return {
            ...doc,
            text: shielded.sanitizedText,
            charCount: shielded.sanitizedText.length,
            shieldSummary: shielded.summary,
          };
        }),
      );
      onLogCalibration?.({
        type: 'source_shield_redact',
        ruleRef: '5.5',
        detail: 'حجب المعرفات الشخصية في مرفق عبر درع المصادر 5.5',
        mode,
      });
    },
    [mode, onLogCalibration],
  );

  return {
    attachments,
    setAttachments,
    handleAddAttachments,
    handleRemoveAttachment,
    handleUpdateAttachment,
    handleRedactAttachment,
  };
}
