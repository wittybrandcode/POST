import {
  AlignmentType,
  BorderStyle,
  ExternalHyperlink,
  HeadingLevel,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IParagraphOptions,
  type ParagraphChild,
} from 'docx';
import type { InlineNode, MarkdownBlock } from '../markdownParser';
import {
  COLOR_ACCENT,
  COLOR_BORDER,
  COLOR_INK,
  COLOR_INK_SECONDARY,
  COLOR_MUTED,
  COLOR_SHADE_HEADER,
  COLOR_SHADE_LIGHT,
  FONT_FAMILY_AR,
  FONT_FAMILY_LATIN,
  FONT_FAMILY_MONO,
  isArabicText,
} from './constants';

interface InlineRunStyle {
  bold?: boolean;
  italics?: boolean;
  sizeHalfPt?: number;
  color?: string;
}

export function inlineNodesToDocxChildren(
  nodes: InlineNode[],
  style: InlineRunStyle = {},
): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  const size = style.sizeHalfPt ?? 23; // 11.5pt default body
  const baseColor = style.color ?? COLOR_INK;

  for (const node of nodes) {
    switch (node.type) {
      case 'text':
        if (node.text.length > 0) {
          out.push(
            new TextRun({
              text: node.text,
              bold: style.bold,
              italics: style.italics,
              size,
              color: baseColor,
              rightToLeft: isArabicText(node.text),
              font: {
                ascii: FONT_FAMILY_LATIN,
                hAnsi: FONT_FAMILY_LATIN,
                cs: FONT_FAMILY_AR,
                eastAsia: FONT_FAMILY_AR,
              },
            }),
          );
        }
        break;
      case 'bold':
        out.push(
          ...inlineNodesToDocxChildren(node.children, {
            ...style,
            bold: true,
          }),
        );
        break;
      case 'italic':
        out.push(
          ...inlineNodesToDocxChildren(node.children, {
            ...style,
            italics: true,
          }),
        );
        break;
      case 'code':
        if (node.text.length > 0) {
          out.push(
            new TextRun({
              text: node.text,
              font: FONT_FAMILY_MONO,
              size: Math.max(18, size - 2),
              color: COLOR_INK,
              shading: {
                type: ShadingType.CLEAR,
                fill: COLOR_SHADE_LIGHT,
              },
            }),
          );
        }
        break;
      case 'link': {
        if (node.href.startsWith('editorial-doc://')) {
          if (node.text.length > 0) {
            out.push(
              new TextRun({
                text: node.text,
                bold: style.bold,
                italics: style.italics,
                size,
                color: baseColor,
                rightToLeft: isArabicText(node.text),
                font: {
                  ascii: FONT_FAMILY_LATIN,
                  hAnsi: FONT_FAMILY_LATIN,
                  cs: FONT_FAMILY_AR,
                },
              }),
            );
          }
          break;
        }
        out.push(
          new ExternalHyperlink({
            link: node.href,
            children: [
              new TextRun({
                text: node.text,
                bold: style.bold,
                italics: style.italics,
                size,
                color: COLOR_ACCENT,
                underline: {},
                rightToLeft: isArabicText(node.text),
                font: {
                  ascii: FONT_FAMILY_LATIN,
                  hAnsi: FONT_FAMILY_LATIN,
                  cs: FONT_FAMILY_AR,
                },
              }),
            ],
          }),
        );
        break;
      }
    }
  }
  return out;
}

export function makeRtlParagraph(options: IParagraphOptions): Paragraph {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    ...options,
  });
}

export function blockToDocxElements(
  block: MarkdownBlock,
): (Paragraph | Table)[] {
  switch (block.type) {
    case 'heading': {
      if (block.level === 1) {
        return [
          makeRtlParagraph({
            heading: HeadingLevel.HEADING_1,
            keepNext: true,
            spacing: { before: 80, after: 220, line: 300 },
            border: {
              bottom: {
                color: COLOR_ACCENT,
                space: 6,
                style: BorderStyle.SINGLE,
                size: 14,
              },
            },
            children: inlineNodesToDocxChildren(block.children, {
              bold: true,
              sizeHalfPt: 42,
              color: COLOR_INK,
            }),
          }),
        ];
      }
      if (block.level === 2) {
        return [
          makeRtlParagraph({
            heading: HeadingLevel.HEADING_2,
            keepNext: true,
            spacing: { before: 280, after: 120, line: 300 },
            children: inlineNodesToDocxChildren(block.children, {
              bold: true,
              sizeHalfPt: 30,
              color: COLOR_INK,
            }),
          }),
        ];
      }
      return [
        makeRtlParagraph({
          heading:
            block.level === 3 ? HeadingLevel.HEADING_3 : HeadingLevel.HEADING_4,
          keepNext: true,
          spacing: { before: 220, after: 100, line: 280 },
          children: inlineNodesToDocxChildren(block.children, {
            bold: true,
            sizeHalfPt: block.level === 3 ? 26 : 24,
            color: COLOR_INK_SECONDARY,
          }),
        }),
      ];
    }
    case 'paragraph':
      return [
        makeRtlParagraph({
          spacing: { after: 160, line: 340 },
          children: inlineNodesToDocxChildren(block.children, {
            sizeHalfPt: 23,
            color: COLOR_INK,
          }),
        }),
      ];
    case 'blockquote':
      return block.children.map((qLine, idx) =>
        makeRtlParagraph({
          indent: { right: 320, left: 160 },
          spacing: {
            before: idx === 0 ? 120 : 40,
            after: idx === block.children.length - 1 ? 180 : 60,
            line: 320,
          },
          shading: {
            type: ShadingType.CLEAR,
            fill: COLOR_SHADE_LIGHT,
          },
          border: {
            right: {
              color: COLOR_ACCENT,
              space: 8,
              style: BorderStyle.SINGLE,
              size: 20,
            },
          },
          children: inlineNodesToDocxChildren(qLine, {
            sizeHalfPt: 22,
            color: COLOR_INK,
          }),
        }),
      );
    case 'ul':
      return block.items.map((item, idx) =>
        makeRtlParagraph({
          numbering: { reference: 'editorial-bullet-list', level: 0 },
          spacing: {
            after: idx === block.items.length - 1 ? 160 : 80,
            line: 320,
          },
          children: inlineNodesToDocxChildren(item, {
            sizeHalfPt: 23,
            color: COLOR_INK,
          }),
        }),
      );
    case 'ol':
      return block.items.map((item, idx) =>
        makeRtlParagraph({
          numbering: { reference: 'editorial-ordered-list', level: 0 },
          spacing: {
            after: idx === block.items.length - 1 ? 160 : 80,
            line: 320,
          },
          children: inlineNodesToDocxChildren(item, {
            sizeHalfPt: 23,
            color: COLOR_INK,
          }),
        }),
      );
    case 'table': {
      const colCount = Math.max(
        1,
        block.headers.length,
        ...block.rows.map((r) => r.length),
      );
      const cellBorders = {
        top: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
        left: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
        right: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
      };
      const cellMargins = { top: 90, bottom: 90, left: 120, right: 120 };

      const headerRow = new TableRow({
        tableHeader: true,
        children: Array.from({ length: colCount }, (_, colIdx) => {
          const cellNodes = block.headers[colIdx] ?? [];
          return new TableCell({
            shading: { type: ShadingType.CLEAR, fill: COLOR_SHADE_HEADER },
            borders: cellBorders,
            margins: cellMargins,
            children: [
              makeRtlParagraph({
                spacing: { after: 0, line: 280 },
                children: inlineNodesToDocxChildren(cellNodes, {
                  bold: true,
                  sizeHalfPt: 21,
                  color: COLOR_INK,
                }),
              }),
            ],
          });
        }),
      });

      const bodyRows = block.rows.map(
        (row) =>
          new TableRow({
            children: Array.from({ length: colCount }, (_, colIdx) => {
              const cellNodes = row[colIdx] ?? [];
              return new TableCell({
                borders: cellBorders,
                margins: cellMargins,
                children: [
                  makeRtlParagraph({
                    spacing: { after: 0, line: 280 },
                    children: inlineNodesToDocxChildren(cellNodes, {
                      sizeHalfPt: 20,
                      color: COLOR_INK,
                    }),
                  }),
                ],
              });
            }),
          }),
      );

      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: true,
          rows: [headerRow, ...bodyRows],
        }),
        makeRtlParagraph({
          spacing: { after: 140 },
          children: [],
        }),
      ];
    }
    case 'code':
      return [
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 80, after: 140, line: 260 },
          shading: { type: ShadingType.CLEAR, fill: COLOR_SHADE_LIGHT },
          border: {
            top: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
            left: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
            right: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
          },
          children: [
            new TextRun({
              text: block.code,
              font: FONT_FAMILY_MONO,
              size: 19,
              color: COLOR_INK,
            }),
          ],
        }),
      ];
    case 'image':
      if (!block.caption && !block.alt) return [];
      return [
        makeRtlParagraph({
          spacing: { before: 80, after: 140, line: 280 },
          shading: { type: ShadingType.CLEAR, fill: COLOR_SHADE_LIGHT },
          children: [
            new TextRun({
              text: `[صورة تحريرية: ${block.caption || block.alt}]`,
              size: 19,
              color: COLOR_MUTED,
              rightToLeft: true,
              font: { cs: FONT_FAMILY_AR, ascii: FONT_FAMILY_LATIN },
            }),
          ],
        }),
      ];
    case 'hr':
      return [
        makeRtlParagraph({
          spacing: { before: 120, after: 160 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: COLOR_BORDER },
          },
          children: [],
        }),
      ];
    default:
      return [];
  }
}
