import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TextRun,
} from 'docx';
import { parseMarkdownToBlocks } from '../markdownParser';
import { splitArticleAndPublishPackage } from '../publishToolkit';
import {
  buildWordFileName,
  COLOR_ACCENT,
  COLOR_BORDER,
  COLOR_INK,
  COLOR_MUTED,
  FONT_FAMILY_AR,
  FONT_FAMILY_LATIN,
  formatArabicDate,
  isArabicText,
  type WordExportMetadata,
} from './constants';
import { blockToDocxElements, makeRtlParagraph } from './docxBlocks';

export function buildEditorialDocxDocument(
  markdown: string,
  meta?: WordExportMetadata,
): Document {
  const { articleMarkdown, publishPackage } =
    splitArticleAndPublishPackage(markdown);
  const blocks = parseMarkdownToBlocks(articleMarkdown);
  const exportedAt = meta?.exportedAt ?? new Date();

  const metaLine = [
    'POST · غرفة التحرير',
    meta?.modeLabel,
    meta?.angleLabel,
    meta?.viewLabel,
    formatArabicDate(exportedAt),
  ]
    .filter(Boolean)
    .join('  |  ');

  const docChildren: (Paragraph | Table)[] = [
    makeRtlParagraph({
      spacing: { after: 180, line: 260 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
      },
      children: [
        new TextRun({
          text: metaLine,
          size: 18,
          bold: true,
          color: COLOR_MUTED,
          rightToLeft: true,
          font: { cs: FONT_FAMILY_AR, ascii: FONT_FAMILY_LATIN },
        }),
      ],
    }),
  ];

  for (const block of blocks) {
    docChildren.push(...blockToDocxElements(block));
  }

  if (
    meta?.includePublishPackage !== false &&
    publishPackage.hasPackageBlock &&
    (publishPackage.seoTitle ||
      publishPackage.metaDescription ||
      publishPackage.alternativeHeadlines.length > 0 ||
      publishPackage.tags.length > 0)
  ) {
    docChildren.push(
      makeRtlParagraph({
        keepNext: true,
        spacing: { before: 240, after: 120, line: 280 },
        border: {
          top: { style: BorderStyle.SINGLE, size: 8, color: COLOR_BORDER },
        },
        children: [
          new TextRun({
            text: 'حزمة النشر الجاهزة',
            bold: true,
            size: 26,
            color: COLOR_INK,
            rightToLeft: true,
            font: { cs: FONT_FAMILY_AR, ascii: FONT_FAMILY_LATIN },
          }),
        ],
      }),
    );

    const addPkgLine = (label: string, value: string) => {
      docChildren.push(
        makeRtlParagraph({
          spacing: { after: 90, line: 300 },
          children: [
            new TextRun({
              text: `${label}: `,
              bold: true,
              size: 20,
              color: COLOR_ACCENT,
              rightToLeft: true,
              font: { cs: FONT_FAMILY_AR, ascii: FONT_FAMILY_LATIN },
            }),
            new TextRun({
              text: value,
              size: 20,
              color: COLOR_INK,
              rightToLeft: isArabicText(value),
              font: { cs: FONT_FAMILY_AR, ascii: FONT_FAMILY_LATIN },
            }),
          ],
        }),
      );
    };

    if (publishPackage.seoTitle) {
      addPkgLine('عنوان SEO', publishPackage.seoTitle);
    }
    if (publishPackage.metaDescription) {
      addPkgLine('وصف الميتا', publishPackage.metaDescription);
    }
    if (publishPackage.alternativeHeadlines.length > 0) {
      publishPackage.alternativeHeadlines.forEach((alt, idx) => {
        addPkgLine(
          `عنوان بديل ${idx + 1}`,
          `${alt.styleLabel ? `[${alt.styleLabel}] ` : ''}${alt.text}`,
        );
      });
    }
    if (publishPackage.tags.length > 0) {
      addPkgLine('الوسوم', publishPackage.tags.join(' '));
    }
  }

  const headerTitle =
    publishPackage.headline || meta?.sessionTitle || 'مادة تحريرية — POST';

  return new Document({
    title: headerTitle,
    creator: 'POST — غرفة التحرير الصحفي',
    description:
      publishPackage.metaDescription || 'وثيقة تحريرية صادرة عن منصة POST',
    numbering: {
      config: [
        {
          reference: 'editorial-bullet-list',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.RIGHT,
              style: {
                paragraph: {
                  indent: { right: 420, hanging: 220 },
                },
              },
            },
          ],
        },
        {
          reference: 'editorial-ordered-list',
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: '%1.',
              alignment: AlignmentType.RIGHT,
              style: {
                paragraph: {
                  indent: { right: 420, hanging: 240 },
                },
              },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1134,
              right: 1134,
              bottom: 1134,
              left: 1134,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              makeRtlParagraph({
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: `POST  ·  ${headerTitle}`,
                    size: 16,
                    color: COLOR_MUTED,
                    rightToLeft: true,
                    font: { cs: FONT_FAMILY_AR, ascii: FONT_FAMILY_LATIN },
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              makeRtlParagraph({
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: 'صفحة ',
                    size: 16,
                    color: COLOR_MUTED,
                    rightToLeft: true,
                    font: { cs: FONT_FAMILY_AR, ascii: FONT_FAMILY_LATIN },
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 16,
                    color: COLOR_MUTED,
                  }),
                  new TextRun({
                    text: ' من ',
                    size: 16,
                    color: COLOR_MUTED,
                    rightToLeft: true,
                    font: { cs: FONT_FAMILY_AR, ascii: FONT_FAMILY_LATIN },
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 16,
                    color: COLOR_MUTED,
                  }),
                ],
              }),
            ],
          }),
        },
        children: docChildren,
      },
    ],
  });
}

export async function generateEditorialDocxBlob(
  markdown: string,
  meta?: WordExportMetadata,
): Promise<Blob> {
  const doc = buildEditorialDocxDocument(markdown, meta);
  return Packer.toBlob(doc);
}

export async function generateEditorialDocxBuffer(
  markdown: string,
  meta?: WordExportMetadata,
): Promise<Buffer> {
  const doc = buildEditorialDocxDocument(markdown, meta);
  return Packer.toBuffer(doc);
}

export async function downloadArticleAsDocx(
  markdown: string,
  meta?: WordExportMetadata,
): Promise<string> {
  const blob = await generateEditorialDocxBlob(markdown, meta);
  const filename = buildWordFileName(markdown);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
