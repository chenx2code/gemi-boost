// content-storage.js
// Handles persistent storage and cache merging logic for GemiBoost

window.GemiBoost = window.GemiBoost || {};

GemiBoost.Storage = {
  _cacheOpQueue: Promise.resolve(),
  _keyOpGenerations: {},
  _lastTouchAt: {},
  _legacySettingsCleaned: false,

  // Check if extension context is valid (not invalidated due to reload)
  isContextValid: function () {
    try {
      return typeof chrome !== 'undefined' && !!chrome.runtime?.id && !!chrome.storage?.local;
    } catch (e) {
      return false;
    }
  },

  // Resolve cache storage limits from config with safe defaults
  _getCacheConfig: function () {
    const cfg = GemiBoost.Config?.CACHE || {};
    return {
      INDEX_KEY: cfg.INDEX_KEY || 'gemiboost_chat_index',
      KEY_PREFIX: cfg.KEY_PREFIX || 'gemiboost_chat_',
      MAX_CHATS: Number.isFinite(cfg.MAX_CHATS) && cfg.MAX_CHATS > 0 ? cfg.MAX_CHATS : 80,
      MAX_TOTAL_BYTES: Number.isFinite(cfg.MAX_TOTAL_BYTES) && cfg.MAX_TOTAL_BYTES > 0 ? cfg.MAX_TOTAL_BYTES : 6 * 1024 * 1024,
      MAX_SINGLE_CHAT_BYTES: Number.isFinite(cfg.MAX_SINGLE_CHAT_BYTES) && cfg.MAX_SINGLE_CHAT_BYTES > 0 ? cfg.MAX_SINGLE_CHAT_BYTES : 2 * 1024 * 1024,
      TOUCH_INTERVAL_MS: Number.isFinite(cfg.TOUCH_INTERVAL_MS) && cfg.TOUCH_INTERVAL_MS >= 0 ? cfg.TOUCH_INTERVAL_MS : 5 * 60 * 1000,
      LOCAL_FALLBACK_MAX_CHATS: Number.isFinite(cfg.LOCAL_FALLBACK_MAX_CHATS) && cfg.LOCAL_FALLBACK_MAX_CHATS > 0 ? cfg.LOCAL_FALLBACK_MAX_CHATS : 25,
      LOCAL_FALLBACK_MAX_BYTES: Number.isFinite(cfg.LOCAL_FALLBACK_MAX_BYTES) && cfg.LOCAL_FALLBACK_MAX_BYTES > 0 ? cfg.LOCAL_FALLBACK_MAX_BYTES : 1024 * 1024
    };
  },

  _isChatCacheKey: function (key) {
    const cfg = this._getCacheConfig();
    return typeof key === 'string' && key.startsWith(cfg.KEY_PREFIX) && key !== cfg.INDEX_KEY;
  },

  _getKeyGeneration: function (key) {
    return this._keyOpGenerations[key] || 0;
  },

  _bumpKeyGeneration: function (key) {
    const next = (this._keyOpGenerations[key] || 0) + 1;
    this._keyOpGenerations[key] = next;
    return next;
  },

  // Serialize in-tab storage index mutations to avoid read-modify-write races
  _enqueueCacheOp: function (task) {
    const prev = this._cacheOpQueue;
    const next = (async () => {
      try {
        await prev;
      } catch (e) {}
      try {
        return await task();
      } catch (err) {
        console.warn('[GemiBoost] Cache storage operation failed:', err);
        return null;
      }
    })();
    this._cacheOpQueue = next;
    return next;
  },

  // Wrap callback-style chrome.storage.local APIs and surface chrome.runtime.lastError
  _callChromeStorage: function (method, arg) {
    return new Promise((resolve) => {
      try {
        const api = typeof chrome !== 'undefined' ? chrome.storage?.local : null;
        if (!api || typeof api[method] !== 'function') {
          resolve({ ok: false, error: new Error('chrome.storage.local unavailable') });
          return;
        }
        const handleCallback = (result) => {
          const lastError = typeof chrome !== 'undefined' ? chrome.runtime?.lastError : null;
          if (lastError) {
            resolve({ ok: false, error: lastError });
            return;
          }
          resolve({ ok: true, result });
        };
        if (arg === undefined) {
          api[method](handleCallback);
        } else {
          api[method](arg, handleCallback);
        }
      } catch (err) {
        resolve({ ok: false, error: err });
      }
    });
  },

  // Estimate serialized UTF-8 storage bytes for a key-value entry
  _estimateEntryBytes: function (key, value) {
    try {
      const serialized = typeof value === 'string' ? value : JSON.stringify(value);
      const keyStr = String(key || '');
      if (typeof TextEncoder === 'function') {
        const enc = new TextEncoder();
        return enc.encode(keyStr).length + enc.encode(serialized).length;
      }
      return keyStr.length + serialized.length;
    } catch (e) {
      return 0;
    }
  },

  // Deduplicate repeated fields (text title === rawText, child attachment rawText, static className) before storing
  _compactCacheItems: function (items) {
    if (!Array.isArray(items) || items.length === 0) return [];
    let currentRootRawText = '';
    return items.map((it) => {
      const isTurnRoot = it.isTurnRoot !== false;
      const rawText = typeof it.rawText === 'string' ? it.rawText : '';
      if (isTurnRoot) {
        currentRootRawText = rawText;
      }

      const defaultClassName = isTurnRoot
        ? 'gemiboost-toc-item'
        : 'gemiboost-toc-item gemiboost-toc-attachment';
      const title = typeof it.title === 'string' ? it.title : '';

      const compact = {
        type: it.type,
        isTurnRoot,
        display: it.display,
        queryIndex: it.queryIndex
      };

      if (it.subIndex !== undefined) compact.subIndex = it.subIndex;
      if (it.className && it.className !== defaultClassName) compact.className = it.className;

      if (isTurnRoot) {
        if (rawText) compact.rawText = rawText;
      } else if (rawText !== currentRootRawText) {
        compact.rawText = rawText;
      }

      if (it.type === 'text') {
        if (title !== rawText) compact.title = title;
      } else if (title) {
        compact.title = title;
      }

      if (it.fileType) compact.fileType = it.fileType;
      if (it.fileCategory) compact.fileCategory = it.fileCategory;
      if (it.fileName) compact.fileName = it.fileName;
      if (it.isDefaultName) compact.isDefaultName = true;
      if (it.imageIndex !== undefined) compact.imageIndex = it.imageIndex;
      if (it.totalImages !== undefined) compact.totalImages = it.totalImages;

      return compact;
    });
  },

  // Restore compacted item fields transparently so callers receive the full canonical item shape
  _hydrateCacheItems: function (items) {
    if (!Array.isArray(items) || items.length === 0) return [];
    let currentRootRawText = '';
    return items.map((it) => {
      const isTurnRoot = it.isTurnRoot !== false;
      let rawText;
      if (isTurnRoot) {
        rawText = typeof it.rawText === 'string' ? it.rawText : '';
        currentRootRawText = rawText;
      } else {
        rawText = it.rawText !== undefined ? String(it.rawText) : currentRootRawText;
      }

      const defaultClassName = isTurnRoot
        ? 'gemiboost-toc-item'
        : 'gemiboost-toc-item gemiboost-toc-attachment';
      const title = it.title !== undefined
        ? String(it.title)
        : (it.type === 'text' ? rawText : '');

      return {
        type: it.type,
        isTurnRoot,
        display: it.display,
        title,
        className: it.className || defaultClassName,
        queryIndex: it.queryIndex,
        subIndex: it.subIndex,
        rawText,
        fileType: it.fileType || '',
        fileCategory: it.fileCategory || '',
        fileName: it.fileName || '',
        isDefaultName: !!it.isDefaultName,
        imageIndex: it.imageIndex !== undefined ? it.imageIndex : undefined,
        totalImages: it.totalImages !== undefined ? it.totalImages : undefined
      };
    });
  },

  _normalizeChatIndex: function (raw) {
    if (!raw || typeof raw !== 'object' || raw.version !== 1 || !raw.entries || typeof raw.entries !== 'object') {
      return { version: 1, reconciled: false, entries: {} };
    }
    const entries = {};
    for (const [k, meta] of Object.entries(raw.entries)) {
      if (!this._isChatCacheKey(k) || !meta || typeof meta !== 'object') continue;
      entries[k] = {
        updatedAt: Number.isFinite(meta.updatedAt) && meta.updatedAt >= 0 ? meta.updatedAt : 0,
        bytes: Number.isFinite(meta.bytes) && meta.bytes >= 0 ? meta.bytes : 0
      };
    }
    return { version: 1, reconciled: !!raw.reconciled, entries };
  },

  // Select oldest LRU entries to evict until both chat count and total byte limits are satisfied
  _selectLruEvictions: function (entries, protectedKey, maxChats, maxTotalBytes) {
    const keys = Object.keys(entries);
    let totalBytes = 0;
    for (const k of keys) {
      totalBytes += entries[k]?.bytes || 0;
    }

    if (keys.length <= maxChats && totalBytes <= maxTotalBytes) {
      return [];
    }

    const candidates = keys
      .filter((k) => k !== protectedKey)
      .sort((a, b) => {
        const diff = (entries[a]?.updatedAt || 0) - (entries[b]?.updatedAt || 0);
        if (diff !== 0) return diff;
        const sizeDiff = (entries[b]?.bytes || 0) - (entries[a]?.bytes || 0);
        if (sizeDiff !== 0) return sizeDiff;
        return a.localeCompare(b);
      });

    const evicted = [];
    let remainingCount = keys.length;
    let remainingBytes = totalBytes;

    for (const k of candidates) {
      if (remainingCount <= maxChats && remainingBytes <= maxTotalBytes) break;
      remainingCount--;
      remainingBytes = Math.max(0, remainingBytes - (entries[k]?.bytes || 0));
      delete entries[k];
      evicted.push(k);
    }

    return evicted;
  },

  // Load persisted index or perform a one-time bootstrap scan for pre-existing un-indexed chat caches
  _loadOrBootstrapChatIndex: async function () {
    const cfg = this._getCacheConfig();
    const indexRes = await this._callChromeStorage('get', [cfg.INDEX_KEY]);
    if (indexRes.ok && indexRes.result && indexRes.result[cfg.INDEX_KEY]) {
      const normalized = this._normalizeChatIndex(indexRes.result[cfg.INDEX_KEY]);
      if (normalized.reconciled) {
        return { index: normalized, obsoleteKeys: [] };
      }
    }

    const allRes = await this._callChromeStorage('get', null);
    const entries = {};
    const obsoleteKeys = [];
    const currentVersion = GemiBoost.Config?.CACHE_VERSION;

    if (allRes.ok && allRes.result && typeof allRes.result === 'object') {
      for (const [k, val] of Object.entries(allRes.result)) {
        if (!this._isChatCacheKey(k)) continue;
        if (!val || typeof val !== 'object') {
          obsoleteKeys.push(k);
          continue;
        }
        if (currentVersion !== undefined && val.version !== currentVersion) {
          obsoleteKeys.push(k);
          continue;
        }
        entries[k] = {
          updatedAt: Number.isFinite(val.updatedAt) && val.updatedAt >= 0 ? val.updatedAt : 0,
          bytes: this._estimateEntryBytes(k, val)
        };
      }
    }

    return {
      index: { version: 1, reconciled: Boolean(allRes.ok), entries },
      obsoleteKeys
    };
  },

  // Recover from unexpected quota errors by scanning live chat keys, evicting oldest caches, and retrying once
  _recoverFromQuotaError: async function (key, data, entryBytes) {
    const cfg = this._getCacheConfig();
    const allRes = await this._callChromeStorage('get', null);
    if (!allRes.ok || !allRes.result || typeof allRes.result !== 'object') {
      return;
    }

    const currentVersion = GemiBoost.Config?.CACHE_VERSION;
    const entries = {};
    const toRemove = [];
    let totalChatBytes = 0;

    for (const [k, val] of Object.entries(allRes.result)) {
      if (!this._isChatCacheKey(k) || k === key) continue;
      if (!val || typeof val !== 'object' || (currentVersion !== undefined && val.version !== currentVersion)) {
        toRemove.push(k);
        continue;
      }
      const b = this._estimateEntryBytes(k, val);
      entries[k] = {
        updatedAt: Number.isFinite(val.updatedAt) && val.updatedAt >= 0 ? val.updatedAt : 0,
        bytes: b
      };
      totalChatBytes += b;
    }

    const sortedOldest = Object.keys(entries).sort((a, b) => {
      const diff = entries[a].updatedAt - entries[b].updatedAt;
      return diff !== 0 ? diff : a.localeCompare(b);
    });

    const minFreeTarget = Math.max(entryBytes * 2, 1024 * 1024);
    const minEvictCount = Math.ceil(sortedOldest.length / 2);
    let freedBytes = 0;
    let evictedCount = 0;

    for (const k of sortedOldest) {
      if (evictedCount >= minEvictCount && freedBytes >= minFreeTarget && totalChatBytes - freedBytes + entryBytes <= cfg.MAX_TOTAL_BYTES) {
        break;
      }
      freedBytes += entries[k].bytes;
      evictedCount++;
      delete entries[k];
      toRemove.push(k);
    }

    if (toRemove.length > 0) {
      await this._callChromeStorage('remove', toRemove);
    }

    entries[key] = { updatedAt: data.updatedAt, bytes: entryBytes };
    const extraEvicted = this._selectLruEvictions(entries, key, cfg.MAX_CHATS, cfg.MAX_TOTAL_BYTES);
    if (extraEvicted.length > 0) {
      await this._callChromeStorage('remove', extraEvicted);
    }

    const index = { version: 1, reconciled: true, entries };
    const retryRes = await this._callChromeStorage('set', { [key]: data, [cfg.INDEX_KEY]: index });
    if (!retryRes.ok) {
      console.warn('[GemiBoost] Failed to persist chat cache after quota recovery:', retryRes.error);
      delete entries[key];
      await this._callChromeStorage('set', { [cfg.INDEX_KEY]: { version: 1, reconciled: true, entries } });
    } else {
      this._lastTouchAt[key] = data.updatedAt;
    }
  },

  _saveToChromeStorageWithLru: async function (key, data, entryBytes) {
    if (!this.isContextValid()) {
      this._saveToLocalStorageWithEviction(key, JSON.stringify(data));
      return;
    }
    const cfg = this._getCacheConfig();
    const { index, obsoleteKeys } = await this._loadOrBootstrapChatIndex();

    index.entries[key] = { updatedAt: data.updatedAt, bytes: entryBytes };
    const lruEvicted = this._selectLruEvictions(index.entries, key, cfg.MAX_CHATS, cfg.MAX_TOTAL_BYTES);
    const keysToRemove = Array.from(new Set([...obsoleteKeys, ...lruEvicted])).filter((k) => k !== key);

    if (keysToRemove.length > 0) {
      await this._callChromeStorage('remove', keysToRemove);
    }

    const writeRes = await this._callChromeStorage('set', { [key]: data, [cfg.INDEX_KEY]: index });
    if (writeRes.ok) {
      this._lastTouchAt[key] = data.updatedAt;
      return;
    }

    await this._recoverFromQuotaError(key, data, entryBytes);
  },

  _removeFromChromeStorageWithIndex: async function (key) {
    if (!this.isContextValid()) return;
    const cfg = this._getCacheConfig();
    await this._callChromeStorage('remove', [key]);

    const indexRes = await this._callChromeStorage('get', [cfg.INDEX_KEY]);
    if (indexRes.ok && indexRes.result && indexRes.result[cfg.INDEX_KEY]) {
      const index = this._normalizeChatIndex(indexRes.result[cfg.INDEX_KEY]);
      if (Object.prototype.hasOwnProperty.call(index.entries, key)) {
        delete index.entries[key];
        await this._callChromeStorage('set', { [cfg.INDEX_KEY]: index });
      }
    }
    delete this._lastTouchAt[key];
  },

  _touchChatCacheIndex: function (key, rawBytes, capturedGen) {
    const cfg = this._getCacheConfig();
    const now = Date.now();
    if (this._lastTouchAt[key] && now - this._lastTouchAt[key] < cfg.TOUCH_INTERVAL_MS) {
      return;
    }
    this._enqueueCacheOp(async () => {
      if (!this.isContextValid()) return;
      if (this._getKeyGeneration(key) !== capturedGen) return;

      const { index, obsoleteKeys } = await this._loadOrBootstrapChatIndex();
      if (this._getKeyGeneration(key) !== capturedGen) return;

      const touchNow = Date.now();
      const existing = index.entries[key];
      if (existing && touchNow - existing.updatedAt < cfg.TOUCH_INTERVAL_MS && obsoleteKeys.length === 0) {
        this._lastTouchAt[key] = existing.updatedAt;
        return;
      }

      if (!existing) {
        const verifyRes = await this._callChromeStorage('get', [key]);
        if (!verifyRes.ok || !verifyRes.result || !verifyRes.result[key]) return;
      }

      index.entries[key] = {
        updatedAt: touchNow,
        bytes: existing?.bytes || rawBytes || 0
      };
      const lruEvicted = this._selectLruEvictions(index.entries, key, cfg.MAX_CHATS, cfg.MAX_TOTAL_BYTES);
      const keysToRemove = Array.from(new Set([...obsoleteKeys, ...lruEvicted])).filter((k) => k !== key);
      if (keysToRemove.length > 0) {
        await this._callChromeStorage('remove', keysToRemove);
      }

      const writeRes = await this._callChromeStorage('set', { [cfg.INDEX_KEY]: index });
      if (writeRes.ok) {
        this._lastTouchAt[key] = touchNow;
      }
    });
  },

  // Bounded localStorage fallback when extension context is unavailable
  _saveToLocalStorageWithEviction: function (key, serialized) {
    if (typeof localStorage === 'undefined') return;
    const cfg = this._getCacheConfig();
    const newBytes = this._estimateEntryBytes(key, serialized);
    if (newBytes > cfg.LOCAL_FALLBACK_MAX_BYTES) return;

    const collectLocalChats = () => {
      const entries = [];
      let totalBytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!this._isChatCacheKey(k)) continue;
        const val = localStorage.getItem(k) || '';
        const bytes = this._estimateEntryBytes(k, val);
        totalBytes += bytes;
        if (k === key) continue;
        let updatedAt = 0;
        try {
          const parsed = JSON.parse(val);
          if (parsed && Number.isFinite(parsed.updatedAt)) updatedAt = parsed.updatedAt;
        } catch (e) {}
        entries.push({ key: k, updatedAt, bytes });
      }
      entries.sort((a, b) => a.updatedAt - b.updatedAt);
      return { entries, totalBytes };
    };

    try {
      const { entries, totalBytes } = collectLocalChats();
      const existingVal = localStorage.getItem(key);
      const existingBytes = existingVal !== null ? this._estimateEntryBytes(key, existingVal) : 0;
      let count = entries.length + 1;
      let projectedBytes = totalBytes - existingBytes + newBytes;

      while (entries.length > 0 && (count > cfg.LOCAL_FALLBACK_MAX_CHATS || projectedBytes > cfg.LOCAL_FALLBACK_MAX_BYTES)) {
        const oldest = entries.shift();
        localStorage.removeItem(oldest.key);
        count--;
        projectedBytes -= oldest.bytes;
      }

      try {
        localStorage.setItem(key, serialized);
      } catch (err) {
        while (entries.length > 0) {
          const oldest = entries.shift();
          localStorage.removeItem(oldest.key);
          try {
            localStorage.setItem(key, serialized);
            return;
          } catch (retryErr) {}
        }
      }
    } catch (e) {}
  },

  // Build per-account isolated storage key for a chat ID
  getChatCacheKey: function (chatId, accountScope) {
    if (!chatId) return '';
    const rawScope = accountScope !== undefined
      ? accountScope
      : (GemiBoost.Utils?.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default');
    const scope = typeof rawScope === 'string' ? rawScope.trim() : '';
    if (!scope || scope === 'default') {
      return `gemiboost_chat_${chatId}`;
    }
    return `gemiboost_chat_${scope}_${chatId}`;
  },

  // Load cached chat TOC from chrome.storage.local or localStorage
  loadChatCache: function (chatId, callback, accountScope) {
    if (!chatId) return callback(null);
    const rawScope = accountScope !== undefined
      ? accountScope
      : (GemiBoost.Utils?.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default');
    const resolvedScope = (typeof rawScope === 'string' ? rawScope.trim() : '') || 'default';
    const key = this.getChatCacheKey(chatId, resolvedScope);
    if (!key) return callback(null);

    const handleResult = (cached, fromChromeStorage = false, capturedGen = 0) => {
      if (cached) {
        if (cached.version !== GemiBoost.Config.CACHE_VERSION) {
          // Invalidate legacy or unversioned cache under the captured scope
          this.clearChatCache(chatId, undefined, resolvedScope);
          return callback(null);
        }
        const rawBytes = fromChromeStorage ? this._estimateEntryBytes(key, cached) : 0;
        if (Array.isArray(cached.items)) {
          // Auto-heal isTurnRoot if missing from legacy cached chats, then hydrate compacted fields
          let lastQueryIndex = null;
          cached.items.forEach((it, idx) => {
            if (typeof it.isTurnRoot !== 'boolean') {
              const qIdx = it.queryIndex !== undefined ? it.queryIndex : idx;
              it.isTurnRoot = (qIdx !== lastQueryIndex);
            }
            if (it.isTurnRoot) {
              lastQueryIndex = it.queryIndex !== undefined ? it.queryIndex : idx;
            }
          });
          cached.items = this.normalizeItems(this._hydrateCacheItems(cached.items));
        }
        callback(cached);
        if (fromChromeStorage) {
          this._touchChatCacheIndex(key, rawBytes, capturedGen);
        }
        return;
      }
      callback(null);
    };

    if (this.isContextValid()) {
      const capturedGen = this._getKeyGeneration(key);
      try {
        chrome.storage.local.get([key], (res) => {
          if (typeof chrome !== 'undefined' && chrome.runtime?.lastError) {
            try {
              const raw = localStorage.getItem(key);
              handleResult(raw ? JSON.parse(raw) : null, false, capturedGen);
            } catch (err) {
              callback(null);
            }
            return;
          }
          handleResult(res ? res[key] : null, true, capturedGen);
        });
      } catch (e) {
        try {
          const raw = localStorage.getItem(key);
          handleResult(raw ? JSON.parse(raw) : null, false, capturedGen);
        } catch (err) {
          callback(null);
        }
      }
    } else {
      try {
        const raw = localStorage.getItem(key);
        handleResult(raw ? JSON.parse(raw) : null, false, 0);
      } catch (e) {
        callback(null);
      }
    }
  },

  // Normalize items to ensure globally contiguous queryIndex for every turn
  normalizeItems: function (items) {
    if (!items || items.length === 0) return [];
    let currentTurn = -1;
    return items.map((it) => {
      const isTurnRoot = it.isTurnRoot !== false;
      if (isTurnRoot) {
        currentTurn++;
      }
      return {
        ...it,
        queryIndex: currentTurn >= 0 ? currentTurn : 0
      };
    });
  },

  // Save chat TOC data to persistent storage with LRU + byte-budget eviction
  saveChatCache: function (chatId, items, isFullySynced = false, accountScope) {
    if (!chatId || !items || items.length === 0) return;
    const normalized = this.normalizeItems(items);
    const key = this.getChatCacheKey(chatId, accountScope);
    if (!key) return;
    const cfg = this._getCacheConfig();

    const data = {
      version: GemiBoost.Config.CACHE_VERSION,
      items: this._compactCacheItems(normalized),
      isFullySynced: !!isFullySynced,
      updatedAt: Date.now()
    };

    this._bumpKeyGeneration(key);
    const entryBytes = this._estimateEntryBytes(key, data);

    if (entryBytes > cfg.MAX_SINGLE_CHAT_BYTES) {
      console.warn(`[GemiBoost] Skipping chat cache write for ${key} (${entryBytes} bytes exceeds single-chat limit).`);
      if (this.isContextValid()) {
        this._enqueueCacheOp(() => this._removeFromChromeStorageWithIndex(key));
      } else {
        try {
          localStorage.removeItem(key);
        } catch (e) {}
      }
      return;
    }

    if (this.isContextValid()) {
      this._enqueueCacheOp(() => this._saveToChromeStorageWithLru(key, data, entryBytes));
    } else {
      this._saveToLocalStorageWithEviction(key, JSON.stringify(data));
    }
  },

  // Remove cache for a specific chat ID
  clearChatCache: function (chatId, callback, accountScope) {
    if (!chatId) {
      if (callback) callback();
      return;
    }
    const key = this.getChatCacheKey(chatId, accountScope);
    if (!key) {
      if (callback) callback();
      return;
    }
    this._bumpKeyGeneration(key);

    if (this.isContextValid()) {
      (async () => {
        await this._enqueueCacheOp(() => this._removeFromChromeStorageWithIndex(key));
        if (callback) callback();
      })();
    } else {
      try {
        localStorage.removeItem(key);
      } catch (e) {}
      if (callback) callback();
    }
  },

  // Merge live DOM items with cached items to maintain proper chronological order
  mergeWithCache: function (domItems, cachedData, options = {}) {
    const cachedItems = cachedData?.items || [];
    const isFullySynced = !!cachedData?.isFullySynced;

    if (!cachedItems || cachedItems.length === 0) {
      return { items: domItems, hasChanges: false, isCorrupted: false };
    }
    if (!domItems || domItems.length === 0) {
      return { items: cachedItems, hasChanges: false, isCorrupted: false };
    }

    const opts = options || {};

    // Sequential forward alignment tolerating repeated prompts (e.g. "Continue", empty image turns)
    const isMatch = (a, b) =>
      a.type === b.type &&
      a.rawText === b.rawText &&
      (a.subIndex === b.subIndex || (a.subIndex === undefined && b.subIndex === undefined));

    const stripKnownPrefix = (name, typeTag) => {
      if (!name || !typeTag) return name;
      const prefix = typeTag + ' ';
      if (name.toUpperCase().startsWith(prefix.toUpperCase())) {
        return name.slice(prefix.length).trim();
      }
      return name;
    };

    // Determine whether a matched cached attachment can be upgraded in-place by a fuller live DOM filename
    const getAttachmentUpgradeInfo = (c, d) => {
      const shouldUpgradeImage =
        c.type === 'image' &&
        d.type === 'image' &&
        !!c.isDefaultName &&
        !d.isDefaultName;

      const isQuotePair =
        c.fileCategory === 'quote' ||
        d.fileCategory === 'quote' ||
        c.fileType === 'Quote' ||
        d.fileType === 'Quote';

      let shouldUpgradeFile = false;
      if (!isQuotePair && c.type === 'file' && d.type === 'file' && c.fileName && d.fileName) {
        const cLower = c.fileName.toLowerCase();
        const dLower = d.fileName.toLowerCase();
        const cHasExt = /\.[a-zA-Z0-9]{1,10}$/.test(c.fileName);
        const dHasExt = /\.[a-zA-Z0-9]{1,10}$/.test(d.fileName);
        const cCleanLower = stripKnownPrefix(c.fileName, c.fileType).toLowerCase();
        const cTruncPrefix = cLower.replace(/[.\u2026]+$/, '');
        const dBaseLower = dLower.replace(/\.[^.]+$/, '');

        if (d.fileName !== c.fileName && !cHasExt && dHasExt) {
          shouldUpgradeFile =
            dLower.startsWith(cLower + '.') ||
            dLower.startsWith(cCleanLower + '.') ||
            ((c.fileName.endsWith('...') || c.fileName.endsWith('…')) && cTruncPrefix.length >= 3 && dBaseLower.startsWith(cTruncPrefix));
        } else if (d.fileName !== c.fileName && !cHasExt && !dHasExt && cCleanLower !== cLower && dLower === cCleanLower) {
          shouldUpgradeFile = true;
        } else if (
          (d.fileCategory === 'github' || d.fileCategory === 'code') &&
          d.fileType !== c.fileType &&
          (c.fileCategory === 'file' || !c.fileCategory || c.fileType === 'File') &&
          (cLower === dLower || ((c.fileName.endsWith('...') || c.fileName.endsWith('…')) && cTruncPrefix.length >= 3 && dLower.startsWith(cTruncPrefix)))
        ) {
          shouldUpgradeFile = true;
        } else if (
          d.fileName !== c.fileName &&
          c.fileCategory === 'github' &&
          d.fileCategory === 'github' &&
          (c.fileName.endsWith('...') || c.fileName.endsWith('…')) &&
          cTruncPrefix.length >= 3 &&
          dLower.startsWith(cTruncPrefix)
        ) {
          shouldUpgradeFile = true;
        }
      }

      return { shouldUpgradeImage, shouldUpgradeFile };
    };

    // Partition flat item list into per-turn slices bounded by turn root items
    const groupIntoTurns = (list) => {
      if (!list || list.length === 0) return [];
      const turns = [];
      let start = 0;
      for (let i = 1; i < list.length; i++) {
        if (list[i].isTurnRoot !== false) {
          turns.push({
            turnIndex: turns.length,
            start,
            end: i,
            root: list[start],
            items: list.slice(start, i)
          });
          start = i;
        }
      }
      turns.push({
        turnIndex: turns.length,
        start,
        end: list.length,
        root: list[start],
        items: list.slice(start)
      });
      return turns;
    };

    const areTurnItemsEqual = (aItems, bItems) => {
      if (!aItems || !bItems || aItems.length !== bItems.length) return false;
      for (let i = 0; i < aItems.length; i++) {
        const a = aItems[i];
        const b = bItems[i];
        if (!isMatch(a, b)) return false;
        if (a.type === 'file' || a.type === 'image') {
          const { shouldUpgradeImage, shouldUpgradeFile } = getAttachmentUpgradeInfo(a, b);
          if (!shouldUpgradeImage && !shouldUpgradeFile) {
            if (
              (a.fileCategory || '') !== (b.fileCategory || '') ||
              (a.fileType || '') !== (b.fileType || '') ||
              (a.fileName || '') !== (b.fileName || '') ||
              !!a.isDefaultName !== !!b.isDefaultName
            ) {
              return false;
            }
          }
        }
      }
      return true;
    };

    const matchDomToCache = (domList, cacheList, anchor = null) => {
      const mapping = new Array(domList.length).fill(-1);
      if (domList.length === 0 || cacheList.length === 0) return { mapping, isCorrupted: false };

      // Check forward monotonic alignment across possible starting offsets in cache
      const firstDom = domList[0];
      const startCandidates = [];
      const seenStarts = new Set();
      const pushCandidate = (startDomIdx, startCacheIdx) => {
        const key = `${startDomIdx}:${startCacheIdx}`;
        if (!seenStarts.has(key)) {
          seenStarts.add(key);
          startCandidates.push({ startDomIdx, startCacheIdx });
        }
      };

      // Prioritize turn-level anchor when available so repeated turns align with bestOffset on ties
      if (
        anchor &&
        anchor.startDomIdx >= 0 &&
        anchor.startDomIdx < domList.length &&
        anchor.startCacheIdx >= 0 &&
        anchor.startCacheIdx < cacheList.length
      ) {
        pushCandidate(anchor.startDomIdx, anchor.startCacheIdx);
      }

      let foundFirstDomMatch = false;
      for (let ci = 0; ci < cacheList.length; ci++) {
        if (isMatch(cacheList[ci], firstDom)) {
          pushCandidate(0, ci);
          foundFirstDomMatch = true;
        }
      }
      if (!foundFirstDomMatch) {
        pushCandidate(0, 0);
      }

      let bestMapping = null;
      let bestMatchCount = -1;
      let anyValidOrder = false;

      for (const cand of startCandidates) {
        const candidateMap = new Array(domList.length).fill(-1);
        let cursor = cand.startCacheIdx;
        let matchCount = 0;

        for (let di = cand.startDomIdx; di < domList.length; di++) {
          const d = domList[di];
          let found = -1;
          for (let ci = cursor; ci < cacheList.length; ci++) {
            if (isMatch(cacheList[ci], d)) {
              found = ci;
              break;
            }
          }
          if (found !== -1) {
            candidateMap[di] = found;
            cursor = found + 1;
            matchCount++;
          }
        }

        // Verify matched items never collide out-of-order against unmatched earlier cache entries
        if (matchCount > bestMatchCount) {
          bestMatchCount = matchCount;
          bestMapping = candidateMap;
        }
        if (matchCount === domList.length) {
          anyValidOrder = true;
          break;
        }
      }

      if (!anyValidOrder && bestMapping) {
        // Detect genuine out-of-order corruption inside matched cache range without false positives on newly appended repeated prompts
        let firstMatchedDom = -1;
        let lastMatchedDom = -1;
        let firstMatchedCacheIdx = -1;
        let lastMatchedCacheIdx = -1;
        const matchedCacheSet = new Set();

        for (let di = 0; di < domList.length; di++) {
          const ci = bestMapping[di];
          if (ci !== -1) {
            if (firstMatchedDom === -1) {
              firstMatchedDom = di;
              firstMatchedCacheIdx = ci;
            }
            lastMatchedDom = di;
            lastMatchedCacheIdx = ci;
            matchedCacheSet.add(ci);
          }
        }

        if (firstMatchedDom !== -1) {
          let prevCacheIdx = -1;
          for (let di = 0; di < domList.length; di++) {
            const ci = bestMapping[di];
            if (ci !== -1) {
              prevCacheIdx = ci;
              continue;
            }
            // Case 1: Interior unmatched DOM item exists strictly before current matched cursor
            if (di > firstMatchedDom && di < lastMatchedDom && prevCacheIdx !== -1) {
              const earlierIdx = cacheList.findIndex((c, idx) => idx < prevCacheIdx && !matchedCacheSet.has(idx) && isMatch(c, domList[di]));
              if (earlierIdx !== -1) {
                return { mapping: bestMapping, isCorrupted: true };
              }
            }
            // Case 2: Unmatched DOM item corresponds to an unmatched cache item skipped strictly inside [firstMatchedCacheIdx, lastMatchedCacheIdx]
            if (di > firstMatchedDom) {
              const skippedInteriorIdx = cacheList.findIndex(
                (c, idx) => idx > firstMatchedCacheIdx && idx < lastMatchedCacheIdx && !matchedCacheSet.has(idx) && isMatch(c, domList[di])
              );
              if (skippedInteriorIdx !== -1) {
                return { mapping: bestMapping, isCorrupted: true };
              }
            }
          }
        }
      }

      return { mapping: bestMapping || mapping, isCorrupted: false };
    };

    // Only merge with cached items if the cache is marked as fully synced
    if (isFullySynced) {
      const cacheTurns = groupIntoTurns(cachedItems);
      const domTurns = groupIntoTurns(domItems);
      const M = cacheTurns.length;
      const N = domTurns.length;

      // Collect distinct contiguous turn-offset candidates (offset = cacheTurnIdx - domTurnIdx)
      const candidateOffsets = new Set();
      for (let c = 0; c < M; c++) {
        for (let t = 0; t < N; t++) {
          if (isMatch(cacheTurns[c].root, domTurns[t].root)) {
            candidateOffsets.add(c - t);
          }
        }
      }

      const pendingEdit = opts.pendingEdit || null;
      const isAtTop = !!opts.isAtTop;

      const scoreOffset = (offset) => {
        let matchedCount = 0;
        let maxContiguousRun = 0;
        let currentRun = 0;

        for (let t = 0; t < N; t++) {
          const c = offset + t;
          if (c >= 0 && c < M && isMatch(cacheTurns[c].root, domTurns[t].root)) {
            matchedCount++;
            currentRun++;
            if (currentRun > maxContiguousRun) {
              maxContiguousRun = currentRun;
            }
          } else {
            currentRun = 0;
          }
        }

        const matchesPendingEdit =
          pendingEdit?.editCacheTurnIdx != null &&
          pendingEdit?.editDomTurnIdx != null &&
          offset + pendingEdit.editDomTurnIdx === pendingEdit.editCacheTurnIdx;

        return { offset, matchedCount, maxContiguousRun, matchesPendingEdit };
      };

      const isBetterScore = (cand, best) => {
        if (!best) return true;
        if (cand.matchedCount !== best.matchedCount) {
          return cand.matchedCount > best.matchedCount;
        }
        if (cand.maxContiguousRun !== best.maxContiguousRun) {
          return cand.maxContiguousRun > best.maxContiguousRun;
        }
        if (cand.matchesPendingEdit !== best.matchesPendingEdit) {
          return cand.matchesPendingEdit;
        }
        if (isAtTop) {
          const candAbs = Math.abs(cand.offset);
          const bestAbs = Math.abs(best.offset);
          if (candAbs !== bestAbs) {
            return candAbs < bestAbs;
          }
          if ((cand.offset >= 0) !== (best.offset >= 0)) {
            return cand.offset >= 0;
          }
          return cand.offset > best.offset;
        }
        return cand.offset > best.offset;
      };

      let bestScore = null;
      for (const offset of candidateOffsets) {
        const candScore = scoreOffset(offset);
        if (isBetterScore(candScore, bestScore)) {
          bestScore = candScore;
        }
      }
      const bestOffset = bestScore ? bestScore.offset : null;

      let truncateAtCacheItemIdx = null;
      let forceReturnDom = false;
      let alignmentAnchor = null;
      let forceAppendDomStart = null;

      if (bestOffset !== null) {
        const turnMap = new Array(N).fill(-1);
        let firstMatchedDomT = -1;
        let lastMatchedDomT = -1;
        for (let t = 0; t < N; t++) {
          const c = bestOffset + t;
          if (c >= 0 && c < M && isMatch(cacheTurns[c].root, domTurns[t].root)) {
            turnMap[t] = c;
            if (firstMatchedDomT === -1) firstMatchedDomT = t;
            lastMatchedDomT = t;
          }
        }
        const lastMatchedCacheT = lastMatchedDomT !== -1 ? turnMap[lastMatchedDomT] : -1;
        if (firstMatchedDomT !== -1) {
          alignmentAnchor = {
            startDomIdx: domTurns[firstMatchedDomT].start,
            startCacheIdx: cacheTurns[turnMap[firstMatchedDomT]].start
          };
        }

        // Rule A: Matched prefix followed by a divergent tail indicates branch replacement/truncation
        if (lastMatchedDomT !== -1 && lastMatchedDomT < N - 1 && lastMatchedCacheT < M - 1) {
          truncateAtCacheItemIdx = cacheTurns[lastMatchedCacheT + 1].start;
        }

        // Rule B: Pending inline edit target checks (handles edited attachments and identical-text reruns)
        if (pendingEdit?.editCacheTurnIdx != null) {
          const eIdx = pendingEdit.editCacheTurnIdx;
          if (typeof eIdx === 'number' && eIdx >= 0 && eIdx < M) {
            const dIdx = eIdx - bestOffset;
            if (dIdx >= 0 && dIdx < N) {
              if (turnMap[dIdx] === -1 || !areTurnItemsEqual(cacheTurns[eIdx].items, domTurns[dIdx].items)) {
                truncateAtCacheItemIdx = Math.min(truncateAtCacheItemIdx ?? Infinity, cacheTurns[eIdx].start);
              } else if (
                eIdx < M - 1 &&
                dIdx === N - 1 &&
                (opts.isGenerating || (pendingEdit.hadTrailingTurnsInDom && opts.isAtBottom))
              ) {
                truncateAtCacheItemIdx = Math.min(truncateAtCacheItemIdx ?? Infinity, cacheTurns[eIdx + 1].start);
              }
            } else if (
              typeof pendingEdit.editDomTurnIdx === 'number' &&
              pendingEdit.editDomTurnIdx >= 0 &&
              pendingEdit.editDomTurnIdx < N &&
              bestScore.matchedCount === 1 &&
              turnMap[pendingEdit.editDomTurnIdx] !== -1 &&
              turnMap[pendingEdit.editDomTurnIdx] !== eIdx &&
              !(isAtTop && turnMap[pendingEdit.editDomTurnIdx] === 0 && eIdx > 0)
            ) {
              // Single-turn duplicate-prompt collision shifted bestOffset away from the edited turn
              truncateAtCacheItemIdx = Math.min(truncateAtCacheItemIdx ?? Infinity, cacheTurns[eIdx].start);
              forceAppendDomStart = domTurns[pendingEdit.editDomTurnIdx].start;
            }
          }
        }
      } else {
        // Zero matching turn roots between DOM and cache
        if (
          pendingEdit?.editCacheTurnIdx != null &&
          typeof pendingEdit.editCacheTurnIdx === 'number' &&
          pendingEdit.editCacheTurnIdx >= 0 &&
          pendingEdit.editCacheTurnIdx < M
        ) {
          truncateAtCacheItemIdx = cacheTurns[pendingEdit.editCacheTurnIdx].start;
        } else if (isAtTop) {
          // Turn #1 itself was edited or replaced while viewport is at the top
          forceReturnDom = true;
        }
      }

      if (forceReturnDom) {
        return {
          items: this.normalizeItems(domItems),
          hasChanges: true,
          updatedList: this.normalizeItems(domItems),
          isCorrupted: false
        };
      }

      const workingCachedItems = truncateAtCacheItemIdx != null
        ? cachedItems.slice(0, truncateAtCacheItemIdx)
        : cachedItems;

      if (truncateAtCacheItemIdx != null && workingCachedItems.length === 0) {
        return {
          items: this.normalizeItems(domItems),
          hasChanges: true,
          updatedList: this.normalizeItems(domItems),
          isCorrupted: false
        };
      }

      // Align live DOM items against working cache after any branch truncation
      const domAlignSlice = forceAppendDomStart != null ? domItems.slice(0, forceAppendDomStart) : domItems;
      const alignment = matchDomToCache(domAlignSlice, workingCachedItems, alignmentAnchor);
      if (alignment.isCorrupted) {
        console.warn('[GemiBoost] Detected out-of-order cached items. Resetting cache to restore DOM order.');
        const chatId = GemiBoost.Utils.getChatId();
        const accountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : undefined;
        if (chatId) this.clearChatCache(chatId, undefined, accountScope);
        return { items: domItems, hasChanges: false, isCorrupted: true };
      }

      let firstDomMatch = -1;
      let lastDomMatch = -1;
      const domToCacheIdx = alignment.mapping;

      for (let i = 0; i < domToCacheIdx.length; i++) {
        if (domToCacheIdx[i] !== -1) {
          if (firstDomMatch === -1) firstDomMatch = i;
          lastDomMatch = i;
        }
      }

      let updated = [...workingCachedItems];
      let hasChanges = truncateAtCacheItemIdx != null;
      let prependedCount = 0;
      const domToUpdatedIdx = new Array(domItems.length).fill(-1);

      // 1. Prepend historical items loaded at the top
      if (firstDomMatch > 0) {
        const prepended = domItems.slice(0, firstDomMatch);
        prependedCount = prepended.length;
        updated = [...prepended, ...updated];
        for (let di = 0; di < firstDomMatch; di++) {
          domToUpdatedIdx[di] = di;
        }
        hasChanges = true;
      }

      for (let di = 0; di < domToCacheIdx.length; di++) {
        if (domToCacheIdx[di] !== -1) {
          domToUpdatedIdx[di] = domToCacheIdx[di] + prependedCount;
        }
      }

      let lastMatchedTurn = null;

      if (firstDomMatch !== -1) {
        // Reconcile missing child attachments inside any matched DOM turn before appending new trailing turns
        for (const turn of domTurns) {
          let firstMatchedUpdatedIdx = -1;
          let lastMatchedUpdatedIdx = -1;
          for (let di = turn.start; di < turn.end; di++) {
            const ui = domToUpdatedIdx[di];
            if (ui !== -1) {
              if (firstMatchedUpdatedIdx === -1) firstMatchedUpdatedIdx = ui;
              lastMatchedUpdatedIdx = ui;
            }
          }
          if (firstMatchedUpdatedIdx === -1) continue;
          lastMatchedTurn = turn;

          // Resolve the corresponding turn slice [sliceStart, sliceEnd) in updated
          let sliceStart = firstMatchedUpdatedIdx;
          while (sliceStart > 0 && updated[sliceStart].isTurnRoot === false) {
            sliceStart--;
          }
          let sliceEnd = sliceStart + 1;
          while (sliceEnd < updated.length && updated[sliceEnd].isTurnRoot === false) {
            sliceEnd++;
          }
          // Guard against cross-turn ambiguity if two cached roots fell inside one DOM turn
          if (lastMatchedUpdatedIdx >= sliceEnd) continue;

          // Reconcile any missing child attachment rows (isTurnRoot === false) into [sliceStart, sliceEnd) in order
          const claimedUpdatedIndices = new Set();
          for (let di = turn.start; di < turn.end; di++) {
            const ui = domToUpdatedIdx[di];
            if (ui >= sliceStart && ui < sliceEnd) {
              claimedUpdatedIndices.add(ui);
            }
          }

          let insertCursor = updated[sliceStart].isTurnRoot !== false ? sliceStart + 1 : sliceStart;
          for (let di = turn.start; di < turn.end; di++) {
            const ui = domToUpdatedIdx[di];
            if (ui >= sliceStart && ui < sliceEnd) {
              insertCursor = Math.max(insertCursor, ui + 1);
              continue;
            }

            const d = domItems[di];
            if (ui === -1 && d.isTurnRoot === false) {
              // Check if an unclaimed equivalent item already exists in this cached turn slice
              let existingIdx = -1;
              for (let k = sliceStart; k < sliceEnd; k++) {
                if (!claimedUpdatedIndices.has(k) && isMatch(updated[k], d)) {
                  existingIdx = k;
                  break;
                }
              }

              if (existingIdx !== -1) {
                domToUpdatedIdx[di] = existingIdx;
                claimedUpdatedIndices.add(existingIdx);
                insertCursor = Math.max(insertCursor, existingIdx + 1);
              } else {
                const insertPos = Math.max(insertCursor, updated[sliceStart].isTurnRoot !== false ? sliceStart + 1 : sliceStart);
                updated.splice(insertPos, 0, { ...d, isTurnRoot: false });
                sliceEnd++;

                // Shift tracked indices at or after the insertion point
                for (let k = 0; k < domToUpdatedIdx.length; k++) {
                  if (domToUpdatedIdx[k] >= insertPos) {
                    domToUpdatedIdx[k]++;
                  }
                }
                const shiftedClaimed = new Set();
                for (const cIdx of claimedUpdatedIndices) {
                  shiftedClaimed.add(cIdx >= insertPos ? cIdx + 1 : cIdx);
                }
                claimedUpdatedIndices.clear();
                for (const cIdx of shiftedClaimed) {
                  claimedUpdatedIndices.add(cIdx);
                }

                domToUpdatedIdx[di] = insertPos;
                claimedUpdatedIndices.add(insertPos);
                insertCursor = insertPos + 1;
                hasChanges = true;
              }
            }
          }
        }

        // 2. Append new user turns sent after the last matched turn
        const appendStart = lastMatchedTurn ? lastMatchedTurn.end : (lastDomMatch + 1);
        if (lastDomMatch !== -1 && appendStart < domItems.length) {
          const baseIdx = updated.length;
          const appended = domItems.slice(appendStart);
          updated = [...updated, ...appended];
          for (let offset = 0; offset < appended.length; offset++) {
            domToUpdatedIdx[appendStart + offset] = baseIdx + offset;
          }
          hasChanges = true;
        }
      }

      // 3. Fallback: Only append unmatched DOM items when anchored by an explicit edit/truncation.
      //    An unanchored zero-overlap mismatch (e.g. remote turns pushed all cached turns off-DOM,
      //    or unexpected stale DOM) must never be blindly concatenated onto the tail of cachedItems.
      if (firstDomMatch === -1 && domItems.length > 0) {
        const hasExplicitAppendAnchor =
          truncateAtCacheItemIdx != null ||
          forceAppendDomStart != null;

        if (!hasExplicitAppendAnchor) {
          return {
            items: this.normalizeItems(domItems),
            hasChanges: false,
            isCorrupted: false
          };
        }

        const usedCacheIdx = new Set();
        const newItems = [];
        const newDomIndices = [];
        const appendOnlyFrom = forceAppendDomStart != null ? forceAppendDomStart : domItems.length;
        domItems.forEach((d, di) => {
          const found = di < appendOnlyFrom
            ? workingCachedItems.findIndex((c, idx) => !usedCacheIdx.has(idx) && isMatch(c, d))
            : -1;
          if (found !== -1) {
            usedCacheIdx.add(found);
            domToUpdatedIdx[di] = found + prependedCount;
          } else {
            newItems.push(d);
            newDomIndices.push(di);
          }
        });
        if (newItems.length > 0) {
          const baseIdx = updated.length;
          updated = [...updated, ...newItems];
          newDomIndices.forEach((di, offset) => {
            domToUpdatedIdx[di] = baseIdx + offset;
          });
          hasChanges = true;
        }
      }

      // Upgrade matched image and file items when live DOM resolves a fuller filename
      const matchedCacheIndicesForDom = new Set();
      for (let di = 0; di < domItems.length; di++) {
        const d = domItems[di];
        const idx = domToUpdatedIdx[di];
        if (idx !== -1 && idx < updated.length) {
          matchedCacheIndicesForDom.add(idx);
          const c = updated[idx];
          const { shouldUpgradeImage, shouldUpgradeFile } = getAttachmentUpgradeInfo(c, d);

          if (shouldUpgradeImage || shouldUpgradeFile) {
            updated[idx] = {
              ...c,
              fileType: d.fileType,
              fileCategory: d.fileCategory || c.fileCategory,
              fileName: d.fileName,
              display: d.display,
              title: d.title,
              isDefaultName: false,
              imageIndex: d.imageIndex,
              totalImages: d.totalImages
            };
            hasChanges = true;
          }
        }
      }

      if (hasChanges) {
        updated = this.normalizeItems(updated);
      }

      const finalItems = updated.map((c, idx) => ({
        ...c,
        isOffDOM: !matchedCacheIndicesForDom.has(idx)
      }));

      return { items: this.normalizeItems(finalItems), hasChanges, updatedList: updated, isCorrupted: false };
    }

    // If cache is not fully synced, DOM is the authoritative source
    return { items: this.normalizeItems(domItems), hasChanges: false, isCorrupted: false };
  },

  STORAGE_KEY_SETTINGS: GemiBoost.Config.SETTINGS.STORAGE_KEY,

  // Default export preferences
  DEFAULT_EXPORT_SETTINGS: GemiBoost.Config.SETTINGS.DEFAULTS,

  _getLegacySettingKeys: function () {
    return Array.isArray(GemiBoost.Config?.SETTINGS?.LEGACY_KEYS)
      ? GemiBoost.Config.SETTINGS.LEGACY_KEYS
      : [
          'includeLink',
          'includeAccount',
          'includePromptNumber',
          'enableNotifications',
          'obsidianFolder',
          'obsidianVault',
          'obsidianSilent',
          'obsidianPromptFolder',
          'obsidianFolderHistory'
        ];
  },

  _loadSettingsFromLocalStorage: function (key, defaults) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = { ...defaults, ...JSON.parse(raw) };
        delete parsed.includeThinking;
        delete parsed.includeVideosInZip;
        parsed.obsidianDuplicatePolicy = parsed.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite';
        return parsed;
      }
    } catch (e) {}
    return { ...defaults };
  },

  // Load export settings from local cache (chrome.storage.local)
  loadExportSettings: function (callback) {
    const defaults = this.DEFAULT_EXPORT_SETTINGS;
    const key = this.STORAGE_KEY_SETTINGS;
    const legacyKeys = this._getLegacySettingKeys();

    if (this.isContextValid()) {
      try {
        chrome.storage.local.get([key, ...legacyKeys], (res) => {
          if (typeof chrome !== 'undefined' && chrome.runtime?.lastError) {
            return callback(this._loadSettingsFromLocalStorage(key, defaults));
          }
          if (!res) return callback({ ...defaults });

          const presentLegacyKeys = legacyKeys.filter((lk) => Object.prototype.hasOwnProperty.call(res, lk));

          if (res[key] && typeof res[key] === 'object') {
            const merged = { ...defaults, ...res[key] };
            delete merged.includeThinking;
            delete merged.includeVideosInZip;
            merged.obsidianBundleAssets = !!merged.obsidianBundleAssets;
            merged.obsidianZipFallback = !!merged.obsidianZipFallback;
            merged.obsidianVaultDirName = typeof merged.obsidianVaultDirName === 'string' ? merged.obsidianVaultDirName : '';
            merged.obsidianDuplicatePolicy = merged.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite';
            let backfilled = false;
            if (!Array.isArray(res[key].obsidianFolderHistory) && Array.isArray(res.obsidianFolderHistory)) {
              merged.obsidianFolderHistory = res.obsidianFolderHistory;
              backfilled = true;
            }
            if (res[key].obsidianSilent === undefined && res.obsidianSilent !== undefined) {
              merged.obsidianSilent = !!res.obsidianSilent;
              backfilled = true;
            }
            if (presentLegacyKeys.length > 0) {
              if (backfilled) {
                chrome.storage.local.set({ [key]: merged }, () => {
                  if (!chrome.runtime?.lastError) {
                    chrome.storage.local.remove(presentLegacyKeys, () => {
                      if (!chrome.runtime?.lastError) this._legacySettingsCleaned = true;
                    });
                  }
                });
              } else {
                chrome.storage.local.remove(presentLegacyKeys, () => {
                  if (!chrome.runtime?.lastError) this._legacySettingsCleaned = true;
                });
              }
            } else {
              this._legacySettingsCleaned = true;
            }
            return callback(merged);
          }

          if (presentLegacyKeys.length > 0) {
            const migrated = {
              ...defaults,
              includeLink: res.includeLink !== undefined ? !!res.includeLink : defaults.includeLink,
              includeAccount: res.includeAccount !== undefined ? !!res.includeAccount : defaults.includeAccount,
              includePromptNumber: res.includePromptNumber !== undefined ? !!res.includePromptNumber : defaults.includePromptNumber,
              enableNotifications: res.enableNotifications !== undefined ? !!res.enableNotifications : defaults.enableNotifications,
              obsidianFolder: res.obsidianFolder !== undefined ? String(res.obsidianFolder) : defaults.obsidianFolder,
              obsidianVault: res.obsidianVault !== undefined ? String(res.obsidianVault) : defaults.obsidianVault,
              obsidianSilent: res.obsidianSilent !== undefined ? !!res.obsidianSilent : defaults.obsidianSilent,
              obsidianPromptFolder: res.obsidianPromptFolder !== undefined ? !!res.obsidianPromptFolder : defaults.obsidianPromptFolder,
              obsidianFolderHistory: Array.isArray(res.obsidianFolderHistory) ? res.obsidianFolderHistory : defaults.obsidianFolderHistory
            };
            chrome.storage.local.set({ [key]: migrated }, () => {
              if (!chrome.runtime?.lastError) {
                chrome.storage.local.remove(presentLegacyKeys, () => {
                  if (!chrome.runtime?.lastError) this._legacySettingsCleaned = true;
                });
              }
            });
            return callback(migrated);
          }

          this._legacySettingsCleaned = true;
          callback({ ...defaults });
        });
      } catch (e) {
        callback(this._loadSettingsFromLocalStorage(key, defaults));
      }
    } else {
      callback(this._loadSettingsFromLocalStorage(key, defaults));
    }
  },

  // Save export settings to local cache (chrome.storage.local) as a single canonical object key
  saveExportSettings: function (settings, callback) {
    const key = this.STORAGE_KEY_SETTINGS;
    const legacyKeys = this._getLegacySettingKeys();
    const toSave = {
      includeLink: !!settings.includeLink,
      includeAccount: !!settings.includeAccount,
      includePromptNumber: settings.includePromptNumber !== undefined ? !!settings.includePromptNumber : true,
      bundleAssets: settings.bundleAssets !== undefined ? !!settings.bundleAssets : true,
      enableNotifications: settings.enableNotifications !== undefined ? !!settings.enableNotifications : true,
      obsidianFolder: settings.obsidianFolder !== undefined ? String(settings.obsidianFolder) : 'Gemini',
      obsidianVault: settings.obsidianVault !== undefined ? String(settings.obsidianVault) : '',
      obsidianSilent: settings.obsidianSilent !== undefined ? !!settings.obsidianSilent : true,
      obsidianPromptFolder: settings.obsidianPromptFolder !== undefined ? !!settings.obsidianPromptFolder : true,
      obsidianFolderHistory: Array.isArray(settings.obsidianFolderHistory) ? settings.obsidianFolderHistory : ['Gemini'],
      obsidianBundleAssets: !!settings.obsidianBundleAssets,
      obsidianZipFallback: !!settings.obsidianZipFallback,
      obsidianVaultDirName: typeof settings.obsidianVaultDirName === 'string' ? settings.obsidianVaultDirName : '',
      obsidianDuplicatePolicy: settings.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite'
    };

    if (this.isContextValid()) {
      try {
        chrome.storage.local.set({ [key]: toSave }, () => {
          const lastError = typeof chrome !== 'undefined' ? chrome.runtime?.lastError : null;
          if (lastError) {
            console.warn('[GemiBoost] Failed to save export settings:', lastError);
          } else if (!this._legacySettingsCleaned && legacyKeys.length > 0) {
            chrome.storage.local.remove(legacyKeys, () => {
              if (typeof chrome === 'undefined' || !chrome.runtime?.lastError) {
                this._legacySettingsCleaned = true;
              }
            });
          }
          if (callback) callback();
        });
      } catch (e) {
        try {
          localStorage.setItem(key, JSON.stringify(toSave));
        } catch (err) {}
        if (callback) callback();
      }
    } else {
      try {
        localStorage.setItem(key, JSON.stringify(toSave));
      } catch (e) {}
      if (callback) callback();
    }
  },

  // Record a folder to recent history (up to 5 folders, deduplicated)
  addObsidianFolderHistory: function (folder, callback) {
    if (!folder || typeof folder !== 'string') {
      if (callback) callback();
      return;
    }
    const cleanFolder = folder.trim().replace(/^[\/\\\\]+|[\/\\\\]+$/g, '');
    if (!cleanFolder) {
      if (callback) callback();
      return;
    }

    this.loadExportSettings((settings) => {
      let history = Array.isArray(settings.obsidianFolderHistory) ? settings.obsidianFolderHistory.slice() : ['Gemini'];
      // Filter out existing and put to front
      history = [cleanFolder, ...history.filter((f) => f.toLowerCase() !== cleanFolder.toLowerCase())].slice(0, 5);
      settings.obsidianFolderHistory = history;
      this.saveExportSettings(settings, callback);
    });
  },

  // IndexedDB store for persisting FileSystemDirectoryHandle across sessions on Gemini origin
  ObsidianVault: {
    DB_NAME: 'gemiboost_obsidian_vault',
    STORE_NAME: 'handles',
    HANDLE_KEY: 'default_vault',
    DB_VERSION: 1,

    isSupported: function () {
      return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
    },

    _openDb: function () {
      return new Promise((resolve) => {
        if (typeof indexedDB === 'undefined') {
          resolve(null);
          return;
        }
        try {
          const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (db && !db.objectStoreNames.contains(this.STORE_NAME)) {
              db.createObjectStore(this.STORE_NAME);
            }
          };
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
        } catch (e) {
          resolve(null);
        }
      });
    },

    getHandle: async function () {
      const db = await this._openDb();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(this.STORE_NAME, 'readonly');
          const store = tx.objectStore(this.STORE_NAME);
          const req = store.get(this.HANDLE_KEY);
          req.onsuccess = () => {
            const handle = req.result;
            if (
              handle &&
              handle.kind === 'directory' &&
              typeof handle.queryPermission === 'function'
            ) {
              resolve(handle);
            } else {
              resolve(null);
            }
          };
          req.onerror = () => resolve(null);
          tx.oncomplete = () => {
            try { db.close(); } catch (e) {}
          };
          tx.onabort = () => {
            try { db.close(); } catch (e) {}
            resolve(null);
          };
        } catch (e) {
          try { db.close(); } catch (err) {}
          resolve(null);
        }
      });
    },

    saveHandle: async function (dirHandle) {
      if (!dirHandle || dirHandle.kind !== 'directory') return false;
      const db = await this._openDb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(this.STORE_NAME, 'readwrite');
          const store = tx.objectStore(this.STORE_NAME);
          store.put(dirHandle, this.HANDLE_KEY);
          tx.oncomplete = () => {
            try { db.close(); } catch (e) {}
            resolve(true);
          };
          tx.onerror = () => {
            try { db.close(); } catch (e) {}
            resolve(false);
          };
          tx.onabort = () => {
            try { db.close(); } catch (e) {}
            resolve(false);
          };
        } catch (e) {
          try { db.close(); } catch (err) {}
          resolve(false);
        }
      });
    },

    clearHandle: async function () {
      const db = await this._openDb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(this.STORE_NAME, 'readwrite');
          const store = tx.objectStore(this.STORE_NAME);
          store.delete(this.HANDLE_KEY);
          tx.oncomplete = () => {
            try { db.close(); } catch (e) {}
            resolve(true);
          };
          tx.onerror = () => {
            try { db.close(); } catch (e) {}
            resolve(false);
          };
          tx.onabort = () => {
            try { db.close(); } catch (e) {}
            resolve(false);
          };
        } catch (e) {
          try { db.close(); } catch (err) {}
          resolve(false);
        }
      });
    },

    getPermissionState: async function (dirHandle) {
      if (!dirHandle || typeof dirHandle.queryPermission !== 'function') {
        return 'none';
      }
      try {
        const state = await dirHandle.queryPermission({ mode: 'readwrite' });
        if (state === 'granted' || state === 'prompt' || state === 'denied') {
          return state;
        }
        return 'denied';
      } catch (e) {
        return 'denied';
      }
    },

    verifyPermission: async function (dirHandle, requestIfNeeded = false) {
      if (!dirHandle || typeof dirHandle.queryPermission !== 'function') {
        return false;
      }
      try {
        const current = await dirHandle.queryPermission({ mode: 'readwrite' });
        if (current === 'granted') return true;
        if (!requestIfNeeded || typeof dirHandle.requestPermission !== 'function') {
          return false;
        }
        const requested = await dirHandle.requestPermission({ mode: 'readwrite' });
        return requested === 'granted';
      } catch (e) {
        return false;
      }
    }
  }
};
