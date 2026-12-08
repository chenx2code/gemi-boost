// background.js
// Handles desktop notifications, tab activation, and streaming Google asset proxy for GemiBoost

if (typeof importScripts === 'function' && !globalThis.GemiBoost?.I18n) {
  try {
    importScripts('i18n.js');
  } catch (e) {
    console.warn('[GemiBoost] Failed to import i18n.js in background service worker:', e);
  }
}

function getBgMessage(key, fallback) {
  if (globalThis.GemiBoost?.I18n?.t) {
    return globalThis.GemiBoost.I18n.t(key, null, fallback);
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.i18n?.getMessage) {
      const msg = chrome.i18n.getMessage(key);
      if (msg) return msg;
    }
  } catch (e) {}
  return fallback;
}

const IMAGE_HOST_ORIGINS = [
  'https://*.googleusercontent.com/*',
  'https://lh3.google.com/*'
];
const ALLOWED_ASSET_HOST_RE = /^(?:lh3\.google\.com|(?:[a-z0-9-]+\.)*googleusercontent\.com)$/i;
const DEFAULT_MAX_BG_FETCH_BYTES = 80 * 1024 * 1024; // 80 MB
const STREAM_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB

function isAllowedAssetUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' && ALLOWED_ASSET_HOST_RE.test(u.hostname);
  } catch (e) {
    return false;
  }
}

function uint8ToBase64(bytes) {
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function concatUint8Chunks(chunks, totalLength) {
  if (chunks.length === 1 && chunks[0].byteLength === totalLength) {
    return chunks[0];
  }
  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  return out;
}

const notificationTabs = new Map();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (sender && chrome.runtime?.id && sender.id && sender.id !== chrome.runtime.id) {
    return;
  }

  if (request && request.type === 'CHECK_ASSET_PERMISSIONS') {
    try {
      if (!chrome.permissions?.contains) {
        sendResponse({ granted: false });
        return;
      }
      chrome.permissions.contains({ origins: IMAGE_HOST_ORIGINS }, (granted) => {
        const lastError = chrome.runtime?.lastError;
        sendResponse({ granted: !lastError && Boolean(granted) });
      });
      return true;
    } catch (e) {
      sendResponse({ granted: false });
      return;
    }
  }

  if (request && request.type === 'GENERATION_COMPLETE') {
    const title = getBgMessage('notificationTitle', 'Generation Complete');
    let messageBody = getBgMessage(
      'notificationMessage',
      'Google Gemini has finished generating a response.'
    );

    if (request.chatTitle) {
      messageBody = `[${request.chatTitle}]\n${messageBody}`;
    }

    let ok = true;
    try {
      chrome.notifications.create(
        {
          type: 'basic',
          iconUrl: 'icons/icon128.png',
          title: title,
          message: messageBody,
          priority: 2
        },
        (notificationId) => {
          if ((typeof chrome !== 'undefined' && chrome.runtime?.lastError) || !notificationId) {
            return;
          }
          if (sender && sender.tab) {
            notificationTabs.set(notificationId, {
              tabId: sender.tab.id,
              windowId: sender.tab.windowId
            });
          }
        }
      );
    } catch (e) {
      ok = false;
      console.error('[GemiBoost] Failed to create notification:', e);
    }

    // Acknowledge synchronously so Promise-based MV3 sendMessage never rejects on port close
    if (typeof sendResponse === 'function') {
      sendResponse({ ok });
    }
  }
});

// Streaming asset fetch proxy over long-lived port (bypasses page CORS when user grants optional host permission)
chrome.runtime.onConnect.addListener((port) => {
  if (!port || port.name !== 'gemiboost-asset-stream') return;
  if (port.sender?.id && chrome.runtime?.id && port.sender.id !== chrome.runtime.id) {
    try { port.disconnect(); } catch (e) {}
    return;
  }

  let disconnected = false;
  const activeControllers = new Map();

  port.onDisconnect.addListener(() => {
    disconnected = true;
    activeControllers.forEach((ctrl) => {
      try { ctrl.abort(); } catch (e) {}
    });
    activeControllers.clear();
  });

  port.onMessage.addListener(async (msg) => {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'CANCEL_FETCH' && msg.requestId) {
      const ctrl = activeControllers.get(msg.requestId);
      if (ctrl) {
        try { ctrl.abort(); } catch (e) {}
        activeControllers.delete(msg.requestId);
      }
      return;
    }

    if (msg.type !== 'FETCH_ASSET') return;

    const { requestId, url, maxBytes = DEFAULT_MAX_BG_FETCH_BYTES } = msg;
    const safeMaxBytes = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : DEFAULT_MAX_BG_FETCH_BYTES;
    const safePost = (payload) => {
      if (!disconnected) {
        try {
          port.postMessage({ requestId, ...payload });
        } catch (e) {}
      }
    };

    if (!requestId || !isAllowedAssetUrl(url)) {
      safePost({ type: 'ERROR', reason: 'disallowed_host' });
      return;
    }

    const controller = new AbortController();
    activeControllers.set(requestId, controller);

    try {
      const hasPerm = await chrome.permissions.contains({ origins: IMAGE_HOST_ORIGINS });
      if (!hasPerm) {
        safePost({ type: 'ERROR', reason: 'permission_required' });
        return;
      }

      const res = await fetch(url, {
        credentials: 'include',
        redirect: 'follow',
        signal: controller.signal
      });

      if (!res.ok) {
        safePost({ type: 'ERROR', reason: `http_${res.status}`, status: res.status });
        return;
      }

      const finalUrl = res.url || url;
      if (!isAllowedAssetUrl(finalUrl)) {
        safePost({ type: 'ERROR', reason: 'disallowed_redirect' });
        return;
      }

      const contentType = res.headers.get('content-type') || 'application/octet-stream';
      if (/^\s*text\/html\b/i.test(contentType)) {
        safePost({ type: 'ERROR', reason: 'unexpected_html' });
        return;
      }

      const contentLengthHeader = Number(res.headers.get('content-length') || '0');
      if (Number.isFinite(contentLengthHeader) && contentLengthHeader > safeMaxBytes) {
        try { await res.body?.cancel(); } catch (e) {}
        safePost({ type: 'ERROR', reason: 'too_large', size: contentLengthHeader });
        return;
      }

      safePost({
        type: 'META',
        status: res.status,
        contentType,
        totalBytes: Number.isFinite(contentLengthHeader) && contentLengthHeader > 0 ? contentLengthHeader : null
      });

      let chunkIndex = 0;
      let totalReceived = 0;

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        let pendingChunks = [];
        let pendingBytes = 0;

        const flushPending = () => {
          if (pendingBytes === 0 || disconnected) return;
          const combined = concatUint8Chunks(pendingChunks, pendingBytes);
          pendingChunks = [];
          pendingBytes = 0;

          for (let offset = 0; offset < combined.byteLength; offset += STREAM_CHUNK_BYTES) {
            if (disconnected) return;
            const end = Math.min(offset + STREAM_CHUNK_BYTES, combined.byteLength);
            safePost({
              type: 'CHUNK',
              index: chunkIndex++,
              base64: uint8ToBase64(combined.subarray(offset, end))
            });
          }
        };

        try {
          while (true) {
            if (disconnected || controller.signal.aborted) {
              try { await reader.cancel(); } catch (e) {}
              return;
            }
            const { done, value } = await reader.read();
            if (done) break;
            if (!value || value.byteLength === 0) continue;

            totalReceived += value.byteLength;
            if (totalReceived > safeMaxBytes) {
              try { await reader.cancel(); } catch (e) {}
              safePost({ type: 'ERROR', reason: 'too_large', size: totalReceived });
              return;
            }

            pendingChunks.push(value);
            pendingBytes += value.byteLength;
            if (pendingBytes >= STREAM_CHUNK_BYTES) {
              flushPending();
            }
          }
        } finally {
          try { reader.releaseLock(); } catch (e) {}
        }

        flushPending();
      } else {
        const buf = await res.arrayBuffer();
        totalReceived = buf.byteLength;
        if (totalReceived > safeMaxBytes) {
          safePost({ type: 'ERROR', reason: 'too_large', size: totalReceived });
          return;
        }
        const bytes = new Uint8Array(buf);
        for (let offset = 0; offset < bytes.byteLength; offset += STREAM_CHUNK_BYTES) {
          if (disconnected) return;
          const end = Math.min(offset + STREAM_CHUNK_BYTES, bytes.byteLength);
          safePost({
            type: 'CHUNK',
            index: chunkIndex++,
            base64: uint8ToBase64(bytes.subarray(offset, end))
          });
        }
      }

      if (totalReceived === 0) {
        safePost({ type: 'ERROR', reason: 'empty_response' });
        return;
      }

      safePost({ type: 'DONE', totalBytes: totalReceived, totalChunks: chunkIndex });
    } catch (err) {
      if (!disconnected && !controller.signal.aborted) {
        safePost({ type: 'ERROR', reason: String(err) });
      }
    } finally {
      activeControllers.delete(requestId);
    }
  });
});

// Focus the relevant tab and window when user clicks the notification
chrome.notifications.onClicked.addListener((notificationId) => {
  const target = notificationTabs.get(notificationId);
  if (target) {
    if (typeof target.windowId === 'number') {
      try {
        chrome.windows.update(target.windowId, { focused: true });
      } catch (e) {}
    }
    if (typeof target.tabId === 'number') {
      try {
        chrome.tabs.update(target.tabId, { active: true });
      } catch (e) {}
    }
    notificationTabs.delete(notificationId);
  }
  try {
    chrome.notifications.clear(notificationId);
  } catch (e) {}
});

// Clean up stored tab mapping when notification is closed
chrome.notifications.onClosed.addListener((notificationId) => {
  notificationTabs.delete(notificationId);
});
