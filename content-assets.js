// content-assets.js
// Unified non-text asset collector, downloader, Canvas extractor, and Markdown placeholder resolver

window.GemiBoost = window.GemiBoost || {};

(function () {
  'use strict';

  const ALLOWED_IMAGE_HOST_RE = /^(?:lh3\.google\.com|(?:[a-z0-9-]+\.)*googleusercontent\.com)$/i;
  const ALLOWED_FILE_HOST_RE = /^(?:lh3\.google\.com|(?:[a-z0-9-]+\.)*(?:usercontent\.google\.com|googleusercontent\.com|storage\.googleapis\.com))$/i;
  const MAX_SINGLE_ASSET_BYTES = 80 * 1024 * 1024; // 80 MB
  const MAX_TOTAL_ZIP_BYTES = 400 * 1024 * 1024; // 400 MB
  const MAX_IMAGE_CONCURRENCY = 5;
  const MAX_LARGE_FILE_CONCURRENCY = 4;
  const PROGRESS_THROTTLE_MS = 250;
  const FILE_CAPTURE_DELAY_MS = 50;
  const CANVAS_WAIT_TIMEOUT_MS = 4500;
  const CANVAS_EDITOR_SETTLE_MS = 280;
  const CANVAS_CLOSE_TIMEOUT_MS = 800;
  const CAPTURE_READY_TIMEOUT_MS = 1500;

  const MIME_EXT_MAP = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/svg+xml': '.svg',
    'image/avif': '.avif',
    'image/bmp': '.bmp',
    'image/x-icon': '.ico',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/ogg': '.ogg',
    'audio/mp4': '.m4a',
    'audio/aac': '.aac',
    'audio/webm': '.weba',
    'application/zip': '.zip',
    'application/x-zip-compressed': '.zip',
    'application/pdf': '.pdf',
    'text/csv': '.csv',
    'application/json': '.json',
    'text/plain': '.txt',
    'text/markdown': '.md',
    'text/html': '.html',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
    'application/x-tar': '.tar',
    'application/gzip': '.gz'
  };

  const KNOWN_FILE_BADGES = new Set([
    'ZIP', 'PDF', 'CSV', 'TSV', 'XLSX', 'XLS', 'DOCX', 'DOC', 'PPTX', 'PPT',
    'JSON', 'TXT', 'MD', 'HTML', 'HTM', 'SVG', 'PNG', 'JPG', 'JPEG', 'WEBP',
    'GIF', 'MP4', 'WEBM', 'MOV', 'MP3', 'WAV', 'M4A', 'OGG', 'TAR', 'GZ',
    '7Z', 'RAR', 'PY', 'JS', 'TS', 'JSX', 'TSX', 'CSS', 'XML', 'YAML', 'YML',
    'SH', 'SQL', 'BIN'
  ]);

  let captureSeq = 0;

  function createNonce() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const arr = new Uint32Array(2);
        crypto.getRandomValues(arr);
        return arr[0].toString(36) + arr[1].toString(36);
      }
    } catch (e) {}
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function isGoogleImageUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      const u = new URL(rawUrl);
      return u.protocol === 'https:' && ALLOWED_IMAGE_HOST_RE.test(u.hostname);
    } catch (e) {
      return false;
    }
  }

  function isSupportedImageSrc(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    return (
      isGoogleImageUrl(rawUrl) ||
      /^data:image\//i.test(rawUrl) ||
      /^blob:/i.test(rawUrl)
    );
  }

  function isAllowedDownloadHost(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    if (/^(?:blob:|data:)/i.test(rawUrl)) return true;
    try {
      const u = new URL(rawUrl);
      return u.protocol === 'https:' && ALLOWED_FILE_HOST_RE.test(u.hostname);
    } catch (e) {
      return false;
    }
  }

  function toFullResGoogleImageUrl(rawUrl, accountIndex) {
    if (!isGoogleImageUrl(rawUrl)) return rawUrl;
    try {
      const u = new URL(rawUrl);
      if (/=[^/]+$/.test(u.pathname)) {
        u.pathname = u.pathname.replace(/=[^/]+$/, '=s0');
      } else {
        u.pathname = `${u.pathname}=s0`;
      }
      if (
        accountIndex !== null &&
        accountIndex !== undefined &&
        /^\d+$/.test(String(accountIndex).trim()) &&
        !u.searchParams.has('authuser')
      ) {
        u.searchParams.set('authuser', String(accountIndex).trim());
      }
      return u.toString();
    } catch (e) {
      return rawUrl;
    }
  }

  function escapeMarkdownLabel(text) {
    return String(text || '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\[/g, '\\[')
      .replace(/\]/g, '\\]');
  }

  const MD_URL_ESCAPE_MAP = {
    '%': '%25',
    ' ': '%20',
    '(': '%28',
    ')': '%29',
    '[': '%5B',
    ']': '%5D',
    '#': '%23',
    '?': '%3F'
  };

  function encodeMarkdownHrefUrl(rawUrl, isTableCell = false) {
    const clean = String(rawUrl || '').replace(/[\r\n]+/g, '');
    const re = isTableCell ? /[ ()<>|]/g : /[ ()<>]/g;
    return clean.replace(re, (ch) => ({
      ' ': '%20',
      '(': '%28',
      ')': '%29',
      '<': '%3C',
      '>': '%3E',
      '|': '%7C'
    }[ch] || ch));
  }

  function resolveImageFailureNotice(reason) {
    const t = (key, fallback) =>
      GemiBoost.I18n?.t ? GemiBoost.I18n.t(key, null, fallback) : fallback;
    if (reason === 'permission_required') {
      return t('imageFallbackPermissionNotice', 'Not downloaded — allow image access in GemiBoost to bundle');
    }
    if (reason === 'too_large' || reason === 'size_limit' || reason === 'total_limit') {
      return t('imageFallbackSizeLimitNotice', 'Not downloaded — image exceeds size limit');
    }
    return t('imageFallbackDownloadFailedNotice', 'Not downloaded — failed to fetch image');
  }

  function formatFallbackImageMarkdown({
    alt = 'Generated Image',
    url = '',
    reason = '',
    isTableCell = false,
    includeNotice = false
  } = {}) {
    const cleanText = (s) => {
      const escaped = escapeMarkdownLabel(s);
      return isTableCell ? escaped.replace(/\|/g, '\\|') : escaped;
    };
    const safeAlt = cleanText(alt || 'Generated Image') || 'Generated Image';
    const noteSuffix = includeNotice
      ? ` *(${cleanText(resolveImageFailureNotice(reason))})*`
      : '';

    const rawUrl = String(url || '').replace(/[\r\n]+/g, '');
    // Avoid turning massive Base64 data URIs, transient blob URLs, or empty URLs into broken/bloated links
    if (!rawUrl || /^(?:data|blob):/i.test(rawUrl)) {
      const textCore = `${safeAlt}${noteSuffix}`;
      return isTableCell ? textCore : `> ${textCore}`;
    }

    const safeUrl = encodeMarkdownHrefUrl(rawUrl, isTableCell);
    const linkCore = `[${safeAlt}](${safeUrl})${noteSuffix}`;
    return isTableCell ? linkCore : `> ${linkCore}`;
  }

  function replacePlaceholderAsBlock(md, placeholder, blockText) {
    const parts = md.split(placeholder);
    if (parts.length <= 1) return md;
    let out = parts[0];
    for (let i = 1; i < parts.length; i++) {
      const before = out;
      const after = parts[i];
      if (before.length > 0) {
        if (/\n{2,}$/.test(before)) {
          // Blank line already present
        } else if (/\n$/.test(before)) {
          out += '\n';
        } else {
          out = before.replace(/[ \t]+$/, '') + '\n\n';
        }
      }
      out += blockText;
      if (after.length > 0) {
        if (/^\n{2,}/.test(after)) {
          out += after;
        } else if (/^\n/.test(after)) {
          out += '\n' + after;
        } else {
          out += '\n\n' + after.replace(/^[ \t]+/, '');
        }
      }
    }
    return out;
  }

  function toMarkdownRelativeUrl(zipPath) {
    return './' + String(zipPath || '')
      .split('/')
      .map((seg) => seg.replace(/[% ()[\]#?]/g, (ch) => MD_URL_ESCAPE_MAP[ch] || encodeURIComponent(ch)))
      .join('/');
  }

  function sanitizeSegment(rawSeg, maxLen = 120) {
    if (GemiBoost.Zip?.sanitizeSegment) {
      return GemiBoost.Zip.sanitizeSegment(rawSeg, maxLen);
    }
    let cleaned = String(rawSeg || '')
      .replace(/[:*?"<>|\\/\x00-\x1f\x7f]/g, '_')
      .replace(/^[\s.]+|[\s.]+$/g, '');
    if (!cleaned || cleaned === '.' || cleaned === '..') return '';
    if (/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(cleaned)) {
      cleaned = `_${cleaned}`;
    }
    if (maxLen > 0 && cleaned.length > maxLen) {
      cleaned = cleaned.slice(0, maxLen).replace(/^[\s.]+|[\s.]+$/g, '');
    }
    return cleaned;
  }

  function normalizeAssetDir(rawDir) {
    const raw = typeof rawDir === 'string' ? rawDir : '';
    const segments = raw
      .replace(/\\/g, '/')
      .split('/')
      .map((seg) => sanitizeSegment(seg, 100))
      .filter(Boolean);
    return segments.length > 0 ? segments.join('/') : 'assets';
  }

  function splitBaseAndExt(fileName, fallbackExt = '') {
    const clean = sanitizeSegment(fileName, 120);
    if (!clean) {
      return { base: '', ext: fallbackExt };
    }
    const dotIdx = clean.lastIndexOf('.');
    if (dotIdx > 0 && clean.length - dotIdx <= 12) {
      return {
        base: clean.slice(0, dotIdx),
        ext: clean.slice(dotIdx).toLowerCase()
      };
    }
    return { base: clean, ext: fallbackExt };
  }

  function allocateUniqueZipPath(dir, rawName, fallbackBase, fallbackExt, usedPathsLower) {
    const parsed = splitBaseAndExt(rawName, fallbackExt);
    const base = sanitizeSegment(parsed.base || fallbackBase || 'asset', 100) || 'asset';
    const ext = parsed.ext || fallbackExt || '';
    const normalize = (p) => (GemiBoost.Zip?.normalizePath ? GemiBoost.Zip.normalizePath(p) : p);

    let attempt = 1;
    while (true) {
      const suffix = attempt === 1 ? '' : `_${attempt}`;
      const maxBaseLen = Math.max(12, 120 - ext.length - suffix.length);
      const trimmedBase = base.slice(0, maxBaseLen).replace(/^[\s.]+|[\s.]+$/g, '') || 'asset';
      const candidate = normalize(`${dir}/${trimmedBase}${suffix}${ext}`);
      const lower = candidate.toLowerCase();
      if (!usedPathsLower.has(lower)) {
        usedPathsLower.add(lower);
        return candidate;
      }
      attempt++;
    }
  }

  function extFromMime(contentType, fallbackExt = '') {
    if (!contentType || typeof contentType !== 'string') return fallbackExt;
    const mime = contentType.split(';')[0].trim().toLowerCase();
    return MIME_EXT_MAP[mime] || fallbackExt;
  }

  function extFromUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      const u = new URL(rawUrl, typeof location !== 'undefined' ? location.href : 'https://gemini.google.com');
      const m = u.pathname.match(/\.([a-zA-Z0-9]{1,8})(?:$|[=])/);
      return m ? `.${m[1].toLowerCase()}` : '';
    } catch (e) {
      return '';
    }
  }

  // Safely decode UTF-8 URL-safe Base64 BardVeMetadataKey payload from Gemini jslog attributes
  function parseMetadataKeyFromJslog(el) {
    const targets = [];
    if (el) {
      targets.push(el);
      if (typeof el.querySelector === 'function') {
        const nested = el.querySelector('[jslog*="BardVeMetadataKey"]');
        if (nested) targets.push(nested);
      }
    }

    for (const target of targets) {
      const jslog = target?.getAttribute?.('jslog') || '';
      const m = jslog.match(/BardVeMetadataKey:([A-Za-z0-9+/=_-]+)/);
      if (!m) continue;
      try {
        let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        const binStr = atob(b64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
          bytes[i] = binStr.charCodeAt(i);
        }
        const parsed = JSON.parse(new TextDecoder('utf-8').decode(bytes));
        const re = /^((?:c|rc|r)_[a-zA-Z0-9]+_[a-zA-Z0-9-]+_(.+))$/;
        let hit = null;
        const walk = (node, depth = 0) => {
          if (hit || !node || depth > 12) return;
          if (typeof node === 'string') {
            const match = node.match(re);
            if (match) {
              hit = { artifactId: match[1], fileName: match[2].trim() };
            }
            return;
          }
          if (Array.isArray(node)) {
            for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
          } else if (typeof node === 'object') {
            Object.values(node).forEach((v) => walk(v, depth + 1));
          }
        };
        walk(parsed, 0);
        if (hit) return hit;
      } catch (e) {}
    }
    return { artifactId: '', fileName: '' };
  }

  // Extract clean filename from <generated-file> DOM while stripping Material icons and visually-hidden labels
  function extractGeneratedFileName(chipEl) {
    if (!chipEl) return '';
    try {
      const clone = chipEl.cloneNode(true);
      clone.querySelectorAll(
        'mat-icon, gem-icon, .material-icons, .material-symbols-outlined, [class*="mat-icon"], svg, .cdk-visually-hidden, [class*="visually-hidden"]'
      ).forEach((n) => n.remove());

      const rawText = (clone.textContent || '')
        .replace(/\u00a0/g, ' ')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (rawText) {
        const parts = rawText.split(' ').filter(Boolean);
        if (parts.length >= 2) {
          const lastUpper = parts[parts.length - 1].toUpperCase();
          if (KNOWN_FILE_BADGES.has(lastUpper)) {
            const baseName = parts.slice(0, -1).join(' ').trim();
            const extLower = lastUpper.toLowerCase();
            if (baseName) {
              if (baseName.toLowerCase().endsWith(`.${extLower}`)) {
                return baseName;
              }
              return `${baseName}.${extLower}`;
            }
          }
        }
        return rawText;
      }

      const ariaTarget = chipEl.querySelector?.('[aria-label]') || chipEl;
      const aria = ariaTarget?.getAttribute?.('aria-label') || '';
      if (aria) {
        return GemiBoost.Utils?.stripAttachmentActionPrefix
          ? GemiBoost.Utils.stripAttachmentActionPrefix(aria)
          : aria.trim();
      }
    } catch (e) {}
    return '';
  }

  const CANVAS_LABEL_STRIP_SELECTOR =
    'mat-icon, gem-icon, .material-icons, .material-symbols-outlined, [class*="mat-icon"], svg, .cdk-visually-hidden, [class*="visually-hidden"], button, [role="button"]';

  function stripCanvasNoise(node, stripInlinePreview = false) {
    const clone = node.cloneNode(true);
    const sel = stripInlinePreview ? `inline-preview, ${CANVAS_LABEL_STRIP_SELECTOR}` : CANVAS_LABEL_STRIP_SELECTOR;
    clone.querySelectorAll(sel).forEach((n) => n.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function extractCanvasLabel(chipEl) {
    if (!chipEl) return '';
    try {
      const outerLabel = stripCanvasNoise(chipEl, true);
      if (outerLabel) return outerLabel;

      const titleNode = chipEl.querySelector?.('.title-container, .title, [class*="title"]');
      return titleNode ? stripCanvasNoise(titleNode, false) : '';
    } catch (e) {
      return '';
    }
  }

  function base64ToUint8Array(base64) {
    if (!base64) return new Uint8Array(0);
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function concatUint8Arrays(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) {
      total += chunks[i].byteLength;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].byteLength;
    }
    return out;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    if (typeof el.getBoundingClientRect !== 'function') return true;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) return false;
    if (typeof getComputedStyle === 'function') {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  }

  async function checkImagePermission() {
    try {
      if (typeof chrome === 'undefined' || !chrome.runtime?.id || typeof chrome.runtime.sendMessage !== 'function') {
        return false;
      }
      const res = await new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage({ type: 'CHECK_ASSET_PERMISSIONS' }, (reply) => {
            if (chrome.runtime?.lastError) {
              resolve({ granted: false });
              return;
            }
            resolve(reply || { granted: false });
          });
        } catch (e) {
          resolve({ granted: false });
        }
      });
      return Boolean(res && res.granted);
    } catch (e) {
      return false;
    }
  }

  const STREAM_IDLE_TIMEOUT_MS = 30000;

  function createAssetStreamClient() {
    let port = null;
    const pending = new Map();
    let reqCounter = 0;

    const clearEntryTimer = (entry) => {
      if (entry && entry.timer !== null) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
    };

    const failAll = (reason) => {
      pending.forEach((entry) => {
        clearEntryTimer(entry);
        entry.reject(new Error(reason));
      });
      pending.clear();
      port = null;
    };

    const armEntryTimeout = (requestId, entry) => {
      clearEntryTimer(entry);
      entry.timer = setTimeout(() => {
        if (!pending.has(requestId)) return;
        pending.delete(requestId);
        try { port?.postMessage({ type: 'CANCEL_FETCH', requestId }); } catch (e) {}
        entry.reject(new Error('proxy_timeout'));
      }, STREAM_IDLE_TIMEOUT_MS);
    };

    const ensurePort = () => {
      if (port) return port;
      if (typeof chrome === 'undefined' || !chrome.runtime?.id || typeof chrome.runtime.connect !== 'function') {
        throw new Error('extension_runtime_unavailable');
      }
      port = chrome.runtime.connect({ name: 'gemiboost-asset-stream' });
      port.onDisconnect.addListener(() => {
        failAll('port_disconnected');
      });
      port.onMessage.addListener((msg) => {
        if (!msg || !msg.requestId) return;
        const entry = pending.get(msg.requestId);
        if (!entry) return;

        if (msg.type === 'META') {
          entry.contentType = msg.contentType || 'application/octet-stream';
          armEntryTimeout(msg.requestId, entry);
          return;
        }
        if (msg.type === 'CHUNK') {
          try {
            const bytes = base64ToUint8Array(msg.base64 || '');
            entry.totalBytes += bytes.byteLength;
            if (entry.totalBytes > entry.maxBytes) {
              clearEntryTimer(entry);
              pending.delete(msg.requestId);
              try { port?.postMessage({ type: 'CANCEL_FETCH', requestId: msg.requestId }); } catch (e) {}
              entry.reject(new Error('too_large'));
              return;
            }
            entry.chunks.push(bytes);
            if (entry.onBytesDelta && bytes.byteLength > 0) {
              try { entry.onBytesDelta(bytes.byteLength); } catch (e) {}
            }
            armEntryTimeout(msg.requestId, entry);
          } catch (e) {
            clearEntryTimer(entry);
            pending.delete(msg.requestId);
            entry.reject(e);
          }
          return;
        }
        if (msg.type === 'DONE') {
          clearEntryTimer(entry);
          pending.delete(msg.requestId);
          entry.resolve({
            bytes: concatUint8Arrays(entry.chunks),
            contentType: entry.contentType
          });
          return;
        }
        if (msg.type === 'ERROR') {
          clearEntryTimer(entry);
          pending.delete(msg.requestId);
          entry.reject(new Error(msg.reason || 'proxy_error'));
        }
      });
      return port;
    };

    return {
      fetchBytes: (url, maxBytes = MAX_SINGLE_ASSET_BYTES, onBytesDelta = null) => {
        return new Promise((resolve, reject) => {
          let activePort = null;
          try {
            activePort = ensurePort();
          } catch (err) {
            reject(err);
            return;
          }
          const requestId = `bg_${Date.now()}_${++reqCounter}`;
          const entry = {
            resolve,
            reject,
            chunks: [],
            totalBytes: 0,
            maxBytes,
            onBytesDelta: typeof onBytesDelta === 'function' ? onBytesDelta : null,
            contentType: 'application/octet-stream',
            timer: null
          };
          pending.set(requestId, entry);
          armEntryTimeout(requestId, entry);
          try {
            activePort.postMessage({
              type: 'FETCH_ASSET',
              requestId,
              url,
              maxBytes
            });
          } catch (err) {
            clearEntryTimer(entry);
            pending.delete(requestId);
            reject(err);
          }
        });
      },
      disconnect: () => {
        if (port) {
          try { port.disconnect(); } catch (e) {}
        }
        failAll('aborted');
      }
    };
  }

  async function fetchInPageBytes(url, options = {}) {
    const {
      maxBytes = MAX_SINGLE_ASSET_BYTES,
      signal = null,
      allowHtml = false,
      validateHost = false,
      onBytesDelta = null
    } = options;
    const isLocalScheme = /^(?:data:|blob:)/i.test(url);
    const res = await fetch(url, {
      credentials: isLocalScheme ? 'same-origin' : 'include',
      redirect: 'follow',
      signal
    });
    if (!res.ok) {
      throw new Error(`http_${res.status}`);
    }
    if (validateHost && !isLocalScheme && res.url && !isAllowedDownloadHost(res.url)) {
      throw new Error('disallowed_redirect');
    }
    const contentType = res.headers.get('content-type') || 'application/octet-stream';
    if (!allowHtml && /^\s*text\/html\b/i.test(contentType)) {
      throw new Error('unexpected_html');
    }

    const contentLengthHeader = Number(res.headers.get('content-length') || '0');
    if (Number.isFinite(contentLengthHeader) && contentLengthHeader > maxBytes) {
      try { await res.body?.cancel(); } catch (e) {}
      throw new Error('too_large');
    }

    let bytes = null;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      try {
        while (true) {
          if (signal?.aborted) {
            try { await reader.cancel(); } catch (e) {}
            throw new Error('aborted');
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          total += value.byteLength;
          if (total > maxBytes) {
            try { await reader.cancel(); } catch (e) {}
            throw new Error('too_large');
          }
          chunks.push(value);
          if (typeof onBytesDelta === 'function') {
            try { onBytesDelta(value.byteLength); } catch (e) {}
          }
        }
      } finally {
        try { reader.releaseLock(); } catch (e) {}
      }
      bytes = concatUint8Arrays(chunks);
    } else {
      const buf = await res.arrayBuffer();
      if (buf.byteLength > maxBytes) {
        throw new Error('too_large');
      }
      bytes = new Uint8Array(buf);
      if (typeof onBytesDelta === 'function' && bytes.byteLength > 0) {
        try { onBytesDelta(bytes.byteLength); } catch (e) {}
      }
    }

    if (!bytes || bytes.byteLength === 0) {
      throw new Error('empty_response');
    }

    return { bytes, contentType };
  }

  // Bounded async producer-consumer queue so Stage A can enqueue file URLs straight into the running download pool
  function createAsyncWorkQueue(initialItems = []) {
    const items = Array.isArray(initialItems) ? initialItems.slice() : [];
    const waiters = [];
    let finished = false;
    let aborted = false;

    const wakeWaiters = () => {
      while (waiters.length > 0) {
        const resolve = waiters.shift();
        resolve(null);
      }
    };

    return {
      push: (item) => {
        if (finished || aborted || !item) return;
        if (waiters.length > 0) {
          const resolve = waiters.shift();
          resolve(item);
        } else {
          items.push(item);
        }
      },
      finish: () => {
        if (finished) return;
        finished = true;
        wakeWaiters();
      },
      abort: () => {
        if (aborted) return;
        aborted = true;
        finished = true;
        items.length = 0;
        wakeWaiters();
      },
      next: () => {
        if (aborted) return Promise.resolve(null);
        if (items.length > 0) {
          return Promise.resolve(items.shift());
        }
        if (finished) return Promise.resolve(null);
        return new Promise((resolve) => {
          waiters.push(resolve);
        });
      }
    };
  }

  // Handshake-protected MAIN-world capture (waits for CAPTURE_READY before triggering click)
  function captureViaInterceptor(kind, triggerFn, options = {}) {
    const { timeoutMs = CANVAS_WAIT_TIMEOUT_MS, isAborted = () => false } = options;
    if (typeof window === 'undefined' || typeof window.postMessage !== 'function') {
      return Promise.reject(new Error('window_unavailable'));
    }

    const captureId = `gb_cap_${Date.now()}_${++captureSeq}`;
    return new Promise((resolve, reject) => {
      let settled = false;
      let readyReceived = false;
      let readyTimer = null;
      let captureTimer = null;
      let abortPollTimer = null;

      const cleanup = () => {
        if (readyTimer !== null) clearTimeout(readyTimer);
        if (captureTimer !== null) clearTimeout(captureTimer);
        if (abortPollTimer !== null) clearInterval(abortPollTimer);
        window.removeEventListener('message', onMessage);
        try {
          window.postMessage(
            { source: 'gemiboost-isolated', type: 'STOP_CAPTURE', captureId },
            window.location.origin
          );
        } catch (e) {}
      };

      const finishResolve = (payload) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(payload);
      };

      const finishReject = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      };

      const onMessage = (event) => {
        if (event.source !== window || event.origin !== window.location.origin) return;
        const data = event.data;
        if (!data || data.source !== 'gemiboost-main' || data.captureId !== captureId) return;

        if (data.type === 'CAPTURE_READY') {
          if (readyReceived || settled) return;
          readyReceived = true;
          if (readyTimer !== null) {
            clearTimeout(readyTimer);
            readyTimer = null;
          }
          if (isAborted()) {
            finishReject(new Error('aborted'));
            return;
          }
          captureTimer = setTimeout(() => finishReject(new Error('capture_timeout')), timeoutMs + 500);
          try {
            triggerFn();
          } catch (err) {
            finishReject(err);
          }
          return;
        }

        if (data.type === 'CAPTURE_RESULT') {
          finishResolve(data);
          return;
        }

        if (data.type === 'CAPTURE_ERROR') {
          finishReject(new Error(data.error || 'capture_error'));
        }
      };

      window.addEventListener('message', onMessage);
      readyTimer = setTimeout(() => finishReject(new Error('interceptor_not_ready')), CAPTURE_READY_TIMEOUT_MS);
      abortPollTimer = setInterval(() => {
        if (isAborted()) {
          finishReject(new Error('aborted'));
        }
      }, 150);

      try {
        window.postMessage(
          {
            source: 'gemiboost-isolated',
            type: 'START_CAPTURE',
            captureId,
            kind,
            timeoutMs
          },
          window.location.origin
        );
      } catch (err) {
        finishReject(err);
      }
    });
  }

  async function waitUntil(predicate, timeoutMs, isAborted, intervalMs = 60) {
    const start = Date.now();
    while (!isAborted()) {
      const value = predicate();
      if (value) return value;
      if (Date.now() - start >= timeoutMs) return null;
      await GemiBoost.Utils.sleep(intervalMs);
    }
    return null;
  }

  const NON_CHAT_EXCLUDED_SELECTOR = 'model-response, user-query, inline-preview, immersive-entry-chip, #gemiboost-toc-container';
  const SIDE_PANEL_ROOT_SELECTOR =
    'immersive-panel, code-immersive-panel, [class*="immersive-panel"], [class*="artifact-panel"], [class*="side-panel"], [class*="canvas-panel"], mat-sidenav, aside';

  function isNonChatCanvasNode(el) {
    if (!el || !el.isConnected) return false;
    return !el.closest(NON_CHAT_EXCLUDED_SELECTOR);
  }

  function isProseMirrorReady(pm) {
    if (!pm || !isElementVisible(pm)) return false;
    if (pm.getAttribute?.('aria-busy') === 'true') return false;
    return (pm.textContent || '').trim().length > 0;
  }

  function detectInlineCanvasContext(chipEl) {
    if (!chipEl || !chipEl.isConnected) return null;
    const inlineRoot = chipEl.querySelector('inline-preview');
    if (!inlineRoot || !isElementVisible(inlineRoot)) return null;

    const proseMirror = inlineRoot.querySelector('immersive-editor .ProseMirror, .ProseMirror');
    const isEditorReady = isProseMirrorReady(proseMirror);
    const hasEditorContainer = Boolean(
      proseMirror || inlineRoot.querySelector('immersive-editor, [aria-busy="true"]')
    );

    const exportBtns = Array.from(inlineRoot.querySelectorAll('button[jslog^="305700;"]'));
    const exportBtn =
      exportBtns.find((btn) => isElementVisible(btn) && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') ||
      null;
    const isExportReady = Boolean(exportBtn);

    if (!isEditorReady && !isExportReady) return null;
    return {
      mode: 'inline',
      root: inlineRoot,
      panelRoot: inlineRoot,
      proseMirror: isEditorReady ? proseMirror : null,
      exportBtn,
      isEditorReady,
      isExportReady,
      hasEditorContainer
    };
  }

  function findSidePanelContext() {
    const exportBtns = Array.from(document.querySelectorAll('button[jslog^="305700;"]'));
    const sideExportBtn = exportBtns.find((btn) => isNonChatCanvasNode(btn) && isElementVisible(btn)) || null;

    const editors = Array.from(document.querySelectorAll('immersive-editor .ProseMirror, immersive-editor'));
    const sideEditor = editors.find((ed) => isNonChatCanvasNode(ed) && isElementVisible(ed)) || null;

    const anchor = sideEditor || sideExportBtn;
    if (!anchor) return null;

    const panelRoot = anchor.closest(SIDE_PANEL_ROOT_SELECTOR) || anchor.parentElement?.parentElement || anchor.parentElement;
    const pm = sideEditor
      ? (sideEditor.matches?.('.ProseMirror') ? sideEditor : sideEditor.querySelector?.('.ProseMirror'))
      : null;
    const isEditorReady = isProseMirrorReady(pm);
    const readyExportBtn =
      sideExportBtn && !sideExportBtn.disabled && sideExportBtn.getAttribute('aria-disabled') !== 'true'
        ? sideExportBtn
        : null;
    const hasEditorContainer = Boolean(
      sideEditor || panelRoot?.querySelector?.('immersive-editor, .ProseMirror, [aria-busy="true"]')
    );

    return {
      mode: 'sidepanel',
      root: panelRoot,
      panelRoot,
      sideExportBtn: readyExportBtn,
      exportBtn: readyExportBtn,
      proseMirror: isEditorReady ? pm : null,
      isEditorReady,
      isExportReady: Boolean(readyExportBtn),
      hasEditorContainer
    };
  }

  // Detect either newly expanded in-chip <inline-preview> (new Gemini UI) or docked right side panel (legacy/wide layout)
  function detectOpenedCanvas(chipEl) {
    const inlineCtx = detectInlineCanvasContext(chipEl);
    if (inlineCtx) return inlineCtx;

    const sideCtx = findSidePanelContext();
    if (sideCtx && (sideCtx.isEditorReady || sideCtx.isExportReady)) {
      return sideCtx;
    }
    return null;
  }

  function findCollapsedOpenButton(chipEl) {
    if (!chipEl || !chipEl.isConnected) return null;
    const selectors = [
      'gem-button.open-button button',
      'gem-processing-card button',
      'gem-button button',
      'button',
      '[role="button"]'
    ];
    for (const sel of selectors) {
      const candidates = Array.from(chipEl.querySelectorAll(sel));
      const match = candidates.find(
        (btn) => !btn.closest?.('inline-preview') && btn.isConnected && isElementVisible(btn) && !btn.disabled
      );
      if (match) return match;
    }
    return null;
  }

  // Wait via MutationObserver + poll fallback, allowing async .ProseMirror content to populate after toolbar Export mounts
  function waitForCanvasOpened(chipEl, timeoutMs, isAborted) {
    return new Promise((resolve) => {
      let settled = false;
      let observer = null;
      let pollTimer = null;
      let exportSeenAt = null;
      const startTime = Date.now();

      const finish = (ctx) => {
        if (settled) return;
        settled = true;
        if (observer) {
          try { observer.disconnect(); } catch (e) {}
          observer = null;
        }
        if (pollTimer !== null) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
        resolve(ctx);
      };

      const evaluate = () => {
        if (settled) return;
        if (isAborted()) {
          finish(null);
          return;
        }

        const ctx = detectOpenedCanvas(chipEl);
        if (ctx) {
          if (ctx.isEditorReady) {
            finish(ctx);
            return;
          }
          if (ctx.isExportReady) {
            const now = Date.now();
            if (exportSeenAt === null) {
              exportSeenAt = now;
            }
            const settleBudget = ctx.hasEditorContainer ? 1000 : CANVAS_EDITOR_SETTLE_MS;
            const remaining = timeoutMs - (now - startTime);
            if (now - exportSeenAt >= settleBudget || remaining <= 60) {
              finish(ctx);
              return;
            }
          }
        }

        if (Date.now() - startTime >= timeoutMs) {
          finish(ctx && (ctx.isEditorReady || ctx.isExportReady) ? ctx : null);
        }
      };

      evaluate();
      if (settled) return;

      if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.body) {
        try {
          observer = new MutationObserver(() => evaluate());
          observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            characterData: true
          });
        } catch (e) {
          observer = null;
        }
      }

      pollTimer = setInterval(evaluate, 50);
    });
  }

  function findCanvasCloseButton(openedRoot, mode = 'sidepanel') {
    if (!openedRoot || !openedRoot.isConnected) return null;
    if (openedRoot.closest?.('#gemiboost-toc-container')) return null;

    const isEligibleBtn = (btn) => {
      if (!btn || !btn.isConnected || !isElementVisible(btn)) return false;
      if (btn.closest?.('#gemiboost-toc-container')) return false;
      if (mode === 'sidepanel' && !isNonChatCanvasNode(btn)) return false;
      const jslog = btn.getAttribute?.('jslog') || '';
      if (jslog.startsWith('305700;')) return false;
      return true;
    };

    const matchCloseIn = (container) => {
      if (!container || !container.isConnected || container.closest?.('#gemiboost-toc-container')) return null;
      const toolbar =
        container.querySelector?.('.title-container, .toolbar, header, [class*="toolbar"], [class*="header"]') ||
        container;
      const scopes = toolbar === container ? [container] : [toolbar, container];

      for (const scope of scopes) {
        const candidates = Array.from(scope.querySelectorAll('button, [role="button"]')).filter(isEligibleBtn);

        for (const btn of candidates) {
          const icon = btn.querySelector?.('mat-icon, gem-icon, [fonticon], [data-mat-icon-name]');
          const iconHint = [
            icon?.getAttribute?.('fonticon'),
            icon?.getAttribute?.('data-mat-icon-name'),
            icon?.textContent,
            btn.closest?.('gem-icon-button')?.getAttribute?.('fonticonname')
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (/\b(?:close|clear)\b/.test(iconHint)) {
            return btn;
          }
        }

        for (const btn of candidates) {
          const testId = btn.getAttribute?.('data-test-id') || '';
          const aria = btn.getAttribute?.('aria-label') || '';
          if (/close/i.test(testId) || /close|collapse|minimize|关闭|收起|關閉|收合|閉じる|닫기/i.test(aria)) {
            return btn;
          }
        }
      }
      return null;
    };

    const direct = matchCloseIn(openedRoot);
    if (direct) return direct;

    if (mode !== 'sidepanel') return null;

    let cur = openedRoot.parentElement;
    for (let hop = 0; cur && hop < 5; hop++, cur = cur.parentElement) {
      if (cur.matches?.('bard-sidenav-container, main, body, html') || cur.querySelector?.('user-query, model-response')) {
        break;
      }
      const found = matchCloseIn(cur);
      if (found) return found;
    }
    return null;
  }

  async function closeOpenedCanvas(opened, chipEl, isAborted) {
    if (!opened) return;
    const closeBtn = findCanvasCloseButton(opened.root || opened.panelRoot, opened.mode || 'sidepanel');
    if (!closeBtn) return;

    closeBtn.click();
    if (opened.mode === 'inline') {
      await waitUntil(() => {
        const inlineRoot = chipEl?.querySelector?.('inline-preview');
        return !inlineRoot || !isElementVisible(inlineRoot);
      }, CANVAS_CLOSE_TIMEOUT_MS, isAborted, 50);
    } else {
      await waitUntil(() => !findSidePanelContext(), 2000, isAborted, 60);
    }
    await GemiBoost.Utils.sleep(60);
  }

  async function closeExistingSidePanel(isAborted) {
    const ctx = findSidePanelContext();
    if (!ctx) return;
    await closeOpenedCanvas(ctx, null, isAborted);
  }

  function findVisibleDownloadMenuItem() {
    const items = Array.from(
      document.querySelectorAll('gem-menu-item[data-test-id="download-code-menu-item"], [jslog^="347011;"]')
    );
    return items.find((item) => isElementVisible(item)) || null;
  }

  function isOverlayMenuOpen() {
    const panels = document.querySelectorAll('.cdk-overlay-pane .mat-mdc-menu-panel, .cdk-overlay-pane [role="menu"]');
    for (const panel of panels) {
      if (isElementVisible(panel)) return true;
    }
    return Boolean(findVisibleDownloadMenuItem());
  }

  async function dismissOverlayMenu(isAborted) {
    if (!isOverlayMenuOpen()) return;
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
    } catch (e) {}
    await waitUntil(() => !isOverlayMenuOpen(), 600, isAborted, 40);
  }

  function escapeHtmlAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatAssetReplacement(task, result, isTableCell, options = {}) {
    const profile = options && options.profile === 'obsidian' ? 'obsidian' : 'standard';
    const isUserOrigin = task.origin === 'user';
    const defaultImgAlt = isUserOrigin ? 'Uploaded Image' : 'Generated Image';
    const isCanvasTask =
      task.kind === 'canvas' || task.kind === 'canvas_md' || task.kind === 'canvas_html';
    const isMdCanvas =
      task.kind === 'canvas_md' || (isCanvasTask && result?.canvasKind === 'md');
    const safeLabel = (s) => {
      const escaped = escapeMarkdownLabel(s);
      return isTableCell ? escaped.replace(/\|/g, '\\|') : escaped;
    };

    if (result.status === 'ok') {
      const zipPath = result.zipPath || task.zipPath || '';
      const relUrl = toMarkdownRelativeUrl(zipPath);
      const tableSafeUrl = isTableCell ? relUrl.replace(/\|/g, '%7C') : relUrl;
      const displayName = result.displayName || task.fileName || task.kind;
      if (task.kind === 'image') {
        const imgMd = `![${safeLabel(task.alt || defaultImgAlt)}](${tableSafeUrl})`;
        return isUserOrigin && !isTableCell ? `> ${imgMd}` : imgMd;
      }
      if (isTableCell) {
        if (task.kind === 'video') {
          return `[🎬 ${safeLabel(displayName)}](${tableSafeUrl})`;
        }
        if (task.kind === 'audio') {
          return `[🎵 ${safeLabel(displayName)}](${tableSafeUrl})`;
        }
        if (isCanvasTask) {
          return `[📄 ${safeLabel(displayName)}](${tableSafeUrl})`;
        }
        return `[${safeLabel(displayName)}](${tableSafeUrl})`;
      }
      if (task.kind === 'video') {
        if (profile === 'obsidian') {
          const vidMd = `![${safeLabel(displayName)}](${relUrl})`;
          return isUserOrigin ? `> ${vidMd}` : vidMd;
        }
        const safeSrc = escapeHtmlAttr(relUrl);
        return `<video src="${safeSrc}" controls preload="metadata" playsinline style="max-width: 100%; max-height: 540px;"></video>`;
      }
      if (task.kind === 'audio') {
        if (profile === 'obsidian') {
          const audMd = `![${safeLabel(displayName)}](${relUrl})`;
          return isUserOrigin ? `> ${audMd}` : audMd;
        }
        const safeSrc = escapeHtmlAttr(relUrl);
        return `<audio src="${safeSrc}" controls preload="metadata"></audio>`;
      }
      if (task.kind === 'file') {
        if (isUserOrigin) {
          const typeBadge = safeLabel(task.fileType || 'File');
          return `> [${typeBadge}] [${safeLabel(displayName)}](${relUrl})`;
        }
        return `> 📦 **Generated File:** [${safeLabel(displayName)}](${relUrl})`;
      }
      if (isMdCanvas && profile === 'obsidian') {
        return `![${safeLabel(displayName)}](${relUrl})`;
      }
      return `> 📄 **Canvas:** [${safeLabel(displayName)}](${relUrl})`;
    }

    if (task.kind === 'image') {
      return formatFallbackImageMarkdown({
        alt: task.alt || defaultImgAlt,
        url: task.rawUrl || '',
        reason: result.reason || 'fetch_failed',
        isTableCell,
        includeNotice: true
      });
    }

    const reason = result.reason || 'unavailable';
    const labelName = safeLabel(result.displayName || task.fileName || task.kind);
    if (isUserOrigin) {
      if (task.kind === 'file') {
        const typeBadge = safeLabel(task.fileType || 'File');
        return isTableCell
          ? `[${typeBadge}] ${labelName} (${reason})`
          : `> [${typeBadge}] ${labelName} *(${reason})*`;
      }
      if (task.kind === 'audio' || task.kind === 'video') {
        const mediaTag = task.kind === 'audio' ? 'Audio' : 'Video';
        return isTableCell
          ? `[${mediaTag}] ${labelName} (${reason})`
          : `> [${mediaTag}] ${labelName} *(${reason})*`;
      }
    }

    const kindHeader =
      task.kind === 'video' ? 'Generated Video' :
      task.kind === 'audio' ? 'Generated Audio' :
      isCanvasTask ? 'Canvas' :
      'Generated File';
    if (isTableCell) {
      return `(${kindHeader} Skipped: ${reason}: ${labelName})`;
    }
    return `> ⚠️ **${kindHeader} (Skipped: ${reason}):** ${labelName}`;
  }

  GemiBoost.Assets = {
    isGoogleImageUrl,
    isSupportedImageSrc,
    isAllowedDownloadHost,
    toFullResGoogleImageUrl,
    parseMetadataKeyFromJslog,
    extractGeneratedFileName,
    extractCanvasLabel,
    toMarkdownRelativeUrl,
    encodeMarkdownHrefUrl,
    formatFallbackImageMarkdown,
    escapeMarkdownLabel,
    formatAssetReplacement,

    createCollector: function (options = {}) {
      const accountIndex =
        options.accountIndex !== undefined
          ? options.accountIndex
          : (GemiBoost.Utils?.getAccountIndex ? GemiBoost.Utils.getAccountIndex() : null);

      const collector = {
        nonce: createNonce(),
        tasks: [],
        refMap: new Map(),
        perTurnSeq: new Map(),
        refCounter: 0,
        taskCounter: 0,
        accountIndex,

        nextTurnSeq: function (turnIndex, kind) {
          const key = `${turnIndex}_${kind}`;
          const next = (this.perTurnSeq.get(key) || 0) + 1;
          this.perTurnSeq.set(key, next);
          return next;
        },

        registerTask: function (spec) {
          const id = ++this.taskCounter;
          const placeholder = `%%GB_ASSET_${this.nonce}_${id}%%`;
          const task = {
            id,
            placeholder,
            ...spec
          };
          this.tasks.push(task);
          return task;
        }
      };
      return collector;
    },

    // Bind temporary data-gb-asset-ref markers onto live asset DOM nodes before cloning
    markAssetRefs: function (modelEl, collector) {
      if (!modelEl || !collector || typeof modelEl.querySelectorAll !== 'function') return [];
      const marked = [];
      const selector = 'full-width-image, generated-file, immersive-entry-chip, video-player, video, audio, img';
      const nodes = modelEl.querySelectorAll(selector);

      for (const el of nodes) {
        const tag = el.tagName ? el.tagName.toLowerCase() : '';
        if (tag === 'img' && el.closest('full-width-image, generated-file, immersive-entry-chip')) {
          continue;
        }
        if ((tag === 'video-player' || tag === 'video' || tag === 'audio') && el.closest('generated-file')) {
          continue;
        }
        if (tag === 'img' && GemiBoost.Markdown?.isUIIcon?.(el, {})) {
          continue;
        }
        if (el.hasAttribute('data-gb-asset-ref')) continue;
        const refId = `ref_${++collector.refCounter}`;
        el.setAttribute('data-gb-asset-ref', refId);
        collector.refMap.set(refId, el);
        marked.push({ el, refId });
      }
      return marked;
    },

    clearAssetRefs: function (markedList, collector) {
      if (!Array.isArray(markedList)) return;
      for (const item of markedList) {
        try {
          item.el?.removeAttribute?.('data-gb-asset-ref');
        } catch (e) {}
        if (collector && item.refId) {
          collector.refMap.delete(item.refId);
        }
      }
    },

    resolveAll: async function (collector, options = {}) {
      const {
        chatId,
        accountScope,
        routeEpoch,
        markdown = '',
        mdFilename = 'Conversation.md',
        assetDir = 'assets',
        profile = 'standard',
        signal = null,
        shouldAbort = null,
        onProgress = null
      } = options;

      const isAborted = () => {
        if (signal && signal.aborted) return true;
        if (typeof shouldAbort === 'function' && shouldAbort()) return true;
        const curScope = GemiBoost.Utils?.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
        if (chatId && GemiBoost.Utils?.getChatId && GemiBoost.Utils.getChatId() !== chatId) return true;
        if (accountScope && curScope !== accountScope) return true;
        if (routeEpoch !== undefined && GemiBoost.App && GemiBoost.App._routeEpoch !== routeEpoch) return true;
        return false;
      };

      const makeAbortedResult = () => ({
        aborted: true,
        markdown,
        zipEntries: [],
        hasExternalAssets: false,
        permissionSkippedCount: 0,
        timings: { captureUrlsMs: 0, canvasMs: 0, fetchAssetsMs: 0 }
      });

      const activeTasks = collector.tasks.filter((t) => markdown.includes(t.placeholder));
      if (activeTasks.length === 0) {
        return {
          aborted: false,
          markdown,
          zipEntries: [],
          hasExternalAssets: false,
          permissionSkippedCount: 0,
          timings: { captureUrlsMs: 0, canvasMs: 0, fetchAssetsMs: 0 }
        };
      }
      if (isAborted()) {
        return makeAbortedResult();
      }

      const scroller = GemiBoost.Utils?.getChatScrollContainer ? GemiBoost.Utils.getChatScrollContainer() : null;
      const scrollAnchor =
        scroller && GemiBoost.Utils?.captureScrollAnchor
          ? GemiBoost.Utils.captureScrollAnchor(scroller)
          : null;

      const usedPathsLower = new Set();
      const normRootMd = GemiBoost.Zip?.normalizePath ? GemiBoost.Zip.normalizePath(mdFilename) : mdFilename;
      usedPathsLower.add(normRootMd.toLowerCase());
      const resolvedAssetDir = normalizeAssetDir(assetDir);

      const encoder = new TextEncoder();
      let totalBundledBytes = encoder.encode(markdown).byteLength;
      const zipEntries = [];
      const results = new Map();
      const canvasCache = new Map();
      let permissionSkippedCount = 0;
      let completedCount = 0;
      let downloadedBytes = 0;
      let lastProgressAt = 0;
      let progressTimer = null;

      const clearProgressTimer = () => {
        if (progressTimer !== null) {
          clearTimeout(progressTimer);
          progressTimer = null;
        }
      };

      const emitProgressNow = () => {
        clearProgressTimer();
        if (isAborted()) return;
        lastProgressAt = Date.now();
        if (typeof onProgress === 'function') {
          try {
            onProgress(completedCount, activeTasks.length, downloadedBytes);
          } catch (e) {}
        }
      };

      const reportProgress = (immediate = true) => {
        if (typeof onProgress !== 'function') return;
        if (immediate) {
          emitProgressNow();
          return;
        }
        const elapsed = Date.now() - lastProgressAt;
        if (elapsed >= PROGRESS_THROTTLE_MS) {
          emitProgressNow();
        } else if (progressTimer === null) {
          progressTimer = setTimeout(() => {
            progressTimer = null;
            if (!isAborted()) {
              emitProgressNow();
            }
          }, Math.max(0, PROGRESS_THROTTLE_MS - elapsed));
        }
      };

      const addDownloadedBytes = (delta) => {
        if (!Number.isFinite(delta) || delta <= 0) return;
        downloadedBytes += delta;
        reportProgress(false);
      };

      const commitEntry = (zipPath, dataBytes, order = 0) => {
        const size = typeof dataBytes === 'string' ? encoder.encode(dataBytes).byteLength : dataBytes.byteLength;
        if (size > MAX_SINGLE_ASSET_BYTES || totalBundledBytes + size > MAX_TOTAL_ZIP_BYTES) {
          return false;
        }
        totalBundledBytes += size;
        zipEntries.push({ path: zipPath, data: dataBytes, _order: order });
        return true;
      };

      const hasGoogleImages = activeTasks.some((t) => t.kind === 'image' && isGoogleImageUrl(t.rawUrl));
      const hasImagePermission = hasGoogleImages ? await checkImagePermission() : false;
      if (isAborted()) {
        return makeAbortedResult();
      }
      const streamClient = hasGoogleImages && hasImagePermission ? createAssetStreamClient() : null;
      const abortCtrl = new AbortController();

      const imageTasks = activeTasks.filter((t) => t.kind === 'image');
      for (const t of imageTasks) {
        const seqKey = t.origin === 'user' ? 'user_img' : 'img';
        t.seq = collector.nextTurnSeq(t.turnIndex || 1, seqKey);
      }
      const mediaTasks = activeTasks.filter((t) => t.kind === 'video' || t.kind === 'audio');
      for (const t of mediaTasks) {
        const seqKey = t.origin === 'user' ? `user_${t.kind}` : t.kind;
        t.seq = collector.nextTurnSeq(t.turnIndex || 1, seqKey);
      }
      const fileTasks = activeTasks.filter((t) => t.kind === 'file');
      const directFileTasks = [];
      const captureFileTasks = [];
      fileTasks.forEach((t, idx) => {
        t._fileIndex = idx;
        if (t.rawUrl && isAllowedDownloadHost(t.rawUrl)) {
          t.sourceUrl = t.rawUrl;
          t._domName = t.fileName || '';
          directFileTasks.push(t);
        } else {
          captureFileTasks.push(t);
        }
      });
      const canvasTasks = activeTasks.filter((t) => t.kind === 'canvas');

      const queuedMediaTasks = [];
      for (const task of mediaTasks) {
        const defaultExt = task.kind === 'audio' ? '.mp3' : '.mp4';
        const seqKey = task.origin === 'user' ? `user_${task.kind}` : task.kind;
        const seq = task.seq || collector.nextTurnSeq(task.turnIndex || 1, seqKey);
        const fallbackName = `turn${pad2(task.turnIndex || 1)}_${seqKey}${pad2(seq)}${defaultExt}`;
        task._fallbackName = fallbackName;
        if (!task.rawUrl) {
          results.set(task.id, {
            status: 'failed',
            reason: 'missing_url',
            displayName: task.origin === 'user' ? (task.fileName || fallbackName) : fallbackName
          });
          completedCount++;
          continue;
        }
        task.sourceUrl = task.rawUrl;
        queuedMediaTasks.push(task);
      }

      const largeQueue = createAsyncWorkQueue([...queuedMediaTasks, ...directFileTasks]);
      if (captureFileTasks.length === 0) {
        largeQueue.finish();
      }

      const abortPoll = setInterval(() => {
        if (isAborted()) {
          clearProgressTimer();
          largeQueue.abort();
          try { abortCtrl.abort(); } catch (e) {}
          streamClient?.disconnect();
        }
      }, 150);

      const onExternalAbort = () => {
        clearProgressTimer();
        largeQueue.abort();
        try { abortCtrl.abort(); } catch (e) {}
        streamClient?.disconnect();
      };
      if (signal) {
        if (signal.aborted) {
          onExternalAbort();
        } else {
          signal.addEventListener('abort', onExternalAbort, { once: true });
        }
      }

      let captureUrlsMs = 0;
      let fetchAssetsMs = 0;
      let canvasMs = 0;

      const inFlightFetchMap = new Map();

      const coalescedFetch = (url, fetcherFn) => {
        if (inFlightFetchMap.has(url)) {
          return inFlightFetchMap.get(url);
        }
        const promise = Promise.resolve()
          .then(fetcherFn)
          .catch((err) => {
            inFlightFetchMap.delete(url);
            throw err;
          });
        inFlightFetchMap.set(url, promise);
        return promise;
      };

      const fetchImageTask = async (task) => {
        if (isAborted()) return;
        try {
          if (!isSupportedImageSrc(task.rawUrl)) {
            results.set(task.id, { status: 'failed', reason: 'unsupported_url' });
            return;
          }
          if (isGoogleImageUrl(task.rawUrl) && !hasImagePermission) {
            permissionSkippedCount++;
            results.set(task.id, { status: 'failed', reason: 'permission_required' });
            return;
          }

          const fullResUrl = toFullResGoogleImageUrl(task.rawUrl, collector.accountIndex);
          const candidates = fullResUrl && fullResUrl !== task.rawUrl
            ? [fullResUrl, task.rawUrl]
            : [task.rawUrl];

          let fetched = null;
          let lastFailureReason = '';
          for (const url of candidates) {
            if (isAborted()) return;
            if (isGoogleImageUrl(url)) {
              if (!streamClient) continue;
              try {
                fetched = await coalescedFetch(url, async () => {
                  const res = await streamClient.fetchBytes(url, MAX_SINGLE_ASSET_BYTES, addDownloadedBytes);
                  return { ...res, resolvedUrl: url };
                });
                break;
              } catch (proxyErr) {
                if (proxyErr?.message === 'permission_required') {
                  permissionSkippedCount++;
                  results.set(task.id, { status: 'failed', reason: 'permission_required' });
                  return;
                }
                if (proxyErr?.message) {
                  lastFailureReason = proxyErr.message;
                }
              }
            } else {
              try {
                fetched = await coalescedFetch(url, async () => {
                  const res = await fetchInPageBytes(url, {
                    maxBytes: MAX_SINGLE_ASSET_BYTES,
                    signal: abortCtrl.signal,
                    allowHtml: false,
                    validateHost: false,
                    onBytesDelta: addDownloadedBytes
                  });
                  return { ...res, resolvedUrl: url };
                });
                break;
              } catch (localErr) {
                if (localErr?.message) {
                  lastFailureReason = localErr.message;
                }
              }
            }
          }

          if (!fetched) {
            results.set(task.id, { status: 'failed', reason: lastFailureReason || 'fetch_failed' });
            return;
          }
          task._fetched = fetched;
        } finally {
          completedCount++;
          reportProgress(true);
        }
      };

      const fetchLargeTask = async (task) => {
        if (isAborted()) return;
        const displayHint = task.origin === 'user'
          ? (task.fileName || task._fallbackName || task.kind)
          : (task._domName || task._fallbackName || task.fileName || task.kind);
        try {
          const parsedDom = task.kind === 'file' ? splitBaseAndExt(displayHint, '') : { ext: '' };
          const allowHtml = task.kind === 'file' && (parsedDom.ext === '.html' || parsedDom.ext === '.htm');
          const fetched = await coalescedFetch(task.sourceUrl, async () => {
            const res = await fetchInPageBytes(task.sourceUrl, {
              maxBytes: MAX_SINGLE_ASSET_BYTES,
              signal: abortCtrl.signal,
              allowHtml,
              validateHost: true,
              onBytesDelta: addDownloadedBytes
            });
            return { ...res, resolvedUrl: task.sourceUrl };
          });
          task._fetched = fetched;
        } catch (err) {
          results.set(task.id, {
            status: 'failed',
            reason: err?.message || 'fetch_failed',
            displayName: displayHint
          });
        } finally {
          completedCount++;
          reportProgress(true);
        }
      };

      const runPool = (items, concurrency, workerFn) => {
        if (items.length === 0) return Promise.resolve();
        let cursor = 0;
        const count = Math.min(concurrency, items.length);
        return Promise.all(
          Array.from({ length: count }, async () => {
            while (!isAborted()) {
              const idx = cursor++;
              if (idx >= items.length) break;
              await workerFn(items[idx]);
            }
          })
        );
      };

      const runDynamicPool = (queue, maxConcurrency, workerFn) => {
        if (maxConcurrency <= 0) return Promise.resolve();
        return Promise.all(
          Array.from({ length: maxConcurrency }, async () => {
            while (!isAborted()) {
              const item = await queue.next();
              if (!item) break;
              await workerFn(item);
            }
          })
        );
      };

      // Dual-track orchestration:
      // - Track 1 (UI serial queue): Stage A (<generated-file> capture, pushing URLs into largeQueue immediately) -> Stage C (Canvases)
      // - Track 2 (Network concurrent pools): images (5) + largeQueue videos/audio/files (4), starting at t=0ms
      const runUiTrack = async () => {
        const captureStart = performance.now();
        try {
          for (let i = 0; i < captureFileTasks.length; i++) {
            if (isAborted()) break;
            const task = captureFileTasks[i];
            const domName = task.fileName || extractGeneratedFileName(task.element) || `generated_file_${(task._fileIndex || 0) + 1}`;
            task._domName = domName;
            try {
              const clickTarget =
                task.element?.querySelector?.('.chip-lr.clickable, button, [role="button"]') ||
                task.element;

              if (!clickTarget || !clickTarget.isConnected) {
                results.set(task.id, { status: 'failed', reason: 'detached', displayName: domName });
                completedCount++;
                reportProgress(true);
                continue;
              }

              if (typeof clickTarget.scrollIntoView === 'function') {
                clickTarget.scrollIntoView({ block: 'center', behavior: 'instant' });
              }

              const capRes = await captureViaInterceptor(
                'window_open',
                () => clickTarget.click(),
                { timeoutMs: CANVAS_WAIT_TIMEOUT_MS, isAborted }
              );

              if (isAborted()) break;
              const downloadUrl = capRes?.url || '';
              if (!downloadUrl) {
                results.set(task.id, { status: 'failed', reason: 'no_url', displayName: domName });
                completedCount++;
                reportProgress(true);
                continue;
              }
              task.sourceUrl = downloadUrl;
              largeQueue.push(task);
            } catch (err) {
              results.set(task.id, { status: 'failed', reason: err?.message || 'capture_failed', displayName: domName });
              completedCount++;
              reportProgress(true);
            }

            if (i + 1 < captureFileTasks.length && !isAborted()) {
              await GemiBoost.Utils.sleep(FILE_CAPTURE_DELAY_MS);
            }
          }
        } finally {
          captureUrlsMs = captureFileTasks.length > 0 ? Math.round(performance.now() - captureStart) : 0;
          largeQueue.finish();
        }

        const canvasStart = performance.now();
        // Process already-expanded inline Canvases before collapsed chips so earlier turns hit canvasCache
        const indexedCanvases = canvasTasks.map((task, idx) => ({
          task,
          origIdx: idx,
          hasInline: Boolean(task.element?.querySelector?.('inline-preview'))
        }));
        const orderedCanvases = [
          ...indexedCanvases.filter((entry) => entry.hasInline),
          ...indexedCanvases.filter((entry) => !entry.hasInline)
        ];

        for (let i = 0; i < orderedCanvases.length; i++) {
          if (isAborted()) break;
          const { task, origIdx } = orderedCanvases[i];
          const chipEl = task.element;
          const meta = parseMetadataKeyFromJslog(chipEl);
          const cardText = extractCanvasLabel(chipEl);
          const fallbackCanvasName = task.fileName || meta.fileName || cardText || `canvas_${origIdx + 1}`;
          const cacheKey = meta.artifactId ? `${meta.artifactId}::${meta.fileName || cardText}` : '';

          try {
            if (cacheKey && canvasCache.has(cacheKey)) {
              const cached = canvasCache.get(cacheKey);
              if (cached.entry && task.id < cached.entry._order) {
                cached.entry._order = task.id;
              }
              results.set(task.id, {
                status: 'ok',
                zipPath: cached.zipPath,
                displayName: cached.displayName,
                canvasKind: cached.canvasKind
              });
              continue;
            }

            if (!chipEl || !chipEl.isConnected) {
              results.set(task.id, { status: 'failed', reason: 'detached', displayName: fallbackCanvasName });
              continue;
            }

            const exportCodeViaButton = async (exportBtn) => {
              exportBtn.click();
              const menuItem = await waitUntil(() => findVisibleDownloadMenuItem(), 2000, isAborted, 50);
              if (!menuItem) {
                await dismissOverlayMenu(isAborted);
                throw new Error('download_menu_missing');
              }
              const capRes = await captureViaInterceptor(
                'blob_click',
                () => menuItem.click(),
                { timeoutMs: CANVAS_WAIT_TIMEOUT_MS, isAborted }
              );
              await dismissOverlayMenu(isAborted);
              const bytes = capRes?.buffer ? new Uint8Array(capRes.buffer) : new Uint8Array(0);
              if (bytes.byteLength === 0) {
                throw new Error('empty_canvas_blob');
              }
              return {
                bytes,
                fileName: capRes.filename || meta.fileName || fallbackCanvasName
              };
            };

            const saveCanvasResult = (rawFileName, data, defaultExt, canvasKindOverride = '') => {
              const parsed = splitBaseAndExt(rawFileName, '');
              const targetName = parsed.ext ? rawFileName : `${rawFileName}${defaultExt}`;
              const zipPath = allocateUniqueZipPath(resolvedAssetDir, targetName, `canvas_${origIdx + 1}`, defaultExt, usedPathsLower);
              const dataBytes = typeof data === 'string' ? encoder.encode(data) : data;
              addDownloadedBytes(dataBytes.byteLength);
              if (!commitEntry(zipPath, dataBytes, task.id)) {
                results.set(task.id, { status: 'failed', reason: 'size_limit', displayName: targetName });
                return;
              }
              const displayName = zipPath.split('/').pop();
              const canvasKind = canvasKindOverride || (defaultExt === '.md' ? 'md' : 'html');
              if (cacheKey) {
                canvasCache.set(cacheKey, {
                  zipPath,
                  displayName,
                  canvasKind,
                  entry: zipEntries[zipEntries.length - 1]
                });
              }
              results.set(task.id, {
                status: 'ok',
                zipPath,
                displayName,
                canvasKind
              });
            };

            // Branch A: Check already-visible inline preview inside chipEl BEFORE clicking Open
            const inlinePreviewEl = chipEl.querySelector('inline-preview');
            if (inlinePreviewEl && typeof inlinePreviewEl.scrollIntoView === 'function') {
              inlinePreviewEl.scrollIntoView({ block: 'center', behavior: 'instant' });
            }

            let opened = detectInlineCanvasContext(chipEl);
            let openedByScript = false;

            if (!opened && inlinePreviewEl && isElementVisible(inlinePreviewEl)) {
              opened = await waitForCanvasOpened(chipEl, CANVAS_WAIT_TIMEOUT_MS, isAborted);
            }

            // Branch B: Collapsed chip -> click Open and await either in-chip <inline-preview> OR external side panel
            if (!opened) {
              await closeExistingSidePanel(isAborted);
              if (isAborted()) break;

              const openBtn = findCollapsedOpenButton(chipEl);
              if (!openBtn || !openBtn.isConnected) {
                results.set(task.id, { status: 'failed', reason: 'open_button_missing', displayName: fallbackCanvasName });
                continue;
              }

              if (typeof openBtn.scrollIntoView === 'function') {
                openBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
              }
              openBtn.click();
              openedByScript = true;

              opened = await waitForCanvasOpened(chipEl, CANVAS_WAIT_TIMEOUT_MS, isAborted);
              if (isAborted()) break;
              if (!opened) {
                results.set(task.id, { status: 'failed', reason: 'panel_timeout', displayName: fallbackCanvasName });
                continue;
              }
            }

            try {
              const rawPm = opened.proseMirror || opened.root?.querySelector?.('immersive-editor .ProseMirror, .ProseMirror');
              const proseMirror = isProseMirrorReady(rawPm) ? rawPm : null;

              if (proseMirror) {
                const rawMd = GemiBoost.Markdown.elementToMarkdown(proseMirror, {
                  includeThinking: false,
                  assetCollector: null
                });
                saveCanvasResult(fallbackCanvasName, rawMd, '.md', 'md');
              } else if (opened.exportBtn) {
                const codeRes = await exportCodeViaButton(opened.exportBtn);
                saveCanvasResult(codeRes.fileName, codeRes.bytes, '.html', 'html');
              } else {
                results.set(task.id, { status: 'failed', reason: 'panel_timeout', displayName: fallbackCanvasName });
              }
            } finally {
              if (openedByScript && !isAborted()) {
                await dismissOverlayMenu(isAborted);
                await closeOpenedCanvas(opened, chipEl, isAborted);
              }
            }
          } catch (err) {
            results.set(task.id, {
              status: 'failed',
              reason: err?.message || 'canvas_error',
              displayName: fallbackCanvasName
            });
          } finally {
            completedCount++;
            reportProgress(true);
          }
        }
        canvasMs = canvasTasks.length > 0 ? Math.round(performance.now() - canvasStart) : 0;
      };

      const runNetworkTrack = async () => {
        const potentialLargeCount = queuedMediaTasks.length + fileTasks.length;
        if (imageTasks.length === 0 && potentialLargeCount === 0) return;
        const fetchStart = performance.now();
        const largeSlots = Math.min(MAX_LARGE_FILE_CONCURRENCY, potentialLargeCount);
        await Promise.all([
          runPool(imageTasks, MAX_IMAGE_CONCURRENCY, fetchImageTask),
          runDynamicPool(largeQueue, largeSlots, fetchLargeTask)
        ]);
        fetchAssetsMs = Math.round(performance.now() - fetchStart);
      };

      try {
        emitProgressNow();
        await Promise.all([runUiTrack(), runNetworkTrack()]);

        // Commit fetched assets in deterministic DOM order and reuse zipPath for identical resolved URLs
        const committedByKey = new Map();
        const downloadableTasks = [...imageTasks, ...mediaTasks, ...fileTasks].sort((a, b) => a.id - b.id);
        for (const task of downloadableTasks) {
          if (isAborted()) break;
          if (!task._fetched || results.has(task.id)) {
            task._fetched = null;
            continue;
          }
          const fetched = task._fetched;
          task._fetched = null;

          const dedupeKey = `${task.kind}::${fetched.resolvedUrl}`;
          if (committedByKey.has(dedupeKey)) {
            const reused = committedByKey.get(dedupeKey);
            results.set(task.id, {
              status: 'ok',
              zipPath: reused.zipPath,
              displayName: reused.displayName
            });
            continue;
          }

          let zipPath = '';
          let fallbackDisplay = '';
          if (task.kind === 'image') {
            const ext = extFromMime(fetched.contentType, extFromUrl(task.rawUrl) || '.png');
            const seqKey = task.origin === 'user' ? 'user_img' : 'img';
            const seq = task.seq || collector.nextTurnSeq(task.turnIndex || 1, seqKey);
            const baseName = `turn${pad2(task.turnIndex || 1)}_${seqKey}${pad2(seq)}`;
            zipPath = allocateUniqueZipPath(resolvedAssetDir, `${baseName}${ext}`, baseName, ext, usedPathsLower);
            fallbackDisplay = zipPath.split('/').pop();
          } else if (task.kind === 'video' || task.kind === 'audio') {
            const defaultExt = task.kind === 'audio' ? '.mp3' : '.mp4';
            const seqKey = task.origin === 'user' ? `user_${task.kind}` : task.kind;
            const seq = task.seq || collector.nextTurnSeq(task.turnIndex || 1, seqKey);
            const baseName = `turn${pad2(task.turnIndex || 1)}_${seqKey}${pad2(seq)}`;
            const ext = extFromMime(fetched.contentType, extFromUrl(task.sourceUrl) || defaultExt);
            zipPath = allocateUniqueZipPath(resolvedAssetDir, `${baseName}${ext}`, baseName, ext, usedPathsLower);
            fallbackDisplay = task.origin === 'user'
              ? (task.fileName || task._fallbackName || zipPath.split('/').pop())
              : (task._fallbackName || zipPath.split('/').pop());
          } else {
            const fallbackBasePrefix = task.origin === 'user' ? 'user_file' : 'generated_file';
            const domName = task._domName || `${fallbackBasePrefix}_${(task._fileIndex || 0) + 1}`;
            const parsedDom = splitBaseAndExt(domName, '');
            let finalName = domName;
            if (!parsedDom.ext) {
              const inferredExt = extFromMime(fetched.contentType, extFromUrl(task.sourceUrl) || '.bin');
              finalName = `${domName}${inferredExt}`;
            }
            zipPath = allocateUniqueZipPath(resolvedAssetDir, finalName, `file_${(task._fileIndex || 0) + 1}`, '.bin', usedPathsLower);
            fallbackDisplay = finalName;
          }

          if (!commitEntry(zipPath, fetched.bytes, task.id)) {
            results.set(task.id, { status: 'failed', reason: 'size_limit', displayName: fallbackDisplay });
            continue;
          }
          const displayName = zipPath.split('/').pop();
          committedByKey.set(dedupeKey, { zipPath, displayName });
          results.set(task.id, {
            status: 'ok',
            zipPath,
            displayName
          });
        }
      } finally {
        clearInterval(abortPoll);
        clearProgressTimer();
        signal?.removeEventListener?.('abort', onExternalAbort);
        largeQueue.abort();
        try { abortCtrl.abort(); } catch (e) {}
        streamClient?.disconnect();

        if (!isAborted() && (captureFileTasks.length > 0 || canvasTasks.length > 0)) {
          await dismissOverlayMenu(isAborted);
          if (scroller && scrollAnchor && GemiBoost.Utils?.restoreScrollAnchor) {
            GemiBoost.Utils.restoreScrollAnchor(scroller, scrollAnchor);
          }
        }
      }

      if (isAborted()) {
        return makeAbortedResult();
      }

      let finalMarkdown = markdown;
      for (const task of activeTasks) {
        const res = results.get(task.id) || { status: 'failed', reason: 'skipped' };
        const replacement = formatAssetReplacement(task, res, !!task.inTableCell, { profile });
        if (!task.inTableCell && typeof replacement === 'string' && replacement.startsWith('> ')) {
          finalMarkdown = replacePlaceholderAsBlock(finalMarkdown, task.placeholder, replacement);
        } else {
          finalMarkdown = finalMarkdown.split(task.placeholder).join(replacement);
        }
      }

      const orderedEntries = zipEntries
        .slice()
        .sort((a, b) => a._order - b._order)
        .map(({ path, data }) => ({ path, data }));

      return {
        aborted: false,
        markdown: finalMarkdown,
        zipEntries: orderedEntries,
        hasExternalAssets: orderedEntries.length > 0,
        permissionSkippedCount,
        timings: { captureUrlsMs, canvasMs, fetchAssetsMs }
      };
    }
  };
})();
