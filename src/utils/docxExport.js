/**
 * Zero-dependency genuine .docx (Office Open XML) generator.
 * Produces a valid ZIP/OOXML document compatible with Microsoft Word, Google Docs, and LibreOffice.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipStore(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression: store
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra len
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    result.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    result.set(part, pos);
    pos += part.length;
  }
  result.set(eocd, pos);
  return result;
}

function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function makeParagraph(text, { bold = false, size = 22, color = '111827', spaceAfter = 120 } = {}) {
  const safe = escapeXml(text);
  const bTag = bold ? '<w:b/>' : '';
  return `<w:p><w:pPr><w:spacing w:after="${spaceAfter}"/></w:pPr><w:r><w:rPr>${bTag}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${safe}</w:t></w:r></w:p>`;
}

export function createNoteDocxBytes(item, { isAz = true, isRu = false } = {}) {
  const amt = Number(item?.amount) || 0;
  const statusText = item?.is_paid
    ? (isAz ? 'Ödənilib / Tamamlanıb' : isRu ? 'Оплачено / Выполнено' : 'Completed / Paid')
    : (isAz ? 'Gözləyir' : isRu ? 'Ожидает' : 'Pending');

  const typeLabel = amt > 0
    ? `${amt.toFixed(2)} AZN`
    : (isAz ? 'Sadə qeyd' : isRu ? 'Заметка' : 'Note');

  const paragraphs = [];
  paragraphs.push(makeParagraph(item?.title || (isAz ? 'Qeyd' : 'Заметка'), { bold: true, size: 32, spaceAfter: 160 }));

  const dateLabel = isAz ? 'Tarix' : isRu ? 'Дата' : 'Date';
  const catLabel = isAz ? 'Kateqoriya' : isRu ? 'Категория' : 'Category';
  const statusLabel = isAz ? 'Status' : isRu ? 'Статус' : 'Status';
  const amtLabel = amt > 0
    ? (isAz ? 'Məbləğ' : isRu ? 'Сумма' : 'Amount')
    : (isAz ? 'Növ' : isRu ? 'Тип' : 'Type');

  paragraphs.push(makeParagraph(`${dateLabel}: ${item?.expense_date || '—'}`, { size: 22, color: '4B5563', spaceAfter: 80 }));
  if (item?.category) {
    paragraphs.push(makeParagraph(`${catLabel}: ${item.category}`, { size: 22, color: '4B5563', spaceAfter: 80 }));
  }
  paragraphs.push(makeParagraph(`${amtLabel}: ${typeLabel}`, { bold: true, size: 22, color: '111827', spaceAfter: 80 }));
  paragraphs.push(makeParagraph(`${statusLabel}: ${statusText}`, { size: 22, color: '4B5563', spaceAfter: 200 }));

  const noteLines = String(item?.note || '').split(/\r?\n/);
  if (noteLines.some((l) => l.trim().length > 0)) {
    const bodyHeader = isAz ? 'Qeyd mətni:' : isRu ? 'Текст заметки:' : 'Note text:';
    paragraphs.push(makeParagraph(bodyHeader, { bold: true, size: 24, color: '111827', spaceAfter: 100 }));
    for (const line of noteLines) {
      paragraphs.push(makeParagraph(line, { size: 22, color: '1F2937', spaceAfter: 100 }));
    }
  }

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const relsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' +
    paragraphs.join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>' +
    '</w:body>' +
    '</w:document>';

  return buildZipStore([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: relsXml },
    { name: 'word/document.xml', content: documentXml },
  ]);
}

export function downloadNoteDocx(item, langOpts = {}) {
  const bytes = createNoteDocxBytes(item, langOpts);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const safeSlug = String(item?.title || 'qeyd')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .slice(0, 40) || 'qeyd';
  const datePart = item?.expense_date || new Date().toISOString().slice(0, 10);

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeSlug}_${datePart}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
