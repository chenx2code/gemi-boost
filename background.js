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
const WAITERS_STORAGE_KEY = 'imagePermWaiters';
const WHATS_NEW_VERSION = '1.1.31';
const WHATS_NEW_UNSEEN_KEY = 'gemiboost_unseen_whats_new_version';
const WHATS_NEW_SEEN_KEY = 'gemiboost_seen_whats_new_version';
const WHATS_NEW_BADGE_BG = '#EA580C';
const WHATS_NEW_BADGE_TEXT = '#FFFFFF';

function compareSemver(a, b) {
  const pa = String(a || '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
}

function getWhatsNewState() {
  return new Promise((resolve) => {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) {
        resolve({ unseen: '', seen: '' });
        return;
      }
      const handle = (res) => {
        if (chrome.runtime?.lastError) {
          resolve({ unseen: '', seen: '' });
          return;
        }
        resolve({
          unseen: typeof res?.[WHATS_NEW_UNSEEN_KEY] === 'string' ? res[WHATS_NEW_UNSEEN_KEY] : '',
          seen: typeof res?.[WHATS_NEW_SEEN_KEY] === 'string' ? res[WHATS_NEW_SEEN_KEY] : ''
        });
      };
      const maybePromise = chrome.storage.local.get([WHATS_NEW_UNSEEN_KEY, WHATS_NEW_SEEN_KEY], handle);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(handle, () => resolve({ unseen: '', seen: '' }));
      }
    } catch (e) {
      resolve({ unseen: '', seen: '' });
    }
  });
}

function setWhatsNewState(patch) {
  return new Promise((resolve) => {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage?.local?.set) {
        resolve();
        return;
      }
      const maybePromise = chrome.storage.local.set(patch, () => resolve());
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(() => resolve(), () => resolve());
      }
    } catch (e) {
      resolve();
    }
  });
}

async function hasUnseenWhatsNew() {
  const { unseen, seen } = await getWhatsNewState();
  return unseen === WHATS_NEW_VERSION && seen !== WHATS_NEW_VERSION;
}

let fallbackWaiters = [];
let waiterQueue = Promise.resolve();

function runWaiterTask(fn) {
  const next = waiterQueue.then(fn, fn);
  waiterQueue = next.catch(() => {});
  return next;
}

function getStorageSession() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.session) {
      return chrome.storage.session;
    }
  } catch (e) {}
  return null;
}

function permissionsContainsImageHosts() {
  return new Promise((resolve) => {
    try {
      if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
        resolve(false);
        return;
      }
      const maybePromise = chrome.permissions.contains({ origins: IMAGE_HOST_ORIGINS }, (granted) => {
        const lastError = chrome.runtime?.lastError;
        resolve(!lastError && Boolean(granted));
      });
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(
          (granted) => resolve(Boolean(granted)),
          () => resolve(false)
        );
      }
    } catch (e) {
      resolve(false);
    }
  });
}

function getImagePermWaiters() {
  const session = getStorageSession();
  if (!session || typeof session.get !== 'function') {
    return Promise.resolve([...fallbackWaiters]);
  }
  return new Promise((resolve) => {
    try {
      const maybePromise = session.get(WAITERS_STORAGE_KEY, (res) => {
        if (chrome.runtime?.lastError) {
          resolve([...fallbackWaiters]);
          return;
        }
        resolve(Array.isArray(res?.[WAITERS_STORAGE_KEY]) ? res[WAITERS_STORAGE_KEY] : []);
      });
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(
          (res) => resolve(Array.isArray(res?.[WAITERS_STORAGE_KEY]) ? res[WAITERS_STORAGE_KEY] : []),
          () => resolve([...fallbackWaiters])
        );
      }
    } catch (e) {
      resolve([...fallbackWaiters]);
    }
  });
}

async function syncImagePermBadge(active) {
  try {
    if (typeof chrome === 'undefined' || !chrome.action?.setBadgeText) return;
    if (active) {
      await Promise.resolve(chrome.action.setBadgeText({ text: '!' }));
      if (typeof chrome.action.setBadgeBackgroundColor === 'function') {
        await Promise.resolve(chrome.action.setBadgeBackgroundColor({ color: '#D97706' }));
      }
      if (typeof chrome.action.setBadgeTextColor === 'function') {
        await Promise.resolve(chrome.action.setBadgeTextColor({ color: '#FFFFFF' }));
      }
    } else if (await hasUnseenWhatsNew()) {
      await Promise.resolve(chrome.action.setBadgeText({ text: 'NEW' }));
      if (typeof chrome.action.setBadgeBackgroundColor === 'function') {
        await Promise.resolve(chrome.action.setBadgeBackgroundColor({ color: WHATS_NEW_BADGE_BG }));
      }
      if (typeof chrome.action.setBadgeTextColor === 'function') {
        await Promise.resolve(chrome.action.setBadgeTextColor({ color: WHATS_NEW_BADGE_TEXT }));
      }
    } else {
      await Promise.resolve(chrome.action.setBadgeText({ text: '' }));
    }
  } catch (e) {}
}

function setImagePermWaiters(tabIds) {
  const unique = Array.from(new Set((tabIds || []).filter((id) => typeof id === 'number')));
  fallbackWaiters = [...unique];
  const session = getStorageSession();
  const persist = () => {
    if (!session || typeof session.set !== 'function') {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      try {
        const maybePromise = session.set({ [WAITERS_STORAGE_KEY]: unique }, () => resolve());
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(() => resolve(), () => resolve());
        }
      } catch (e) {
        resolve();
      }
    });
  };
  return persist().then(() => syncImagePermBadge(unique.length > 0)).then(() => unique);
}

function notifyImagePermissionGranted(tabIds) {
  if (!Array.isArray(tabIds) || tabIds.length === 0) return;
  for (const tabId of tabIds) {
    if (typeof tabId !== 'number') continue;
    try {
      if (chrome.tabs?.sendMessage) {
        const maybePromise = chrome.tabs.sendMessage(
          tabId,
          { type: 'GEMIBOOST_IMAGE_PERMISSION_GRANTED' },
          () => {
            void chrome.runtime?.lastError;
          }
        );
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      }
    } catch (e) {}
  }
}

function registerImagePermWaiter(tabId) {
  return runWaiterTask(async () => {
    const granted = await permissionsContainsImageHosts();
    if (granted) {
      await setImagePermWaiters([]);
      return { ok: true, alreadyGranted: true };
    }
    if (typeof tabId !== 'number') {
      return { ok: false, alreadyGranted: false };
    }
    const waiters = await getImagePermWaiters();
    await setImagePermWaiters([...waiters, tabId]);
    return { ok: true, alreadyGranted: false };
  });
}

function unregisterImagePermWaiter(tabId) {
  return runWaiterTask(async () => {
    if (typeof tabId !== 'number') {
      return { ok: true };
    }
    const waiters = await getImagePermWaiters();
    if (waiters.includes(tabId)) {
      await setImagePermWaiters(waiters.filter((id) => id !== tabId));
    } else {
      await syncImagePermBadge(waiters.length > 0);
    }
    return { ok: true };
  });
}

function getImagePermWaitersState() {
  return runWaiterTask(async () => {
    const waiters = await getImagePermWaiters();
    return { hasWaiters: waiters.length > 0 };
  });
}

function handlePermissionsAdded() {
  return runWaiterTask(async () => {
    const granted = await permissionsContainsImageHosts();
    if (!granted) return;

    const waiters = await getImagePermWaiters();
    await setImagePermWaiters([]);
    notifyImagePermissionGranted(waiters);
  });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (sender && chrome.runtime?.id && sender.id && sender.id !== chrome.runtime.id) {
    return;
  }

  if (request && request.type === 'DISMISS_WHATS_NEW') {
    runWaiterTask(async () => {
      await setWhatsNewState({
        [WHATS_NEW_UNSEEN_KEY]: '',
        [WHATS_NEW_SEEN_KEY]: WHATS_NEW_VERSION
      });
      const waiters = await getImagePermWaiters();
      await syncImagePermBadge(waiters.length > 0);
    })
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (request && request.type === 'OPEN_OBSIDIAN_GUIDE') {
    const allowedReasons = new Set(['security', 'not_found', 'not_allowed', 'abort', 'unsupported', 'unknown']);
    const reason = allowedReasons.has(request.reason) ? request.reason : '';
    const hashMap = {
      security: '#faq-icloud',
      abort: '#faq-icloud',
      not_found: '#faq-moved',
      not_allowed: '#faq-permissions',
      unsupported: '#faq-unsupported',
      unknown: '#faq-open'
    };
    const query = reason ? `?reason=${encodeURIComponent(reason)}` : '';
    const hash = hashMap[reason] || '';
    const url = chrome.runtime.getURL(`obsidian-guide.html${query}${hash}`);
    chrome.tabs.create({ url }).then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false })
    );
    return true;
  }

  if (request && (request.type === 'CHECK_ASSET_PERMISSIONS' || request.type === 'GEMIBOOST_CHECK_IMAGE_PERMISSION')) {
    permissionsContainsImageHosts().then(
      (granted) => sendResponse({ granted }),
      () => sendResponse({ granted: false })
    );
    return true;
  }

  if (request && request.type === 'GEMIBOOST_REGISTER_IMAGE_PERM_WAITER') {
    registerImagePermWaiter(sender?.tab?.id).then(
      (res) => sendResponse(res),
      () => sendResponse({ ok: false, alreadyGranted: false })
    );
    return true;
  }

  if (request && request.type === 'GEMIBOOST_UNREGISTER_IMAGE_PERM_WAITER') {
    unregisterImagePermWaiter(sender?.tab?.id).then(
      (res) => sendResponse(res),
      () => sendResponse({ ok: true })
    );
    return true;
  }

  if (request && request.type === 'GEMIBOOST_GET_IMAGE_PERM_WAITERS_STATE') {
    getImagePermWaitersState().then(
      (res) => sendResponse(res),
      () => sendResponse({ hasWaiters: false })
    );
    return true;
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

// Broadcast grant and clear badge immediately when optional image origins are added
if (chrome.permissions?.onAdded?.addListener) {
  chrome.permissions.onAdded.addListener(() => {
    handlePermissionsAdded();
  });
}

// Remove closed tabs from pending image permission waiters and clear badge when empty
if (chrome.tabs?.onRemoved?.addListener) {
  chrome.tabs.onRemoved.addListener((tabId) => {
    unregisterImagePermWaiter(tabId);
  });
}

// Reconcile pending badge state cleanly across browser/worker restarts
if (chrome.runtime?.onStartup?.addListener) {
  chrome.runtime.onStartup.addListener(() => {
    runWaiterTask(async () => {
      const granted = await permissionsContainsImageHosts();
      if (granted) {
        await setImagePermWaiters([]);
        return;
      }
      const waiters = await getImagePermWaiters();
      await syncImagePermBadge(waiters.length > 0);
    });
  });
}

// Track What's New badge strictly on feature updates for existing users (never on fresh install)
if (chrome.runtime?.onInstalled?.addListener) {
  chrome.runtime.onInstalled.addListener((details) => {
    runWaiterTask(async () => {
      const reason = details?.reason;
      if (reason === 'install') {
        await setWhatsNewState({
          [WHATS_NEW_UNSEEN_KEY]: '',
          [WHATS_NEW_SEEN_KEY]: WHATS_NEW_VERSION
        });
      } else if (reason === 'update') {
        const prev = details?.previousVersion || '';
        const { seen } = await getWhatsNewState();
        if (prev && compareSemver(prev, WHATS_NEW_VERSION) < 0 && seen !== WHATS_NEW_VERSION) {
          await setWhatsNewState({ [WHATS_NEW_UNSEEN_KEY]: WHATS_NEW_VERSION });
        }
      }
      const waiters = await getImagePermWaiters();
      await syncImagePermBadge(waiters.length > 0);
    });
  });
}
