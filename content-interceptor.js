// content-interceptor.js
// Runs in the page MAIN world at document_start to passively capture image URL-to-filename mappings
// from Gemini's batchexecute / StreamGenerate responses and local File object URLs, plus on-demand account lookup.

(() => {
  if (window.__gemiBoostInterceptorInstalled) return;
  window.__gemiBoostInterceptorInstalled = true;

  const MAX_STORED_ENTRIES = 1000;
  const canonicalEntries = new Map();
  const lookupMap = new Map();
  const normalizedRefCount = new Map();
  const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|webp|bmp|svg|ico|tiff?|heic|heif|avif|jfif|dng|raw|psd)$/i;
  const ACCOUNT_EMAIL_RE = /^([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/;
  const OPAQUE_ID_RE = /^(?:rc|c|r)_[a-zA-Z0-9_-]{4,}$/;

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

  function collectFromRpcNode(node, out, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 12) return;

    if (Array.isArray(node)) {
      if (
        node[0] === 'wrb.fr' &&
        typeof node[2] === 'string' &&
        node[2].includes('lh3.googleusercontent.com')
      ) {
        try {
          const inner = JSON.parse(node[2]);
          extractImageEntries(inner, out, 0);
        } catch (e) {}
      }

      for (let i = 0; i < node.length; i++) {
        const child = node[i];
        if (child && typeof child === 'object') {
          collectFromRpcNode(child, out, depth + 1);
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

  function processRpcText(text) {
    if (!text || typeof text !== 'string' || !text.includes('lh3.googleusercontent.com')) {
      return;
    }

    const collected = [];
    let parsedAnyLine = false;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || (line[0] !== '[' && line[0] !== '{')) continue;
      if (!line.includes('lh3.googleusercontent.com')) continue;

      try {
        const parsed = JSON.parse(line);
        parsedAnyLine = true;
        collectFromRpcNode(parsed, collected, 0);
        extractImageEntries(parsed, collected, 0);
      } catch (e) {}
    }

    // Fallback for multi-line formatted JSON payloads
    if (!parsedAnyLine) {
      const trimmed = text.trim();
      if (trimmed && (trimmed[0] === '[' || trimmed[0] === '{')) {
        try {
          const parsed = JSON.parse(trimmed);
          collectFromRpcNode(parsed, collected, 0);
          extractImageEntries(parsed, collected, 0);
        } catch (e) {}
      }
    }

    if (collected.length > 0) {
      recordEntries(collected);
    }
  }

  async function readResponseIncremental(clonedRes) {
    if (!clonedRes.body || typeof clonedRes.body.getReader !== 'function' || typeof TextDecoder === 'undefined') {
      const fullText = await clonedRes.text();
      processRpcText(fullText);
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
            processRpcText(completePart);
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
        processRpcText(buffer);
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
            readResponseIncremental(res.clone())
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
              processRpcText(this.responseText);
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

    if (data.type !== 'REQUEST_IMAGE_FILENAMES') return;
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
