// content-zip.js
// Zero-dependency Store-only (Method 0) ZIP builder with UTF-8 flag (0x0800) and unsigned IEEE CRC32

window.GemiBoost = window.GemiBoost || {};

(function () {
  'use strict';

  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[n] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function getDosDateTime(date = new Date()) {
    const year = Math.max(1980, Math.min(2107, date.getFullYear()));
    const dosTime =
      ((date.getHours() & 0x1f) << 11) |
      ((date.getMinutes() & 0x3f) << 5) |
      ((date.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((year - 1980) & 0x7f) << 9) |
      (((date.getMonth() + 1) & 0x0f) << 5) |
      (date.getDate() & 0x1f);
    return { dosTime, dosDate };
  }

  function sanitizeZipSegment(rawSeg, maxLen = 140) {
    let cleaned = String(rawSeg || '')
      .replace(/[:*?"<>|\\/\x00-\x1f\x7f]/g, '_')
      .replace(/^[\s.]+|[\s.]+$/g, '');
    if (!cleaned || cleaned === '.' || cleaned === '..') {
      return '';
    }
    if (/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(cleaned)) {
      cleaned = `_${cleaned}`;
    }
    if (maxLen > 0 && cleaned.length > maxLen) {
      const dotIdx = cleaned.lastIndexOf('.');
      if (dotIdx > 0 && cleaned.length - dotIdx <= 12) {
        const ext = cleaned.slice(dotIdx);
        const base = cleaned.slice(0, maxLen - ext.length).replace(/^[\s.]+|[\s.]+$/g, '');
        cleaned = base ? `${base}${ext}` : cleaned.slice(0, maxLen);
      } else {
        cleaned = cleaned.slice(0, maxLen).replace(/^[\s.]+|[\s.]+$/g, '');
      }
    }
    return cleaned;
  }

  function normalizeZipPath(rawPath) {
    const normalized = String(rawPath || '')
      .replace(/\\/g, '/')
      .split('/')
      .map((seg) => sanitizeZipSegment(seg, 0))
      .filter(Boolean)
      .join('/');
    return normalized || 'file';
  }

  function toUint8Array(data, encoder) {
    if (typeof data === 'string') {
      return encoder.encode(data);
    }
    if (data instanceof Uint8Array) {
      return data;
    }
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (data instanceof ArrayBuffer) {
      return new Uint8Array(data);
    }
    return new Uint8Array(data || 0);
  }

  GemiBoost.Zip = {
    sanitizeSegment: sanitizeZipSegment,
    normalizePath: normalizeZipPath,

    build: function (entries) {
      if (!Array.isArray(entries) || entries.length === 0) {
        throw new Error('Cannot build an empty ZIP archive.');
      }
      if (entries.length > 0xffff) {
        throw new Error('ZIP entry count exceeds ZIP32 limit (65535).');
      }

      const encoder = new TextEncoder();
      const { dosTime, dosDate } = getDosDateTime(new Date());
      const localParts = [];
      const centralParts = [];
      let offset = 0;
      let centralSize = 0;

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const path = normalizeZipPath(entry && entry.path);
        const nameBytes = encoder.encode(path);
        if (nameBytes.length > 0xffff) {
          throw new Error('ZIP entry path exceeds 65535 bytes.');
        }

        const dataBytes = toUint8Array(entry && entry.data, encoder);
        const size = dataBytes.byteLength;
        if (
          size > 0xffffffff ||
          offset + 30 + nameBytes.length + size > 0xffffffff ||
          offset + 30 + nameBytes.length + size + centralSize + 46 + nameBytes.length + 22 > 0xffffffff
        ) {
          throw new Error('ZIP archive exceeds 4GB ZIP32 limit.');
        }

        const crc = crc32(dataBytes);

        // Local File Header (30 bytes + UTF-8 filename)
        const lfh = new Uint8Array(30);
        const lv = new DataView(lfh.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true);
        lv.setUint16(8, 0, true);
        lv.setUint16(10, dosTime, true);
        lv.setUint16(12, dosDate, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, size, true);
        lv.setUint32(22, size, true);
        lv.setUint16(26, nameBytes.length, true);
        lv.setUint16(28, 0, true);
        localParts.push(lfh, nameBytes, dataBytes);

        // Central Directory Header (46 bytes + UTF-8 filename)
        const cdh = new Uint8Array(46);
        const cv = new DataView(cdh.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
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
        centralParts.push(cdh, nameBytes);

        offset += 30 + nameBytes.length + size;
        centralSize += 46 + nameBytes.length;
      }

      // End of Central Directory (22 bytes)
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

      return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
    }
  };
})();
