import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  detectDocumentKind,
  extractTextFromUploadedDocument,
  sanitizeDocumentFilename,
  sanitizeIncomingAttachments,
} from './documentExtractor.ts';

function buildMinimalDocxBuffer(xmlContent: string): Buffer {
  const makeCrc32 = (buf: Buffer): number => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j += 1) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  const files: Array<{ name: string; data: Buffer }> = [
    {
      name: '[Content_Types].xml',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        'utf8',
      ),
    },
    {
      name: '_rels/.rels',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        'utf8',
      ),
    },
    {
      name: 'word/document.xml',
      data: Buffer.from(xmlContent, 'utf8'),
    },
  ];

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const compressed = deflateRawSync(file.data);
    const crc = makeCrc32(file.data);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(file.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(file.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    localParts.push(localHeader, compressed);
    centralParts.push(centralHeader);
    offset += localHeader.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function buildMinimalPdfBuffer(asciiText: string): Buffer {
  const escaped = asciiText.replace(/[()\\]/g, '\\$&');
  const streamContent = `BT\n/F1 14 Tf\n72 720 Td\n(${escaped}) Tj\nET\n`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'latin1')} >>\nstream\n${streamContent}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

test('sanitizeDocumentFilename prevents path traversal and unsafe characters', () => {
  assert.equal(sanitizeDocumentFilename('../../secret/report 2026.pdf'), 'report 2026.pdf');
  assert.equal(sanitizeDocumentFilename('C:\\fakepath\\بيان_رسمي?.docx'), 'بيان_رسمي_.docx');
  assert.equal(sanitizeDocumentFilename('..'), 'document.txt');
});

test('detectDocumentKind checks magic headers and rejects masqueraded or legacy files', () => {
  assert.equal(
    detectDocumentKind('fake.pdf', 'application/pdf', Buffer.from('not a pdf')),
    null,
  );
  assert.equal(
    detectDocumentKind('legacy.doc', 'application/msword', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])),
    'legacy_doc',
  );
  assert.equal(
    detectDocumentKind('note.txt', 'text/plain', Buffer.from('بيان وزارة الطاقة 2026', 'utf8')),
    'text',
  );
});

test('extractTextFromUploadedDocument extracts UTF-8 text from TXT, DOCX, and PDF cleanly', async () => {
  const txtDoc = await extractTextFromUploadedDocument({
    buffer: Buffer.from('تقرير رسمي حول صادرات الغاز الجزائري لعام 2026 بقيمة 14 مليار دولار.', 'utf8'),
    filename: 'statement.txt',
    mimeType: 'text/plain',
  });
  assert.equal(txtDoc.kind, 'text');
  assert.match(txtDoc.text, /14 مليار دولار/);

  const docxBuf = buildMinimalDocxBuffer(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>بيان وزارة المالية الجزائرية 2026 بقيمة 8.5 مليار دولار</w:t></w:r></w:p></w:body></w:document>',
  );
  const docxDoc = await extractTextFromUploadedDocument({
    buffer: docxBuf,
    filename: 'briefing.docx',
  });
  assert.equal(docxDoc.kind, 'docx');
  assert.match(docxDoc.text, /وزارة المالية الجزائرية 2026/);

  const pdfBuf = buildMinimalPdfBuffer('Hodoth Report 2026 Export Volume 56 Billion Cubic Meters');
  const pdfDoc = await extractTextFromUploadedDocument({
    buffer: pdfBuf,
    filename: 'energy_report.pdf',
    mimeType: 'application/pdf',
  });
  assert.equal(pdfDoc.kind, 'pdf');
  assert.equal(pdfDoc.pageCount, 1);
  assert.match(pdfDoc.text, /Hodoth Report 2026/);
});

test('sanitizeIncomingAttachments enforces attachment count and character budgets', () => {
  const large = 'أ'.repeat(40_000);
  const sanitized = sanitizeIncomingAttachments([
    { id: '1', name: '../a.pdf', kind: 'pdf', text: large },
    { id: '2', name: 'b.docx', kind: 'docx', text: large },
    { id: '3', name: 'c.txt', kind: 'text', text: large },
    { id: '4', name: 'd.txt', kind: 'text', text: large },
    { id: '5', name: 'e.txt', kind: 'text', text: large },
  ]);
  assert.ok(sanitized.length <= 4);
  assert.equal(sanitized[0].name, 'a.pdf');
  const totalChars = sanitized.reduce((sum, item) => sum + item.charCount, 0);
  assert.ok(totalChars <= 55_000);
});
