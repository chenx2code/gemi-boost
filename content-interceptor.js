// content-interceptor.js
// Runs in the page MAIN world at document_start to passively capture image URL-to-filename mappings
// and user-uploaded file download URLs from Gemini's batchexecute / StreamGenerate responses and local File object URLs, plus on-demand account lookup.

(() => {
  if (window.__gemiBoostInterceptorInstalled) return;
  window.__gemiBoostInterceptorInstalled = true;

  const MAX_STORED_ENTRIES = 1000;
  const GOOGLE_IMAGE_HOST_HINT = 'lh3.googleusercontent.com';
  const USER_FILE_DOWNLOAD_PREFIX = 'https://contribution.usercontent.google.com/download';
  const canonicalEntries = new Map();
  const lookupMap = new Map();
  const normalizedRefCount = new Map();
  const userFileEntries = new Map();
  const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|webp|bmp|svg|ico|tiff?|heic|heif|avif|jfif|dng|raw|psd)$/i;
  const ACCOUNT_EMAIL_RE = /^([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/;
  const OPAQUE_ID_RE = /^(?:rc|c|r)_[a-zA-Z0-9_-]{4,}$/;
  const CONVERSATION_ID_RE = /^c_([a-zA-Z0-9]{12,32})$/;
  const RESPONSE_ID_RE = /^r_[a-zA-Z0-9]+$/;

  function getUrlAccountIndex(pathname, search) {
    try {
      const p = typeof pathname === 'string' ? pathname : '';
      const pathMatch = p.match(/^\/u\/(\d+)(?:\/|$)/);
      if (pathMatch) {
        return pathMatch[1];
      }
      const s = typeof search === 'string' ? search : '';
      if (s) {
        const authuser = new URLSearchParams(s).get('authuser');
        if (authuser && /^\d+$/.test(authuser.trim())) {
          return authuser.trim();
        }
      }
    } catch (e) {}
    return null;
  }

  const initialAccountIndex = getUrlAccountIndex(
    typeof window.location !== 'undefined' ? window.location.pathname : '',
    typeof window.location !== 'undefined' ? window.location.search : ''
  );

  function getWizAccountEmail() {
    try {
      const wiz = window.WIZ_global_data;
      const raw = wiz && typeof wiz.oPEP7c === 'string' ? wiz.oPEP7c.trim() : '';
      if (!raw || IMAGE_EXT_RE.test(raw)) return '';
      const match = raw.match(ACCOUNT_EMAIL_RE);
      return match ? match[1] : '';
    } catch (e) {
      return '';
    }
  }

  function emitPageAccount() {
    const email = getWizAccountEmail();
    try {
      window.postMessage(
        {
          source: 'gemiboost-main',
          type: 'PAGE_ACCOUNT',
          email,
          accountIndex: initialAccountIndex
        },
        window.location.origin
      );
    } catch (e) {}
  }

  function isPlaceholderText(trimmedLower) {
    return (
      !trimmedLower ||
      trimmedLower === 'uploaded image preview' ||
      trimmedLower === 'uploaded image' ||
      trimmedLower === 'image preview' ||
      trimmedLower === 'preview image' ||
      trimmedLower === 'preview' ||
      trimmedLower === 'image' ||
      trimmedLower === '[image]' ||
      trimmedLower === '图片' ||
      trimmedLower === '上传的图片预览' ||
      trimmedLower === '上传的图片' ||
      trimmedLower === '图片预览' ||
      trimmedLower.includes('in a lightbox') ||
      trimmedLower.startsWith('show the uploaded image') ||
      trimmedLower.startsWith('open image') ||
      trimmedLower.startsWith('view image') ||
      trimmedLower.startsWith('remove image') ||
      trimmedLower.startsWith('delete image')
    );
  }

  // Strip query strings, hash fragments, and trailing Google FIFE size/option suffixes (e.g. =s1024-rj)
  function normalizeImageUrl(url) {
    if (!url || typeof url !== 'string') return '';
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;
    return url.split('#')[0].split('?')[0].replace(/=[^/]+$/, '');
  }

  function isTargetRpcUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return (
      url.includes('/_/BardChatUi/data/batchexecute') ||
      url.includes('/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate')
    );
  }

  function isValidImageUrl(val) {
    return (
      typeof val === 'string' &&
      val.startsWith('https://lh3.googleusercontent.com/') &&
      !val.startsWith('https://lh3.googleusercontent.com/a/') &&
      !val.startsWith('https://lh3.googleusercontent.com/a-/')
    );
  }

  function isValidUserFileDownloadUrl(val) {
    if (typeof val !== 'string') return false;
    if (!val.startsWith(USER_FILE_DOWNLOAD_PREFIX)) return false;
    try {
      const u = new URL(val);
      return (
        u.protocol === 'https:' &&
        u.hostname === 'contribution.usercontent.google.com' &&
        u.pathname === '/download' &&
        Boolean(u.searchParams.get('c'))
      );
    } catch (e) {
      return false;
    }
  }

  function extractChatIdFromPath(pathname) {
    if (typeof pathname !== 'string' || !pathname) return '';
    const appMatch = pathname.match(/^(?:\/u\/\d+)?\/app\/([a-zA-Z0-9_-]+)(?:[/?#]|$)/);
    if (appMatch) return appMatch[1];
    const gemMatch = pathname.match(/^(?:\/u\/\d+)?\/gem\/[a-zA-Z0-9_-]+\/([a-zA-Z0-9_-]+)(?:[/?#]|$)/);
    return gemMatch ? gemMatch[1] : '';
  }

  function extractChatIdFromReqUrl(reqUrl) {
    if (typeof reqUrl === 'string' && reqUrl) {
      try {
        const parsed = new URL(reqUrl, window.location.origin);
        const sourcePath = parsed.searchParams.get('source-path');
        const sourceChatId = extractChatIdFromPath(sourcePath);
        if (sourceChatId) return sourceChatId;
      } catch (e) {}
    }
    try {
      return extractChatIdFromPath(window.location.pathname || '');
    } catch (e) {
      return '';
    }
  }

  // Extract authoritative chatId from parsed RPC payload (preferring paired ["c_<id>", "r_<id>"] turn tuples)
  function extractChatIdFromRpcPayload(node, maxDepth = 16) {
    let fallbackId = '';
    const walk = (cur, depth) => {
      if (!cur || typeof cur !== 'object' || depth > maxDepth) return '';
      if (Array.isArray(cur)) {
        if (
          cur.length >= 2 &&
          typeof cur[0] === 'string' &&
          typeof cur[1] === 'string' &&
          RESPONSE_ID_RE.test(cur[1])
        ) {
          const pairedMatch = cur[0].match(CONVERSATION_ID_RE);
          if (pairedMatch) return pairedMatch[1];
        }
        for (let i = 0; i < cur.length; i++) {
          const item = cur[i];
          if (typeof item === 'string') {
            if (!fallbackId) {
              const m = item.match(CONVERSATION_ID_RE);
              if (m) fallbackId = m[1];
            }
          } else if (item && typeof item === 'object') {
            const paired = walk(item, depth + 1);
            if (paired) return paired;
          }
        }
        return '';
      }

      const values = Object.values(cur);
      for (let i = 0; i < values.length; i++) {
        const val = values[i];
        if (typeof val === 'string') {
          if (!fallbackId) {
            const m = val.match(CONVERSATION_ID_RE);
            if (m) fallbackId = m[1];
          }
        } else if (val && typeof val === 'object') {
          const paired = walk(val, depth + 1);
          if (paired) return paired;
        }
      }
      return '';
    };
    return walk(node, 0) || fallbackId;
  }

  function isValidFilename(val) {
    if (typeof val !== 'string') return false;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 260) return false;
    if (/^https?:\/\//i.test(trimmed)) return false;
    if (trimmed.startsWith('$')) return false;
    if (/[\\\/\r\n\x00]/.test(trimmed)) return false;
    if (OPAQUE_ID_RE.test(trimmed)) return false;
    if (isPlaceholderText(trimmed.toLowerCase())) return false;
    return true;
  }

  function isValidRpcImageFilename(val) {
    if (!isValidFilename(val)) return false;
    const trimmed = val.trim();
    return IMAGE_EXT_RE.test(trimmed);
  }

  function extractUserFileNameFromUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      const raw = u.searchParams.get('filename');
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed && trimmed.length <= 260 && !/[\\\/\r\n\x00]/.test(trimmed)) {
          return trimmed;
        }
      }
    } catch (e) {}
    return '';
  }

  // Recursively locate [..., fileName, imageUrl, ...] pairs in parsed Gemini RPC payloads
  function extractImageEntries(node, out, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 35) return;

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const cur = node[i];
        if (cur && typeof cur === 'object') {
          extractImageEntries(cur, out, depth + 1);
        } else if (i > 0 && isValidImageUrl(cur) && isValidRpcImageFilename(node[i - 1])) {
          out.push({ url: cur, fileName: node[i - 1].trim() });
        }
      }
      return;
    }

    const values = Object.values(node);
    for (let i = 0; i < values.length; i++) {
      const val = values[i];
      if (val && typeof val === 'object') {
        extractImageEntries(val, out, depth + 1);
      }
    }
  }

  // Recursively locate user-uploaded file download URLs in parsed Gemini RPC payloads
  function extractUserFileEntries(node, out, chatId, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 35) return;

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const cur = node[i];
        if (cur && typeof cur === 'object') {
          extractUserFileEntries(cur, out, chatId, depth + 1);
        } else if (isValidUserFileDownloadUrl(cur)) {
          let fileName = extractUserFileNameFromUrl(cur);
          if (!fileName && i > 0 && isValidFilename(node[i - 1])) {
            fileName = node[i - 1].trim();
          } else if (!fileName && i + 1 < node.length && isValidFilename(node[i + 1])) {
            fileName = node[i + 1].trim();
          }
          out.push({ url: cur, fileName, chatId: chatId || '' });
        }
      }
      return;
    }

    const values = Object.values(node);
    for (let i = 0; i < values.length; i++) {
      const val = values[i];
      if (val && typeof val === 'object') {
        extractUserFileEntries(val, out, chatId, depth + 1);
      }
    }
  }

  function collectFromRpcNode(node, imageOut, fileOut, chatId, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 12) return;

    if (Array.isArray(node)) {
      if (node[0] === 'wrb.fr' && typeof node[2] === 'string') {
        const hasImg = node[2].includes(GOOGLE_IMAGE_HOST_HINT);
        const hasFile = node[2].includes(USER_FILE_DOWNLOAD_PREFIX);
        if (hasImg || hasFile) {
          try {
            const inner = JSON.parse(node[2]);
            if (hasImg) extractImageEntries(inner, imageOut, 0);
            if (hasFile) {
              const payloadChatId = extractChatIdFromRpcPayload(inner) || chatId;
              extractUserFileEntries(inner, fileOut, payloadChatId, 0);
            }
          } catch (e) {}
        }
      }

      for (let i = 0; i < node.length; i++) {
        const child = node[i];
        if (child && typeof child === 'object') {
          collectFromRpcNode(child, imageOut, fileOut, chatId, depth + 1);
        }
      }
    }
  }

  function incrementNormalizedRef(normalized) {
    if (!normalized) return;
    normalizedRefCount.set(normalized, (normalizedRefCount.get(normalized) || 0) + 1);
  }

  function decrementNormalizedRef(normalized) {
    if (!normalized) return;
    const nextCount = (normalizedRefCount.get(normalized) || 0) - 1;
    if (nextCount <= 0) {
      normalizedRefCount.delete(normalized);
      if (!canonicalEntries.has(normalized)) {
        lookupMap.delete(normalized);
      }
    } else {
      normalizedRefCount.set(normalized, nextCount);
    }
  }

  function recordEntries(entries) {
    if (!entries || entries.length === 0) return;

    const freshEntries = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || !entry.url || !entry.fileName) continue;

      const normalized = normalizeImageUrl(entry.url);
      if (lookupMap.get(entry.url) === entry.fileName && (!normalized || lookupMap.get(normalized) === entry.fileName)) {
        continue;
      }

      const isNewCanonical = !canonicalEntries.has(entry.url);
      if (isNewCanonical && canonicalEntries.size >= MAX_STORED_ENTRIES) {
        const oldestKey = canonicalEntries.keys().next().value;
        if (oldestKey) {
          canonicalEntries.delete(oldestKey);
          if (!normalizedRefCount.has(oldestKey)) {
            lookupMap.delete(oldestKey);
          }
          decrementNormalizedRef(normalizeImageUrl(oldestKey));
        }
      }

      canonicalEntries.set(entry.url, entry.fileName);
      if (isNewCanonical) {
        incrementNormalizedRef(normalized);
      }
      lookupMap.set(entry.url, entry.fileName);
      if (normalized) {
        lookupMap.set(normalized, entry.fileName);
      }
      freshEntries.push({ url: entry.url, fileName: entry.fileName });
    }

    if (freshEntries.length > 0) {
      try {
        window.postMessage(
          {
            source: 'gemiboost-main',
            type: 'IMAGE_FILENAMES',
            entries: freshEntries
          },
          window.location.origin
        );
      } catch (e) {}
    }
  }

  function recordUserFileEntries(entries) {
    if (!entries || entries.length === 0) return;

    const freshFileEntries = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || !entry.url) continue;

      const cleanName = typeof entry.fileName === 'string' ? entry.fileName.trim() : '';
      const cleanChatId = typeof entry.chatId === 'string' ? entry.chatId : '';
      const existing = userFileEntries.get(entry.url);

      if (
        existing &&
        existing.fileName === cleanName &&
        (existing.chatId === cleanChatId || !cleanChatId)
      ) {
        continue;
      }

      if (!existing && userFileEntries.size >= MAX_STORED_ENTRIES) {
        const oldestKey = userFileEntries.keys().next().value;
        if (oldestKey) {
          userFileEntries.delete(oldestKey);
        }
      }

      const nextEntry = {
        url: entry.url,
        fileName: cleanName || existing?.fileName || '',
        chatId: cleanChatId || existing?.chatId || ''
      };
      userFileEntries.set(entry.url, nextEntry);
      freshFileEntries.push(nextEntry);
    }

    if (freshFileEntries.length > 0) {
      try {
        window.postMessage(
          {
            source: 'gemiboost-main',
            type: 'USER_FILE_URLS',
            entries: freshFileEntries
          },
          window.location.origin
        );
      } catch (e) {}
    }
  }

  function processRpcText(text, reqUrl = '') {
    if (!text || typeof text !== 'string') return;
    const hasGoogleImg = text.includes(GOOGLE_IMAGE_HOST_HINT);
    const hasContribFile = text.includes(USER_FILE_DOWNLOAD_PREFIX);
    if (!hasGoogleImg && !hasContribFile) return;

    const chatId = hasContribFile ? extractChatIdFromReqUrl(reqUrl) : '';
    const collectedImages = [];
    const collectedFiles = [];
    let parsedAnyLine = false;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || (line[0] !== '[' && line[0] !== '{')) continue;
      const lineHasImg = line.includes(GOOGLE_IMAGE_HOST_HINT);
      const lineHasFile = line.includes(USER_FILE_DOWNLOAD_PREFIX);
      if (!lineHasImg && !lineHasFile) continue;

      try {
        const parsed = JSON.parse(line);
        parsedAnyLine = true;
        collectFromRpcNode(parsed, collectedImages, collectedFiles, chatId, 0);
        if (lineHasImg) extractImageEntries(parsed, collectedImages, 0);
        if (lineHasFile) {
          const payloadChatId = extractChatIdFromRpcPayload(parsed) || chatId;
          extractUserFileEntries(parsed, collectedFiles, payloadChatId, 0);
        }
      } catch (e) {}
    }

    // Fallback for multi-line formatted JSON payloads
    if (!parsedAnyLine) {
      const trimmed = text.trim();
      if (trimmed && (trimmed[0] === '[' || trimmed[0] === '{')) {
        try {
          const parsed = JSON.parse(trimmed);
          collectFromRpcNode(parsed, collectedImages, collectedFiles, chatId, 0);
          if (hasGoogleImg) extractImageEntries(parsed, collectedImages, 0);
          if (hasContribFile) {
            const payloadChatId = extractChatIdFromRpcPayload(parsed) || chatId;
            extractUserFileEntries(parsed, collectedFiles, payloadChatId, 0);
          }
        } catch (e) {}
      }
    }

    if (collectedImages.length > 0) {
      recordEntries(collectedImages);
    }
    if (collectedFiles.length > 0) {
      recordUserFileEntries(collectedFiles);
    }
  }

  async function readResponseIncremental(clonedRes, reqUrl = '') {
    if (!clonedRes.body || typeof clonedRes.body.getReader !== 'function' || typeof TextDecoder === 'undefined') {
      const fullText = await clonedRes.text();
      processRpcText(fullText, reqUrl);
      return;
    }

    const reader = clonedRes.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          buffer += decoder.decode(value, { stream: true });
          const lastNl = buffer.lastIndexOf('\n');
          if (lastNl !== -1) {
            const completePart = buffer.slice(0, lastNl + 1);
            buffer = buffer.slice(lastNl + 1);
            processRpcText(completePart, reqUrl);
          }
        }
      }
    } catch (e) {
      // Flush whatever complete or trailing chunks arrived before stream abort/close
    } finally {
      try {
        buffer += decoder.decode();
      } catch (e) {}
      if (buffer.trim()) {
        processRpcText(buffer, reqUrl);
      }
    }
  }

  let inFlightBatchexecuteCount = 0;

  function isBatchexecuteUrl(url) {
    return typeof url === 'string' && url.includes('/_/BardChatUi/data/batchexecute');
  }

  function emitRpcActivity(phase) {
    try {
      window.postMessage(
        {
          source: 'gemiboost-main',
          type: 'RPC_ACTIVITY',
          inFlightCount: inFlightBatchexecuteCount,
          phase: phase || (inFlightBatchexecuteCount > 0 ? 'start' : 'end'),
          timestamp: Date.now()
        },
        window.location.origin
      );
    } catch (e) {}
  }

  // Intercept fetch() responses for Gemini RPCs
  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch;
    window.fetch = function (...args) {
      const reqInfo = args[0];
      const url = typeof reqInfo === 'string' ? reqInfo : (reqInfo && (reqInfo.url || reqInfo.href)) || '';
      const trackRpc = isBatchexecuteUrl(url);
      if (trackRpc) {
        inFlightBatchexecuteCount++;
        emitRpcActivity('start');
      }

      const promise = origFetch.apply(this, args);

      if (isTargetRpcUrl(url)) {
        let finalized = false;
        const finishRpc = () => {
          if (finalized || !trackRpc) return;
          finalized = true;
          inFlightBatchexecuteCount = Math.max(0, inFlightBatchexecuteCount - 1);
          emitRpcActivity('end');
        };

        promise
          .then((res) => {
            if (!res || !res.ok || typeof res.clone !== 'function') {
              finishRpc();
              return;
            }
            readResponseIncremental(res.clone(), url)
              .catch(() => {})
              .finally(finishRpc);
          })
          .catch(finishRpc);
      } else if (trackRpc) {
        promise.then(
          () => {
            inFlightBatchexecuteCount = Math.max(0, inFlightBatchexecuteCount - 1);
            emitRpcActivity('end');
          },
          () => {
            inFlightBatchexecuteCount = Math.max(0, inFlightBatchexecuteCount - 1);
            emitRpcActivity('end');
          }
        );
      }

      return promise;
    };
  }

  // Fallback XHR interception in case Gemini routes any RPC through XMLHttpRequest
  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      try {
        this._gbUrl = typeof url === 'string' ? url : String(url || '');
      } catch (e) {
        this._gbUrl = '';
      }
      return origOpen.call(this, method, url, ...rest);
    };

    XMLHttpRequest.prototype.send = function (...args) {
      if (isBatchexecuteUrl(this._gbUrl) && !this._gbRpcTracked) {
        this._gbRpcTracked = true;
        inFlightBatchexecuteCount++;
        emitRpcActivity('start');
      }

      if (!this._gbLifecycleHooked) {
        this._gbLifecycleHooked = true;
        this.addEventListener('load', function () {
          try {
            if (!isTargetRpcUrl(this._gbUrl)) return;
            if (typeof this.status === 'number' && this.status !== 0 && (this.status < 200 || this.status >= 300)) return;
            if (this.responseType === '' || this.responseType === 'text') {
              processRpcText(this.responseText, this._gbUrl);
            }
          } catch (e) {}
        });
        this.addEventListener('loadend', function () {
          if (this._gbRpcTracked) {
            this._gbRpcTracked = false;
            inFlightBatchexecuteCount = Math.max(0, inFlightBatchexecuteCount - 1);
            emitRpcActivity('end');
          }
        });
      }
      return origSend.apply(this, args);
    };
  }

  // Ephemeral export-time download capture state (armed only during active GemiBoost asset export)
  const MAX_CAPTURED_BLOBS = 10;
  const DEFAULT_CAPTURE_TIMEOUT_MS = 4500;
  const ALLOWED_WINDOW_OPEN_URL_RE = /^(?:blob:|https:\/\/(?:[a-z0-9-]+\.)?(?:usercontent\.google\.com|googleusercontent\.com|storage\.googleapis\.com)\/)/i;
  let activeDownloadCapture = null; // { id, kind, timer }
  const capturedBlobs = new Map();

  function postToIsolated(payload, transferables) {
    try {
      if (Array.isArray(transferables) && transferables.length > 0) {
        window.postMessage({ source: 'gemiboost-main', ...payload }, window.location.origin, transferables);
      } else {
        window.postMessage({ source: 'gemiboost-main', ...payload }, window.location.origin);
      }
    } catch (e) {}
  }

  function clearActiveCapture(expectedId = null) {
    if (!activeDownloadCapture) return;
    if (expectedId && activeDownloadCapture.id !== expectedId) return;
    if (activeDownloadCapture.timer !== null) {
      clearTimeout(activeDownloadCapture.timer);
    }
    activeDownloadCapture = null;
    capturedBlobs.clear();
  }

  function armDownloadCapture(captureId, kind, timeoutMs) {
    clearActiveCapture();
    const safeTimeout = Math.max(500, Math.min(20000, Number(timeoutMs) || DEFAULT_CAPTURE_TIMEOUT_MS));
    const timer = setTimeout(() => {
      if (activeDownloadCapture && activeDownloadCapture.id === captureId) {
        clearActiveCapture(captureId);
      }
    }, safeTimeout);
    activeDownloadCapture = { id: captureId, kind, timer };
  }

  function storeCapturedBlob(blobUrl, blobObj) {
    if (typeof blobUrl !== 'string' || !blobUrl.startsWith('blob:')) return;
    if (typeof Blob === 'undefined' || !(blobObj instanceof Blob)) return;
    if (!capturedBlobs.has(blobUrl) && capturedBlobs.size >= MAX_CAPTURED_BLOBS) {
      const oldestKey = capturedBlobs.keys().next().value;
      if (oldestKey) capturedBlobs.delete(oldestKey);
    }
    capturedBlobs.set(blobUrl, blobObj);
  }

  // Capture local File names when Gemini creates blob: preview URLs for newly uploaded images,
  // and retain Blob references briefly when blob_click capture is armed for Canvas export
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const origCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = function (obj) {
      const blobUrl = origCreateObjectURL.call(this, obj);
      try {
        if (activeDownloadCapture && activeDownloadCapture.kind === 'blob_click') {
          storeCapturedBlob(blobUrl, obj);
        }
        if (
          typeof blobUrl === 'string' &&
          blobUrl.startsWith('blob:') &&
          typeof File !== 'undefined' &&
          obj instanceof File &&
          obj.name &&
          (obj.type ? obj.type.startsWith('image/') : IMAGE_EXT_RE.test(obj.name))
        ) {
          recordEntries([{ url: blobUrl, fileName: obj.name }]);
        }
      } catch (e) {}
      return blobUrl;
    };
  }

  // Intercept programmatic <a href="blob:..."> clicks during armed Canvas code export
  if (typeof HTMLAnchorElement !== 'undefined' && HTMLAnchorElement.prototype && typeof HTMLAnchorElement.prototype.click === 'function') {
    const origAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (...args) {
      if (
        activeDownloadCapture &&
        activeDownloadCapture.kind === 'blob_click' &&
        typeof this.href === 'string' &&
        this.href.startsWith('blob:')
      ) {
        const captureId = activeDownloadCapture.id;
        const blobUrl = this.href;
        const filename = typeof this.download === 'string' ? this.download : '';
        const blobObj = capturedBlobs.get(blobUrl) || null;
        clearActiveCapture(captureId);

        const bufferPromise = blobObj
          ? blobObj.arrayBuffer()
          : fetch(blobUrl).then((res) => {
              if (!res.ok) throw new Error(`blob_http_${res.status}`);
              return res.arrayBuffer();
            });

        bufferPromise.then(
          (buf) => {
            postToIsolated(
              {
                type: 'CAPTURE_RESULT',
                captureId,
                kind: 'blob_click',
                filename,
                buffer: buf
              },
              [buf]
            );
          },
          (err) => {
            postToIsolated({
              type: 'CAPTURE_ERROR',
              captureId,
              kind: 'blob_click',
              error: String(err)
            });
          }
        );
        return;
      }
      return origAnchorClick.apply(this, args);
    };
  }

  // Intercept window.open() during armed generated-file export to capture download URL without opening tabs
  if (typeof window.open === 'function') {
    const origWindowOpen = window.open;
    window.open = function (url, ...rest) {
      if (activeDownloadCapture && activeDownloadCapture.kind === 'window_open') {
        const captureId = activeDownloadCapture.id;
        clearActiveCapture(captureId);

        let resolvedUrl = '';
        try {
          const rawUrl = typeof url === 'string' ? url : (url ? String(url) : '');
          resolvedUrl = rawUrl ? new URL(rawUrl, window.location.href).href : '';
        } catch (e) {
          resolvedUrl = typeof url === 'string' ? url : '';
        }

        if (resolvedUrl && ALLOWED_WINDOW_OPEN_URL_RE.test(resolvedUrl)) {
          postToIsolated({
            type: 'CAPTURE_RESULT',
            captureId,
            kind: 'window_open',
            url: resolvedUrl
          });
        } else {
          postToIsolated({
            type: 'CAPTURE_ERROR',
            captureId,
            kind: 'window_open',
            error: 'unsupported_url',
            url: resolvedUrl
          });
        }
        return null;
      }
      return origWindowOpen.call(this, url, ...rest);
    };
  }

  // Replay accumulated entries, RPC activity state, on-demand account email, or capture handshake on ISOLATED request
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== 'gemiboost-isolated') return;

    if (data.type === 'START_CAPTURE') {
      const captureId = typeof data.captureId === 'string' ? data.captureId : '';
      const kind = data.kind === 'window_open' || data.kind === 'blob_click' ? data.kind : '';
      if (!captureId || !kind) return;
      armDownloadCapture(captureId, kind, data.timeoutMs);
      postToIsolated({
        type: 'CAPTURE_READY',
        captureId,
        kind
      });
      return;
    }

    if (data.type === 'STOP_CAPTURE') {
      const captureId = typeof data.captureId === 'string' ? data.captureId : null;
      clearActiveCapture(captureId);
      return;
    }

    if (data.type === 'REQUEST_PAGE_ACCOUNT') {
      emitPageAccount();
      return;
    }

    if (data.type === 'REQUEST_RPC_ACTIVITY') {
      emitRpcActivity(inFlightBatchexecuteCount > 0 ? 'start' : 'idle');
      return;
    }

    const emitUserFileUrlsReplay = () => {
      if (userFileEntries.size === 0) return;
      postToIsolated({
        type: 'USER_FILE_URLS',
        entries: Array.from(userFileEntries.values())
      });
    };

    if (data.type === 'REQUEST_USER_FILE_URLS') {
      emitUserFileUrlsReplay();
      return;
    }

    if (data.type !== 'REQUEST_IMAGE_FILENAMES') return;
    emitUserFileUrlsReplay();
    if (canonicalEntries.size === 0) return;

    const entries = [];
    canonicalEntries.forEach((fileName, url) => {
      entries.push({ url, fileName });
    });

    try {
      window.postMessage(
        {
          source: 'gemiboost-main',
          type: 'IMAGE_FILENAMES',
          entries
        },
        window.location.origin
      );
    } catch (e) {}
  });
})();
