// content-extractor.js
// Centralized DOM parser and extractor for Gemini Web conversations and TOC items

window.GemiBoost = window.GemiBoost || {};

GemiBoost.Extractor = {
  MAX_IMAGE_FILENAME_MAP_SIZE: 2000,
  MAX_USER_FILE_URLS: 1000,
  imageFilenameMap: new Map(),
  userFileUrlEntries: [],
  _userFileUrlMap: new Map(),
  _onImageFilenamesUpdated: null,
  _interceptorBridgeBound: false,

  // Identify generic UI placeholder labels vs real image filenames
  isPlaceholderImageLabel: function (val) {
    if (GemiBoost.Utils && typeof GemiBoost.Utils.isPlaceholderImageLabel === 'function') {
      return GemiBoost.Utils.isPlaceholderImageLabel(val);
    }
    return !val || typeof val !== 'string' || !val.trim();
  },

  // Strip localized UI action prefixes before inspecting attachment filenames
  _stripAttachmentActionPrefix: function (label) {
    if (GemiBoost.Utils && typeof GemiBoost.Utils.stripAttachmentActionPrefix === 'function') {
      return GemiBoost.Utils.stripAttachmentActionPrefix(label);
    }
    return typeof label === 'string' ? label.trim() : '';
  },

  // Set key in bounded Map to avoid unbounded growth over long sessions
  _setBoundedImageFilename: function (key, value) {
    if (!key) return false;
    if (this.imageFilenameMap.get(key) === value) return false;
    if (!this.imageFilenameMap.has(key) && this.imageFilenameMap.size >= this.MAX_IMAGE_FILENAME_MAP_SIZE) {
      const oldestKey = this.imageFilenameMap.keys().next().value;
      if (oldestKey !== undefined) {
        this.imageFilenameMap.delete(oldestKey);
      }
    }
    this.imageFilenameMap.set(key, value);
    return true;
  },

  // Normalize image URL by stripping query params, hash fragments, and FIFE trailing options
  normalizeImageUrl: function (url) {
    if (!url || typeof url !== 'string') return '';
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;
    return url.split('#')[0].split('?')[0].replace(/=[^/]+$/, '');
  },

  // Register intercepted URL -> filename mappings and return true if anything changed
  registerImageFilenames: function (entries) {
    if (!Array.isArray(entries) || entries.length === 0) return false;
    let hasUpdates = false;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || typeof entry.url !== 'string' || typeof entry.fileName !== 'string') continue;
      const cleanName = entry.fileName.trim();
      if (!cleanName || this.isPlaceholderImageLabel(cleanName)) continue;

      if (this._setBoundedImageFilename(entry.url, cleanName)) {
        hasUpdates = true;
      }
      const normalized = this.normalizeImageUrl(entry.url);
      if (normalized && this._setBoundedImageFilename(normalized, cleanName)) {
        hasUpdates = true;
      }
    }
    return hasUpdates;
  },

  // Look up intercepted filename for a DOM image src
  lookupImageFilename: function (url) {
    if (!url || typeof url !== 'string') return '';
    const direct = this.imageFilenameMap.get(url);
    if (direct) return direct;
    const normalized = this.normalizeImageUrl(url);
    return normalized ? (this.imageFilenameMap.get(normalized) || '') : '';
  },

  // Parse lowercase full name, stem, and extension from a filename
  _parseUserFileNameParts: function (fileName) {
    const clean = typeof fileName === 'string' ? fileName.trim() : '';
    const lowerFull = clean.toLowerCase();
    const dotIdx = lowerFull.lastIndexOf('.');
    if (dotIdx > 0 && lowerFull.length - dotIdx <= 12) {
      return {
        lowerFull,
        lowerStem: lowerFull.slice(0, dotIdx),
        ext: lowerFull.slice(dotIdx + 1)
      };
    }
    return {
      lowerFull,
      lowerStem: lowerFull,
      ext: ''
    };
  },

  // Register intercepted user-uploaded file download URLs in a bounded FIFO store
  registerUserFileUrls: function (entries) {
    if (!Array.isArray(entries) || entries.length === 0) return false;
    let hasUpdates = false;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || typeof entry.url !== 'string' || !entry.url) continue;

      const cleanName = typeof entry.fileName === 'string' ? entry.fileName.trim() : '';
      const cleanChatId = typeof entry.chatId === 'string' ? entry.chatId : '';
      const existing = this._userFileUrlMap.get(entry.url);

      if (
        existing &&
        existing.fileName === cleanName &&
        (existing.chatId === cleanChatId || !cleanChatId)
      ) {
        continue;
      }

      if (!existing && this._userFileUrlMap.size >= this.MAX_USER_FILE_URLS) {
        const oldestKey = this._userFileUrlMap.keys().next().value;
        if (oldestKey !== undefined) {
          this._userFileUrlMap.delete(oldestKey);
          const idx = this.userFileUrlEntries.findIndex((item) => item.url === oldestKey);
          if (idx !== -1) {
            this.userFileUrlEntries.splice(idx, 1);
          }
        }
      }

      const resolvedName = cleanName || existing?.fileName || '';
      const resolvedChatId = cleanChatId || existing?.chatId || '';
      const parts = this._parseUserFileNameParts(resolvedName);
      const record = {
        url: entry.url,
        fileName: resolvedName,
        chatId: resolvedChatId,
        lowerFull: parts.lowerFull,
        lowerStem: parts.lowerStem,
        ext: parts.ext
      };

      this._userFileUrlMap.set(entry.url, record);
      if (existing) {
        const idx = this.userFileUrlEntries.findIndex((item) => item.url === entry.url);
        if (idx !== -1) {
          this.userFileUrlEntries[idx] = record;
        } else {
          this.userFileUrlEntries.push(record);
        }
      } else {
        this.userFileUrlEntries.push(record);
      }
      hasUpdates = true;
    }

    return hasUpdates;
  },

  // Create a per-export matcher strictly scoped to the current chatId
  createUserFileMatcher: function (chatId = '') {
    const normalizedChatId = typeof chatId === 'string' ? chatId : '';
    const allEntries = this.userFileUrlEntries.slice();
    const chatScoped = normalizedChatId ? allEntries.filter((e) => e.chatId === normalizedChatId) : [];
    const unrouted = allEntries.filter((e) => !e.chatId);
    const pool = normalizedChatId ? (chatScoped.length > 0 ? chatScoped : unrouted) : unrouted;
    const usedUrls = new Set();

    const EXT_ALIASES = {
      jpg: ['jpg', 'jpeg'],
      jpeg: ['jpg', 'jpeg'],
      htm: ['htm', 'html'],
      html: ['htm', 'html'],
      yml: ['yml', 'yaml'],
      yaml: ['yml', 'yaml'],
      md: ['md', 'markdown'],
      markdown: ['md', 'markdown'],
      tif: ['tif', 'tiff'],
      tiff: ['tif', 'tiff'],
      xls: ['xls', 'xlsx'],
      ppt: ['ppt', 'pptx']
    };

    const BROAD_EXT_GROUPS = {
      doc: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'pdf'],
      text: ['txt', 'md', 'markdown', 'rtf', 'log', 'tex', 'doc', 'docx'],
      code: [
        'py', 'js', 'ts', 'jsx', 'tsx', 'html', 'htm', 'css', 'scss', 'sass',
        'json', 'yaml', 'yml', 'xml', 'sql', 'sh', 'bash', 'zsh', 'c', 'cpp',
        'cc', 'cxx', 'h', 'hpp', 'java', 'go', 'rs', 'php', 'rb', 'swift',
        'kt', 'kts', 'dart', 'scala', 'r', 'lua', 'vue', 'svelte', 'ipynb'
      ],
      table: ['csv', 'xlsx', 'xls', 'tsv', 'parquet', 'feather', 'ods'],
      archive: ['zip', 'tar', 'gz', 'tgz', 'rar', '7z', 'bz2', 'xz']
    };

    const NON_EXT_TYPES = new Set([
      'file', 'document', 'code', 'text', 'table', 'archive', 'folder', 'quote', 'github', 'sheet', 'slide'
    ]);

    const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const take = (entry, fallbackName) => {
      usedUrls.add(entry.url);
      return {
        url: entry.url,
        resolvedFileName: entry.fileName || fallbackName || ''
      };
    };

    return {
      match: (fMeta) => {
        if (!fMeta || pool.length === 0) return null;

        const rawFull = String(fMeta.fullFileName || fMeta.fileName || fMeta.visibleName || '').trim();
        const rawName = String(fMeta.fileName || '').trim();
        const rawVisible = String(fMeta.visibleName || '').trim();
        const rawType = String(fMeta.fileType || fMeta.ext || '').trim();
        const lowerType = rawType.toLowerCase();

        const explicitExtMatch = rawFull.match(/\.([a-zA-Z0-9]{1,10})$/);
        const hasExplicitDomExt = Boolean(explicitExtMatch && !/^\d+$/.test(explicitExtMatch[1]));
        const domExt = hasExplicitDomExt ? explicitExtMatch[1].toLowerCase() : '';

        const rawBaseStem = (rawName || rawVisible || rawFull).trim();
        let cleanStem = rawBaseStem;
        let inferredBadgeExt = '';
        let strippedByRawType = false;
        if (rawType && !['file', 'document'].includes(lowerType)) {
          const leadingTypeRe = new RegExp(`^${escapeRegExp(rawType)}\\s+`, 'i');
          if (leadingTypeRe.test(cleanStem)) {
            const stripped = cleanStem.replace(leadingTypeRe, '').trim();
            if (stripped) {
              cleanStem = stripped;
              strippedByRawType = true;
            }
          }
        }
        if (!strippedByRawType && (!rawType || NON_EXT_TYPES.has(lowerType))) {
          const genericBadgeMatch = cleanStem.match(
            /^(PDF|CSV|TSV|XLSX|XLS|DOCX|DOC|PPTX|PPT|TXT|MD|PY|JS|TS|JSX|TSX|JSON|XML|YAML|YML|HTML|HTM|CSS|SQL|SH|ZIP|TAR|GZ|7Z|RAR)\s+(.+)$/i
          );
          if (genericBadgeMatch && genericBadgeMatch[2].trim()) {
            inferredBadgeExt = genericBadgeMatch[1].toLowerCase();
            cleanStem = genericBadgeMatch[2].trim();
          }
        }
        const hadEllipsisBeforeStrip = /(?:\.\.\.|…)/.test(cleanStem);
        const hadRawEllipsisBeforeStrip = /(?:\.\.\.|…)/.test(rawBaseStem);
        let rawCleanStem = rawBaseStem;
        if (hasExplicitDomExt) {
          const trailingExtRe = new RegExp(`\\.${escapeRegExp(domExt)}$`, 'i');
          cleanStem = cleanStem.replace(trailingExtRe, '').trim();
          rawCleanStem = rawCleanStem.replace(trailingExtRe, '').trim();
        }
        const lowerStem = cleanStem.toLowerCase();
        const rawLowerStem = rawCleanStem.toLowerCase();
        const preferredType = (lowerType && !NON_EXT_TYPES.has(lowerType)) ? lowerType : inferredBadgeExt;

        const fullCandidates = Array.from(
          new Set([rawFull, rawName, rawVisible].filter(Boolean).map((s) => s.toLowerCase()))
        );
        const available = pool.filter((entry) => !usedUrls.has(entry.url));
        if (available.length === 0) return null;

        // Tier 1: Exact full filename match
        for (const cand of fullCandidates) {
          const hit = available.find((entry) => entry.lowerFull && entry.lowerFull === cand);
          if (hit) return take(hit, rawFull);
        }

        // Tier 2: Reconstruct stem + DOM extension when DOM omits suffix
        if (lowerStem && preferredType) {
          const assembled = `${lowerStem}.${preferredType}`;
          const hit = available.find((entry) => entry.lowerFull === assembled);
          if (hit) return take(hit, rawFull);
        }

        const isCompatibleExt = (entryExt) => {
          if (hasExplicitDomExt) {
            return entryExt === domExt || Boolean(EXT_ALIASES[domExt]?.includes(entryExt));
          }
          if (!lowerType || lowerType === 'file' || lowerType === 'document') {
            return true;
          }
          if (BROAD_EXT_GROUPS[lowerType]) {
            return BROAD_EXT_GROUPS[lowerType].includes(entryExt);
          }
          return entryExt === lowerType || Boolean(EXT_ALIASES[lowerType]?.includes(entryExt));
        };

        // Tier 3: Stem match with extension compatibility guard (prefer exact/stripped match, fallback to unstripped stem)
        if (lowerStem) {
          const stemMatches = available.filter((entry) => entry.lowerStem && entry.lowerStem === lowerStem);
          if (stemMatches.length > 0) {
            const targetExt = domExt || preferredType;
            if (targetExt) {
              const exactExtHit = stemMatches.find((entry) => entry.ext === targetExt);
              if (exactExtHit) return take(exactExtHit, rawFull);
            }
          }
        }
        if (rawLowerStem && rawLowerStem !== lowerStem) {
          const rawStemMatches = available.filter((entry) => entry.lowerStem && entry.lowerStem === rawLowerStem);
          if (rawStemMatches.length > 0) {
            const targetExt = domExt || (lowerType && !NON_EXT_TYPES.has(lowerType) ? lowerType : '');
            if (targetExt) {
              const exactRawHit = rawStemMatches.find((entry) => entry.ext === targetExt);
              if (exactRawHit) return take(exactRawHit, rawFull);
            }
            const compatRawHit = rawStemMatches.find((entry) => isCompatibleExt(entry.ext));
            if (compatRawHit) return take(compatRawHit, rawFull);
          }
        }
        if (lowerStem) {
          const stemMatches = available.filter((entry) => entry.lowerStem && entry.lowerStem === lowerStem);
          if (stemMatches.length > 0) {
            const compatHit = stemMatches.find((entry) => isCompatibleExt(entry.ext));
            if (compatHit) return take(compatHit, rawFull);
          }
        }

        // Tier 4: Ellipsis-truncated DOM filename match (trailing or middle ellipsis, with or without explicit extension)
        const normalizeEllipsisCandidate = (stem, hadEllipsis) => {
          const trimmed = typeof stem === 'string' ? stem.trim() : '';
          if (!trimmed) return '';
          if (/(?:\.\.\.|…)/.test(trimmed)) return trimmed;
          // Restore 3rd dot when stripping .ext from "foo...mp4" leaves trailing ".."
          if (hadEllipsis && trimmed.endsWith('..')) {
            return `${trimmed}.`;
          }
          return '';
        };
        const ellipsisCandidates = Array.from(
          new Set(
            [
              normalizeEllipsisCandidate(cleanStem, hadEllipsisBeforeStrip),
              normalizeEllipsisCandidate(rawCleanStem, hadRawEllipsisBeforeStrip)
            ].filter(Boolean)
          )
        );
        for (const cand of ellipsisCandidates) {
          const trimmedCand = cand.toLowerCase();
          let prefixMatches = [];
          if (trimmedCand.endsWith('...') || trimmedCand.endsWith('…')) {
            const prefix = trimmedCand.replace(/[.\u2026]+$/, '').trim();
            if (prefix.length >= 3) {
              prefixMatches = available.filter(
                (entry) =>
                  (entry.lowerStem && entry.lowerStem.startsWith(prefix)) ||
                  (entry.lowerFull && entry.lowerFull.startsWith(prefix))
              );
            }
          } else {
            const parts = trimmedCand.split(/\s*(?:\.\.\.|…)\s*/);
            const prefix = (parts[0] || '').trim();
            const suffix = (parts[parts.length - 1] || '').trim();
            if (prefix.length >= 3 && suffix.length >= 2) {
              prefixMatches = available.filter(
                (entry) =>
                  (entry.lowerStem && entry.lowerStem.startsWith(prefix) && entry.lowerStem.endsWith(suffix)) ||
                  (entry.lowerFull && entry.lowerFull.startsWith(prefix) && entry.lowerFull.endsWith(suffix))
              );
            }
          }

          if (prefixMatches.length > 0) {
            const targetExt = domExt || preferredType;
            if (targetExt) {
              const exactExtHit = prefixMatches.find((entry) => entry.ext === targetExt);
              if (exactExtHit) return take(exactExtHit, rawFull);
            }
            const compatHit = prefixMatches.find((entry) => isCompatibleExt(entry.ext));
            if (compatHit) return take(compatHit, rawFull);
          }
        }

        return null;
      }
    };
  },

  rpcActivity: { inFlightCount: 0, lastPhase: 'idle', lastUpdatedAt: 0 },
  _rpcActivityListeners: new Set(),
  _pageAccountInfo: null,
  _pageAccountWaiters: [],

  // Return latest batchexecute RPC activity snapshot from MAIN world
  getRpcActivity: function () {
    return this.rpcActivity;
  },

  // Clear transient MAIN-world account info and settle any pending waiters
  clearPageAccountInfo: function () {
    this._pageAccountInfo = null;
    if (this._pageAccountWaiters.length > 0) {
      const waiters = this._pageAccountWaiters.splice(0);
      waiters.forEach((finish) => {
        try {
          finish(null);
        } catch (e) {}
      });
    }
  },

  // Request active page account email from MAIN-world WIZ_global_data bridge
  requestPageAccount: function () {
    if (typeof window === 'undefined' || typeof window.postMessage !== 'function') return;
    try {
      window.postMessage(
        {
          source: 'gemiboost-isolated',
          type: 'REQUEST_PAGE_ACCOUNT'
        },
        window.location.origin
      );
    } catch (e) {}
  },

  // Request active page account email on demand and wait briefly for MAIN-world reply
  ensurePageAccount: function (timeoutMs = 50) {
    if (typeof window === 'undefined' || typeof window.postMessage !== 'function') {
      return Promise.resolve(null);
    }
    this.initImageFilenameBridge();

    const activeUrlIndex = GemiBoost.Utils?.getAccountIndex
      ? GemiBoost.Utils.getAccountIndex()
      : null;
    if (this._getMatchedPageAccountEmail(activeUrlIndex, '')) {
      return Promise.resolve(this._pageAccountInfo);
    }

    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const finish = (info) => {
        if (settled) return;
        settled = true;
        if (timer !== null) clearTimeout(timer);
        const idx = this._pageAccountWaiters.indexOf(finish);
        if (idx !== -1) this._pageAccountWaiters.splice(idx, 1);
        resolve(info || null);
      };
      this._pageAccountWaiters.push(finish);
      timer = setTimeout(() => finish(this._pageAccountInfo), timeoutMs);
      this.requestPageAccount();
    });
  },

  // Subscribe to MAIN-world RPC activity changes (returns unsubscribe handler)
  onRpcActivityChange: function (listener) {
    if (typeof listener !== 'function') return () => {};
    this._rpcActivityListeners.add(listener);
    return () => this._rpcActivityListeners.delete(listener);
  },

  // Register callback notified when asynchronous RPC interception yields new image filenames
  setOnImageFilenamesUpdated: function (callback) {
    this._onImageFilenamesUpdated = typeof callback === 'function' ? callback : null;
  },

  // Bind postMessage bridge with the MAIN world RPC interceptor and request buffered state
  initImageFilenameBridge: function () {
    if (this._interceptorBridgeBound || typeof window === 'undefined' || !window.addEventListener) return;
    this._interceptorBridgeBound = true;

    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.source !== 'gemiboost-main') return;

      if (data.type === 'PAGE_ACCOUNT') {
        const rawEmail = typeof data.email === 'string' ? data.email.trim() : '';
        const match = rawEmail.match(/^([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/);
        if (match && !/\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif)$/i.test(match[1])) {
          this._pageAccountInfo = {
            email: match[1],
            accountIndex:
              data.accountIndex !== null && data.accountIndex !== undefined && /^\d+$/.test(String(data.accountIndex).trim())
                ? String(data.accountIndex).trim()
                : null
          };
        } else {
          this._pageAccountInfo = null;
        }
        if (this._pageAccountWaiters.length > 0) {
          const waiters = this._pageAccountWaiters.splice(0);
          waiters.forEach((finish) => finish(this._pageAccountInfo));
        }
        return;
      }

      if (data.type === 'RPC_ACTIVITY') {
        this.rpcActivity = {
          inFlightCount: Math.max(0, Number(data.inFlightCount) || 0),
          lastPhase: data.phase || 'idle',
          lastUpdatedAt: Number(data.timestamp) || Date.now()
        };
        this._rpcActivityListeners.forEach((fn) => {
          try {
            fn(this.rpcActivity);
          } catch (e) {}
        });
        return;
      }

      if (data.type === 'USER_FILE_URLS') {
        if (Array.isArray(data.entries) && data.entries.length > 0) {
          this.registerUserFileUrls(data.entries);
        }
        return;
      }

      if (data.type !== 'IMAGE_FILENAMES') return;
      if (!Array.isArray(data.entries) || data.entries.length === 0) return;

      const hasUpdates = this.registerImageFilenames(data.entries);
      if (hasUpdates && typeof this._onImageFilenamesUpdated === 'function') {
        this._onImageFilenamesUpdated();
      }
    });

    try {
      window.postMessage(
        {
          source: 'gemiboost-isolated',
          type: 'REQUEST_IMAGE_FILENAMES'
        },
        window.location.origin
      );
      window.postMessage(
        {
          source: 'gemiboost-isolated',
          type: 'REQUEST_USER_FILE_URLS'
        },
        window.location.origin
      );
      window.postMessage(
        {
          source: 'gemiboost-isolated',
          type: 'REQUEST_RPC_ACTIVITY'
        },
        window.location.origin
      );
    } catch (e) {}
  },

  // Extract and clean raw prompt text from a query DOM node, stripping hidden screen reader labels
  getCleanPromptText: function (promptEl) {
    return GemiBoost.Utils ? GemiBoost.Utils.getCleanPromptText(promptEl) : '';
  },

  // Extract prompt text while excluding any attachment/quote DOM subtrees nested inside the text container
  getPromptTextWithoutAttachments: function (promptEl, attachmentEls = []) {
    if (!promptEl) return '';
    const textNode = promptEl.querySelector?.(GemiBoost.Config.SELECTORS.QUERY_TEXT) || promptEl;
    const isWholePromptFallback = textNode === promptEl;
    const hasNestedAttachments =
      isWholePromptFallback ||
      (typeof textNode.contains === 'function' && attachmentEls.some((el) => el && textNode.contains(el)));

    if (!hasNestedAttachments || typeof textNode.cloneNode !== 'function') {
      return this.getCleanPromptText(promptEl);
    }

    const clone = textNode.cloneNode(true);
    const baseSelectorsToStrip = [
      GemiBoost.Config.SELECTORS.FILE_CONTAINER,
      GemiBoost.Config.SELECTORS.FILE_CARD,
      'user-query-file-preview',
      'user-query-file-carousel',
      '.submitted-quote-container',
      '.submitted-quote-in-query',
      '[class*="submitted-quote"]',
      '.quote-preview-container',
      '[class*="quote-preview"]',
      '.citation-preview',
      '[class*="citation-preview"]',
      '[data-test-id*="file-preview"]',
      '[data-test-id*="attachment"]',
      '[data-test-id="code-link-preview-container"]',
      '.code-link-preview-container'
    ];
    if (isWholePromptFallback) {
      baseSelectorsToStrip.push(
        GemiBoost.Config.SELECTORS.QUOTE_CONTAINER,
        '[class*="image-preview"]',
        '[data-test-id*="image-preview"]',
        'button',
        'mat-icon',
        'gem-icon'
      );
    }
    const selectorsToStrip = baseSelectorsToStrip.filter(Boolean).join(', ');

    if (typeof clone.querySelectorAll === 'function') {
      if (selectorsToStrip) {
        clone.querySelectorAll(selectorsToStrip).forEach((el) => el.remove());
      }
      if (GemiBoost.Config.SELECTORS.HIDDEN_LABEL) {
        clone.querySelectorAll(GemiBoost.Config.SELECTORS.HIDDEN_LABEL).forEach((el) => el.remove());
      }
    }

    let text = clone.textContent ? clone.textContent.trim() : '';
    const hiddenLabel = promptEl.querySelector?.(GemiBoost.Config.SELECTORS.HIDDEN_LABEL);
    if (hiddenLabel && hiddenLabel.textContent) {
      const hiddenText = hiddenLabel.textContent.trim();
      if (text.startsWith(hiddenText)) {
        text = text.substring(hiddenText.length).trim();
      }
    }
    return text;
  },

  // Extract structured file metadata (full filename with extension, fileType, folder flag, category)
  extractFileInfo: function (fileEl, fileText) {
    const text = fileText || (fileEl && fileEl.textContent ? fileEl.textContent.trim() : '');
    const lines = text.split('\n').map((l) => l.trim()).filter((l) => l);
    const labelEl = fileEl && fileEl.querySelector?.('[data-test-id="filename-label"], .filename-label');
    const labelText = labelEl && labelEl.textContent ? labelEl.textContent.replace(/\s+/g, ' ').trim() : '';
    const visibleName = labelText || (lines.length > 1 ? lines[lines.length - 1] : (lines[0] || ''));

    const isFolder = this._hasFolderIndicator(fileEl);
    const codeLinkInfo = this._extractCodeLinkInfo(fileEl);

    if (!isFolder && codeLinkInfo.isCodeLink) {
      const urlRepoName = this._formatRepoNameFromUrl(codeLinkInfo.url, visibleName);
      const resolvedRepoName = urlRepoName || visibleName || codeLinkInfo.url || (codeLinkInfo.isGitHub ? 'GitHub' : 'Code');
      const fileType = codeLinkInfo.isGitHub ? 'GitHub' : 'Code';
      const fileCategory = this.detectFileCategory(fileType, resolvedRepoName, false, false, codeLinkInfo.isGitHub);

      return {
        visibleName,
        fileName: resolvedRepoName,
        fullFileName: resolvedRepoName,
        fileType,
        ext: '',
        isFolder: false,
        fileCategory,
        sourceUrl: codeLinkInfo.url || ''
      };
    }

    let fullFileName = visibleName;
    let resolvedName = visibleName;
    const rawAttrCandidates = [];
    if (fileEl) {
      rawAttrCandidates.push(
        { raw: fileEl.getAttribute?.('data-filename'), allowStrip: false },
        { raw: fileEl.getAttribute?.('data-name'), allowStrip: false }
      );
      const dataFileEl = fileEl.querySelector?.('[data-filename], [data-name]');
      if (dataFileEl) {
        rawAttrCandidates.push(
          { raw: dataFileEl.getAttribute?.('data-filename'), allowStrip: false },
          { raw: dataFileEl.getAttribute?.('data-name'), allowStrip: false }
        );
      }
      const buttons = fileEl.querySelectorAll?.('button[aria-label]') || [];
      for (const btn of buttons) {
        const label = btn.getAttribute?.('aria-label');
        if (label) rawAttrCandidates.push({ raw: label, allowStrip: true });
      }
      rawAttrCandidates.push(
        { raw: fileEl.getAttribute?.('aria-label'), allowStrip: true },
        { raw: fileEl.getAttribute?.('title'), allowStrip: true }
      );
    }

    const visibleLower = visibleName.toLowerCase();
    const visibleHasEllipsis = visibleName.endsWith('...') || visibleName.endsWith('…');
    const visiblePrefix = visibleName.replace(/[.\u2026]+$/, '').toLowerCase();
    let matchedFullAttr = false;
    let fallbackExtCandidate = '';
    let fallbackRawCandidate = '';

    const isVisibleNameMatch = (cand, extMatch) => {
      const baseName = cand.slice(0, extMatch.index).toLowerCase();
      return (
        !visibleName ||
        cand.toLowerCase() === visibleLower ||
        visibleLower === baseName ||
        (baseName.length >= 2 && visibleLower.includes(baseName)) ||
        (visibleHasEllipsis && visiblePrefix.length >= 3 && baseName.startsWith(visiblePrefix))
      );
    };

    for (const entry of rawAttrCandidates) {
      if (!entry || !entry.raw || typeof entry.raw !== 'string') continue;
      const cand = entry.raw.trim();
      if (!cand) continue;
      if (!fallbackRawCandidate) fallbackRawCandidate = cand;

      const variants = [cand];
      if (entry.allowStrip) {
        const stripped = this._stripAttachmentActionPrefix(cand);
        if (stripped && stripped !== cand) {
          variants.push(stripped);
        }
      }

      for (const variant of variants) {
        if (/^https?:\/\//i.test(variant)) continue;
        const extMatch = variant.match(/\.([a-zA-Z0-9]{1,10})$/);
        if (extMatch && !/^\d+$/.test(extMatch[1])) {
          if (!fallbackExtCandidate) {
            fallbackExtCandidate = variant;
          }
          if (isVisibleNameMatch(variant, extMatch)) {
            fullFileName = variant;
            resolvedName = variant;
            matchedFullAttr = true;
            break;
          }
        }
      }
      if (matchedFullAttr) break;
    }

    if (!matchedFullAttr && fallbackExtCandidate) {
      fullFileName = fallbackExtCandidate;
    } else if (!fullFileName && fallbackRawCandidate) {
      fullFileName = fallbackRawCandidate;
    }

    let fileType = 'File';
    let ext = '';
    const extMatch = fullFileName.match(/\.([a-zA-Z0-9]{1,10})$/);
    if (isFolder) {
      fileType = 'Folder';
    } else if (extMatch && !/^\d+$/.test(extMatch[1])) {
      ext = extMatch[1].toUpperCase();
      fileType = ext;
    } else if (fileEl) {
      const iconImg = fileEl.querySelector?.('img[alt*="icon" i]');
      if (iconImg && iconImg.alt) {
        const altLower = iconImg.alt.toLowerCase();
        if (altLower.includes('google docs') || altLower.includes('docs icon')) {
          fileType = 'DOC';
          ext = 'DOC';
        } else if (altLower.includes('google sheets') || altLower.includes('sheets icon')) {
          fileType = 'SHEET';
          ext = 'SHEET';
        } else if (altLower.includes('google slides') || altLower.includes('slides icon')) {
          fileType = 'SLIDE';
          ext = 'SLIDE';
        } else {
          const altType = iconImg.alt.replace(/icon/i, '').trim().toUpperCase();
          if (altType.length > 0 && altType.length <= 5) {
            fileType = altType;
            ext = altType;
          }
        }
      }
    }

    // Strip redundant leading type badge (e.g. "PDF attention_is_all_you_need") only when separated by whitespace
    if (!matchedFullAttr && !labelText && ext && resolvedName && fileEl && typeof fileEl.querySelectorAll === 'function') {
      const upperResolved = resolvedName.toUpperCase();
      if (upperResolved.startsWith(ext) && /^\s+/.test(resolvedName.slice(ext.length))) {
        const remainder = resolvedName.slice(ext.length).trim();
        if (remainder) {
          const allChildren = Array.from(fileEl.querySelectorAll('*') || []);
          const hasBadgeChild = allChildren.some(
            (child) => (!child.children || child.children.length === 0) && (child.textContent || '').trim().toUpperCase() === ext
          );
          if (hasBadgeChild) {
            resolvedName = remainder;
          }
        }
      }
    }

    const fileCategory = this.detectFileCategory(fileType, fullFileName, isFolder);

    return {
      visibleName,
      fileName: resolvedName || visibleName,
      fullFileName,
      fileType,
      ext,
      isFolder,
      fileCategory
    };
  },

  // Check whether an element contains folder icon or class indicators
  _hasFolderIndicator: function (el) {
    if (!el) return false;
    const matIcons = el.querySelectorAll ? Array.from(el.querySelectorAll('mat-icon') || []) : [];
    const hasFolderMatIcon = matIcons.some((m) => {
      const iconText = `${m.textContent || ''} ${m.getAttribute?.('fontIcon') || ''} ${m.getAttribute?.('data-mat-icon-name') || ''}`.toLowerCase();
      return iconText.includes('folder');
    });
    return Boolean(
      hasFolderMatIcon ||
      el.matches?.('[class*="folder"]') ||
      el.querySelector?.('[aria-label*="folder" i]') !== null ||
      el.querySelector?.('[class*="folder"]') !== null ||
      el.querySelector?.('img[alt*="folder" i]') !== null
    );
  },

  // Check whether a URL string points to a GitHub host
  _isGitHubUrl: function (rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const trimmed = rawUrl.trim();
    if (!/^https?:\/\//i.test(trimmed)) return false;
    try {
      const host = new URL(trimmed).hostname.toLowerCase();
      return host === 'github.com' || host.endsWith('.github.com');
    } catch (e) {
      return false;
    }
  },

  // Resolve repository display name from a code-link URL when the visible label is missing or truncated
  _formatRepoNameFromUrl: function (rawUrl, visibleName) {
    const cleanVisible = typeof visibleName === 'string' ? visibleName.trim() : '';
    const hasEllipsis = cleanVisible.endsWith('...') || cleanVisible.endsWith('…');
    if (cleanVisible && !hasEllipsis) {
      return cleanVisible;
    }
    if (!rawUrl || typeof rawUrl !== 'string' || !/^https?:\/\//i.test(rawUrl.trim())) {
      return cleanVisible;
    }

    try {
      const parsed = new URL(rawUrl.trim());
      const pathname = parsed.pathname.replace(/^\/+|\/+$/g, '');
      if (!pathname) return cleanVisible;

      const segments = pathname.split('/').filter(Boolean);
      const visiblePrefix = cleanVisible.replace(/[.\u2026]+$/, '');
      const prefixSlashCount = (visiblePrefix.match(/\//g) || []).length;
      const candidateName = (prefixSlashCount <= 1 && segments.length >= 2)
        ? `${segments[0]}/${segments[1]}`
        : pathname;

      if (!cleanVisible) {
        return candidateName;
      }
      if (visiblePrefix.length >= 2 && pathname.toLowerCase().startsWith(visiblePrefix.toLowerCase())) {
        return candidateName.length >= visiblePrefix.length ? candidateName : pathname;
      }
    } catch (e) {}

    return cleanVisible;
  },

  // Detect whether an attachment card represents an imported code repository link (e.g. GitHub)
  _extractCodeLinkInfo: function (fileEl) {
    if (!fileEl) return { isCodeLink: false, isGitHub: false, url: '' };

    const codeLinkSel = '[data-test-id="code-link-preview-container"], .code-link-preview-container';
    const codeLinkEl = fileEl.matches?.(codeLinkSel)
      ? fileEl
      : (fileEl.closest?.(codeLinkSel) || fileEl.querySelector?.(codeLinkSel));

    const anchorEl = fileEl.matches?.('a[href]')
      ? fileEl
      : (fileEl.closest?.('a[href]') || fileEl.querySelector?.('a[href]'));

    const rawUrlCandidates = [];
    const pushUrlCandidate = (raw, allowStrip = false) => {
      if (!raw || typeof raw !== 'string') return;
      const trimmed = raw.trim();
      if (!trimmed) return;
      rawUrlCandidates.push(trimmed);
      if (allowStrip) {
        const stripped = this._stripAttachmentActionPrefix(trimmed);
        if (stripped && stripped !== trimmed) {
          rawUrlCandidates.push(stripped);
        }
      }
    };

    if (codeLinkEl) pushUrlCandidate(codeLinkEl.getAttribute?.('href'), false);
    if (anchorEl) pushUrlCandidate(anchorEl.getAttribute?.('href'), false);
    pushUrlCandidate(fileEl.getAttribute?.('data-url'), false);

    const buttons = fileEl.querySelectorAll?.('button[aria-label]') || [];
    for (const btn of buttons) {
      pushUrlCandidate(btn.getAttribute?.('aria-label'), true);
    }
    pushUrlCandidate(fileEl.getAttribute?.('aria-label'), true);
    pushUrlCandidate(fileEl.getAttribute?.('title'), true);

    let firstHttpUrl = '';
    let githubUrl = '';
    for (const cand of rawUrlCandidates) {
      if (!/^https?:\/\//i.test(cand)) continue;
      if (!firstHttpUrl) firstHttpUrl = cand;
      if (this._isGitHubUrl(cand)) {
        githubUrl = cand;
        break;
      }
    }

    const imgs = fileEl.querySelectorAll ? Array.from(fileEl.querySelectorAll('img') || []) : [];
    const hasGitHubIcon = imgs.some((img) => {
      const alt = (img.getAttribute?.('alt') || img.alt || '').trim();
      const src = (img.getAttribute?.('src') || img.src || '').trim();
      const isIconImg = Boolean(
        img.classList?.contains('luminous-file-icon') ||
        img.getAttribute?.('data-test-id') === 'luminous-file-icon' ||
        /\bicon\b/i.test(alt)
      );
      return (isIconImg && /\bgithub\b/i.test(alt)) || /logo_github/i.test(src);
    });

    const isGitHub = Boolean(githubUrl || hasGitHubIcon);
    const isCodeLink = Boolean(codeLinkEl || isGitHub);

    return {
      isCodeLink,
      isGitHub,
      url: githubUrl || firstHttpUrl
    };
  },

  // Return normalized selector strings for attachment extraction
  _getAttachmentSelectors: function () {
    const selectors = GemiBoost.Config?.SELECTORS || {};
    return {
      fileCard: selectors.FILE_CARD || '[data-test-id="uploaded-file"], .new-file-preview-container',
      explicitQuoteCard: selectors.EXPLICIT_QUOTE_CARD || '.submitted-quote-container, .submitted-quote-in-query, .quote-preview-container, .citation-preview',
      fileContainer: selectors.FILE_CONTAINER || '.file-preview-container, [class*="file-preview"], [data-test-id*="file-preview"], [data-test-id="uploaded-file"], [data-test-id="code-link-preview-container"], .code-link-preview-container',
      quoteContainer: selectors.QUOTE_CONTAINER || '',
      hiddenLabel: selectors.HIDDEN_LABEL || '.cdk-visually-hidden, [class*="visually-hidden"]'
    };
  },

  // Extract visible text from an element while omitting visually-hidden nodes and optional noise selectors
  _getElementTextWithoutHidden: function (el, extraStripSelector = '') {
    if (!el) return '';
    const { hiddenLabel } = this._getAttachmentSelectors();
    if (typeof el.cloneNode === 'function') {
      const clone = el.cloneNode(true);
      const stripSel = [hiddenLabel, extraStripSelector].filter(Boolean).join(', ');
      if (stripSel && typeof clone.querySelectorAll === 'function') {
        clone.querySelectorAll(stripSel).forEach((node) => node.remove());
      }
      return (clone.textContent || '').trim();
    }
    return (el.textContent || '').trim();
  },

  // Check whether an <img> element is a candidate user-uploaded image (excluding avatars, UI/file icons, and hidden nodes)
  _isUploadedImageCandidate: function (img) {
    if (!img) return false;
    const { hiddenLabel } = this._getAttachmentSelectors();
    if (
      img.classList?.contains('user-icon') ||
      img.classList?.contains('avatar') ||
      img.classList?.contains('luminous-file-icon') ||
      img.getAttribute?.('data-test-id') === 'luminous-file-icon' ||
      img.getAttribute?.('aria-hidden') === 'true' ||
      (hiddenLabel && img.closest?.(hiddenLabel)) ||
      img.closest?.('[data-test-id="luminous-file-icon"], .luminous-file-icon')
    ) {
      return false;
    }

    const src = img.currentSrc || img.src || img.getAttribute?.('src') || '';
    if (src && (src.includes('googleusercontent.com/a/') || src.includes('gstatic.com'))) {
      return false;
    }

    const alt = (img.getAttribute?.('alt') || img.alt || '').trim();
    if (alt && /\bicon$/i.test(alt) && !/\.[a-zA-Z0-9]{2,5}$/i.test(alt)) {
      return false;
    }

    return true;
  },

  // Check whether an extension string corresponds to an image format
  _isImageExtension: function (ext) {
    return /^(?:png|jpe?g|gif|webp|bmp|svg|ico|tiff?|heic|heif|avif|jfif|dng|raw|psd)$/i.test(ext || '');
  },

  // Detect pure image preview containers already handled by getValidImages so they are never duplicated as file rows
  isPureImagePreviewElement: function (el) {
    if (!el) return false;
    const { fileCard, explicitQuoteCard } = this._getAttachmentSelectors();

    if (
      el.matches?.(`${fileCard}, .new-file-preview-file, [data-test-id="code-link-preview-container"], .code-link-preview-container`) ||
      el.querySelector?.(`${fileCard}, .new-file-preview-file, [data-test-id="code-link-preview-container"], .code-link-preview-container, [data-test-id="filename-label"], .filename-label, [data-test-id="luminous-file-icon"], .luminous-file-icon`)
    ) {
      return false;
    }

    if (
      el.matches?.(explicitQuoteCard) ||
      el.querySelector?.(`${explicitQuoteCard}, gem-icon.submitted-quote-icon, gem-icon[class*="quote" i], blockquote`) ||
      el.querySelector?.('video, audio') ||
      this._hasFolderIndicator(el)
    ) {
      return false;
    }

    const hasExplicitPreviewImg = Boolean(
      el.matches?.('button.preview-image-button, [data-test-id="uploaded-img"], img.preview-image') ||
      el.querySelector?.('img[data-test-id="uploaded-img"], img.preview-image, button.preview-image-button')
    );
    const candidateImgs = el.querySelectorAll
      ? Array.from(el.querySelectorAll('img')).filter((img) => this._isUploadedImageCandidate(img))
      : [];
    if (!hasExplicitPreviewImg && candidateImgs.length === 0) {
      return false;
    }

    // Reject if any button label advertises a non-image file extension
    const buttons = el.querySelectorAll?.('button[aria-label]') || [];
    for (const btn of buttons) {
      const label = (btn.getAttribute?.('aria-label') || '').trim();
      const cleaned = this._stripAttachmentActionPrefix(label);
      const extMatch = cleaned.match(/\.([a-zA-Z0-9]{1,10})$/);
      if (
        extMatch &&
        !/^\d+$/.test(extMatch[1]) &&
        !this._isImageExtension(extMatch[1]) &&
        !/^https?:\/\//i.test(cleaned) &&
        !/\s.*\.(?:com|org|net|edu|gov)$/i.test(cleaned)
      ) {
        return false;
      }
    }

    const nonButtonText = this._getElementTextWithoutHidden(el, 'button, mat-icon, gem-icon, svg');
    if (!nonButtonText || this.isPlaceholderImageLabel(nonButtonText)) {
      return true;
    }

    const textExtMatch = nonButtonText.match(/\.([a-zA-Z0-9]{1,10})$/m);
    if (textExtMatch && !/^\d+$/.test(textExtMatch[1])) {
      return this._isImageExtension(textExtMatch[1]);
    }

    return false;
  },

  // Check whether an element represents a standalone file or quote card (rather than an icon/action sub-part)
  _isStandaloneAttachmentCard: function (el) {
    if (!el || this.isPureImagePreviewElement(el)) return false;
    const { fileCard, explicitQuoteCard } = this._getAttachmentSelectors();
    if (el.matches?.(fileCard) || el.matches?.(explicitQuoteCard)) return true;

    const cleanText = this._getElementTextWithoutHidden(el);
    if (!cleanText && !el.querySelector?.('video, audio')) return false;
    if (el.matches?.('button, mat-icon, gem-icon, svg, img')) return false;

    const nonActionText = this._getElementTextWithoutHidden(el, 'button, mat-icon, gem-icon, svg, img');
    const hasMetadataAttr = Boolean(
      el.querySelector?.('[data-test-id="filename-label"], .filename-label, [data-filename], [data-name], video, audio') ||
      el.getAttribute?.('data-filename') ||
      el.getAttribute?.('data-name')
    );

    // Reject action-only button wrappers (e.g. a Download/Remove button container)
    if (!nonActionText && !hasMetadataAttr) {
      const btns = Array.from(el.querySelectorAll?.('button[aria-label]') || []);
      const hasCardButton = btns.some((btn) => {
        const label = (btn.getAttribute?.('aria-label') || '').trim();
        if (!label) return false;
        const isActionOnly = /^(?:open|view|preview|download|remove|delete|close|clear|打开|查看|预览|下载|移除|删除|关闭)\b/i.test(label);
        if (isActionOnly) return false;
        return /\.[a-zA-Z0-9]{1,10}$/.test(label);
      });
      if (!hasCardButton) return false;
    }

    if (
      hasMetadataAttr ||
      el.matches?.('.file-preview-container, user-query-file-preview, .query-file-preview, [data-test-id*="file-preview"], [data-test-id*="attachment"], [data-test-id="code-link-preview-container"], .code-link-preview-container') ||
      this._hasFolderIndicator(el)
    ) {
      return true;
    }

    if (/\.[a-zA-Z0-9]{1,10}$/m.test(cleanText)) {
      return true;
    }

    // Only treat nested elements as standalone quote cards via explicit quote indicators (never Rule 7 fallback on file sub-parts)
    return Boolean(
      el.matches?.('[class*="quote"], [class*="citation"], [data-test-id*="quote"], [data-test-id*="citation"], blockquote') ||
      el.querySelector?.(`${explicitQuoteCard}, gem-icon.submitted-quote-icon, gem-icon[class*="quote" i], blockquote`) ||
      /^[↪↳↵⤷↩⮑⮡➜➔→]/.test(cleanText)
    );
  },

  // Resolve ordered individual file and quote attachment card elements within a prompt node
  getFileAndQuoteElements: function (promptEl) {
    if (!promptEl || typeof promptEl.querySelectorAll !== 'function') return [];

    const { fileCard, explicitQuoteCard, fileContainer, quoteContainer, hiddenLabel } = this._getAttachmentSelectors();
    const queryParts = [
      fileContainer,
      fileCard,
      quoteContainer,
      'user-query-file-preview',
      '.query-file-preview',
      '[data-test-id*="file-preview"]',
      '[data-test-id*="attachment"]'
    ].filter(Boolean);

    const rawMatched = Array.from(promptEl.querySelectorAll(queryParts.join(', '))).filter((el) => {
      if (!el) return false;
      if (hiddenLabel && el.closest?.(hiddenLabel)) return false;
      return true;
    });
    if (rawMatched.length === 0) return [];

    const carouselOrSlotSel = 'user-query-file-carousel, .query-file-carousel, user-query-file-preview, .query-file-preview';
    const explicitSingleSel = [fileCard, explicitQuoteCard].filter(Boolean).join(', ');

    const resolveNode = (el) => {
      if (el.matches?.(fileCard)) return [el];
      if (explicitQuoteCard && el.matches?.(explicitQuoteCard) && !el.querySelector?.(explicitSingleSel)) {
        return [el];
      }

      const descendants = rawMatched.filter((other) => other !== el && el.contains(other));
      if (descendants.length === 0) return [el];

      const directChildren = descendants.filter(
        (d) => !descendants.some((other) => other !== d && other.contains(d))
      );
      const resolvedChildren = directChildren.flatMap(resolveNode);

      const hasExplicitDescendant = Boolean(el.querySelector?.(explicitSingleSel));
      const isCarouselContainer = Boolean(
        el.matches?.('user-query-file-carousel, .query-file-carousel') ||
        el.querySelector?.('user-query-file-carousel, .query-file-carousel') ||
        (!el.matches?.('user-query-file-preview, .query-file-preview') && el.querySelector?.('user-query-file-preview, .query-file-preview'))
      );
      if (hasExplicitDescendant || isCarouselContainer) {
        return resolvedChildren;
      }

      const standaloneChildren = resolvedChildren.filter((c) => this._isStandaloneAttachmentCard(c));
      if (standaloneChildren.length >= 2) {
        return standaloneChildren;
      }

      // Unwrap mixed non-carousel container holding both a separate uploaded image and standalone file/quote card
      if (standaloneChildren.length >= 1 && el.querySelectorAll) {
        const hasSeparateImg = Array.from(el.querySelectorAll('img')).some(
          (img) => this._isUploadedImageCandidate(img) && !standaloneChildren.some((sc) => sc.contains(img))
        );
        if (hasSeparateImg) {
          return standaloneChildren;
        }
      }

      // If this element is a non-card wrapper around a single standalone child (e.g. a carousel slot without FILE_CARD)
      if (el.matches?.(carouselOrSlotSel) && standaloneChildren.length === 1) {
        return standaloneChildren;
      }

      return [el];
    };

    const topRoots = rawMatched.filter(
      (el) => !rawMatched.some((other) => other !== el && other.contains(el))
    );

    const uniqueResolved = [];
    const seenEls = new Set();
    topRoots.forEach((root) => {
      resolveNode(root).forEach((resolvedEl) => {
        if (resolvedEl && !seenEls.has(resolvedEl)) {
          seenEls.add(resolvedEl);
          uniqueResolved.push(resolvedEl);
        }
      });
    });

    return uniqueResolved.filter((el) => {
      const cleanText = this._getElementTextWithoutHidden(el);
      if (!cleanText && !el.querySelector?.('video, audio')) return false;
      if (this.isPureImagePreviewElement(el)) return false;
      return true;
    });
  },

  // Resolve ordered valid user-uploaded <img> elements within a prompt node
  getValidImages: function (promptEl, resolvedFileEls) {
    if (!promptEl || typeof promptEl.querySelectorAll !== 'function') return [];
    const { fileCard } = this._getAttachmentSelectors();
    const fileEls = Array.isArray(resolvedFileEls) ? resolvedFileEls : this.getFileAndQuoteElements(promptEl);

    return Array.from(promptEl.querySelectorAll('img')).filter((img) => {
      if (!this._isUploadedImageCandidate(img)) return false;
      if (img.closest?.(`${fileCard}, .new-file-preview-file`)) return false;
      if (fileEls.some((fileEl) => fileEl && (fileEl === img || fileEl.contains?.(img)))) {
        return false;
      }
      return true;
    });
  },

  // Detect whether a user-query DOM node is currently in inline-edit mode
  isTurnEditing: function (promptEl) {
    if (!promptEl) return false;

    const selectors = GemiBoost.Config?.SELECTORS || {};
    const editSelector = selectors.INLINE_EDIT_CONTROL || [
      'textarea',
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"])',
      '[contenteditable="true"]',
      '[contenteditable=""]',
      '[contenteditable="plaintext-only"]',
      '[role="textbox"]',
      'rich-textarea',
      '.ql-editor'
    ].join(', ');
    const userQuerySel = selectors.USER_QUERY || 'user-query';
    const modelResponseSel = selectors.MODEL_RESPONSE || 'model-response';

    if (
      promptEl.matches?.(editSelector) ||
      (promptEl.isContentEditable && promptEl.getAttribute?.('contenteditable') !== 'false')
    ) {
      return true;
    }

    if (Boolean(promptEl.querySelector?.(editSelector))) {
      return true;
    }

    if (typeof document !== 'undefined' && document.activeElement && promptEl.contains?.(document.activeElement)) {
      const active = document.activeElement;
      if (
        active.matches?.(editSelector) ||
        (active.isContentEditable && active.getAttribute?.('contenteditable') !== 'false')
      ) {
        return true;
      }
    }

    // Check immediate turn wrapper only when it owns a single user-query and no model-response
    const parent = promptEl.parentElement;
    if (
      parent &&
      !parent.matches?.('infinite-scroller, bard-sidenav-container, main, body, html') &&
      parent.querySelectorAll?.(userQuerySel)?.length === 1 &&
      !parent.querySelector?.(modelResponseSel) &&
      parent.querySelector?.(editSelector)
    ) {
      return true;
    }

    return false;
  },

  // Detect synthetic empty user-query placeholders inserted by Gemini for multi-response continuation turns
  isContinuationPlaceholderQuery: function (promptEl, index, allPrompts) {
    if (!promptEl) return false;

    const selectors = GemiBoost.Config?.SELECTORS || {};
    const userQuerySel = selectors.USER_QUERY || 'user-query';
    const modelSel = selectors.MODEL_RESPONSE || 'model-response';

    // Require at least one preceding turn so Turn #1 cannot diverge between TOC and export
    let resolvedIndex = index;
    if (typeof resolvedIndex !== 'number') {
      const queries = Array.isArray(allPrompts)
        ? allPrompts
        : Array.from(document.querySelectorAll(userQuerySel));
      resolvedIndex = queries.indexOf(promptEl);
    }
    if (resolvedIndex <= 0) {
      return false;
    }

    // Fast-path real turns with query content or non-empty action toolbars before editing/attachment checks
    const queryTextSel = selectors.QUERY_TEXT || '.query-text, p.query-text-line, .query-content';
    if (
      promptEl.querySelector?.('.query-content, .query-bubble-anchor') ||
      promptEl.querySelector?.(queryTextSel)
    ) {
      return false;
    }
    const actionsEl = promptEl.querySelector?.('.luminous-actions-container');
    if (actionsEl && (!actionsEl.children || actionsEl.children.length > 0)) {
      return false;
    }

    if (this.isTurnEditing(promptEl)) {
      return false;
    }
    if (this.getCleanPromptText(promptEl)) {
      return false;
    }

    // Use element children (not childNodes) because Angular leaves comment anchors inside empty .file-preview-container
    const filePreviewContainers = promptEl.querySelectorAll?.('.file-preview-container') || [];
    for (const container of filePreviewContainers) {
      if (container.children && container.children.length > 0) {
        return false;
      }
    }

    if (promptEl.querySelector?.('video, audio, [data-test-id="uploaded-file"], .new-file-preview-container')) {
      return false;
    }

    const topLevelFiles = this.getFileAndQuoteElements(promptEl);
    if (topLevelFiles.length > 0) {
      return false;
    }

    const validImages = this.getValidImages(promptEl, topLevelFiles);
    if (validImages.length > 0) {
      return false;
    }

    // Confirm this empty shell is paired with a model response in a single-turn wrapper or sibling turn boundary
    const parent = promptEl.parentElement;
    if (
      parent &&
      !parent.matches?.('infinite-scroller, bard-sidenav-container, main, body, html') &&
      parent.querySelectorAll?.(userQuerySel)?.length === 1 &&
      Boolean(parent.querySelector?.(modelSel))
    ) {
      return true;
    }

    let next = promptEl.nextElementSibling;
    while (next && !next.matches?.(userQuerySel)) {
      if (next.matches?.(modelSel) || next.querySelector?.(modelSel)) {
        return true;
      }
      next = next.nextElementSibling;
    }

    return false;
  },

  // Return real user-query DOM elements, excluding synthetic empty continuation placeholders
  getUserQueryElements: function () {
    const userQuerySel = GemiBoost.Config?.SELECTORS?.USER_QUERY || 'user-query';
    const allPrompts = Array.from(document.querySelectorAll(userQuerySel));
    const realPrompts = [];
    for (let i = 0; i < allPrompts.length; i++) {
      const promptEl = allPrompts[i];
      if (this.isContinuationPlaceholderQuery(promptEl, i, allPrompts)) {
        if (promptEl.dataset && 'gbQueryIndex' in promptEl.dataset) {
          delete promptEl.dataset.gbQueryIndex;
        }
        continue;
      }
      realPrompts.push(promptEl);
    }
    return realPrompts;
  },

  // Extract structured prompt data items from the current live DOM for TOC navigation
  extractFromDOM: function () {
    const userPrompts = this.getUserQueryElements();
    if (userPrompts.length === 0) return [];

    const extractedData = [];

    userPrompts.forEach((promptEl, index) => {
      // Stamp deterministic index onto DOM node for O(1) query identification
      promptEl.dataset.gbQueryIndex = String(index);
      const isEditing = this.isTurnEditing(promptEl);

      // 1. Text extraction using textContent to prevent empty string from off-screen / content-visibility
      const rawText = this.getCleanPromptText(promptEl);

      // 2. Extract independent files/quotes and images via shared resolvers (1-to-1 with navigation targets)
      const topLevelFiles = this.getFileAndQuoteElements(promptEl);
      const validImages = this.getValidImages(promptEl, topLevelFiles);
      let text = this.getPromptTextWithoutAttachments(promptEl, topLevelFiles);
      let hasQuote = false;
      const fileInfoList = [];

      topLevelFiles.forEach((file, fileIndex) => {
        const fileText = file.textContent ? file.textContent.trim() : '';

        // Check if container represents a quoted text selection (Ask Gemini)
        const isQuote = fileText ? this.isQuoteElement(file, fileText) : false;
        if (isQuote) {
          hasQuote = true;
          const cleanQuote = this.extractCleanQuoteText(file) || fileText.replace(/^[↪↳↵⤷↩⮑⮡➜➔→"“'「『«\s]+/, '').replace(/\s+/g, ' ').trim();
          fileInfoList.push({
            fileName: cleanQuote,
            fileType: 'Quote',
            fileCategory: 'quote',
            subIndex: fileIndex,
            isQuote: true
          });
          return;
        }

        if (!fileText && file.querySelector?.('video, audio')) {
          const isAudioOnly = Boolean(file.querySelector('audio') && !file.querySelector('video'));
          fileInfoList.push({
            fileName: isAudioOnly ? 'Audio File' : 'Video File',
            fileType: isAudioOnly ? 'Audio' : 'Video',
            fileCategory: isAudioOnly ? 'audio' : 'video',
            subIndex: fileIndex
          });
          return;
        }

        const fMeta = this.extractFileInfo(file, fileText);
        fileInfoList.push({
          fileName: fMeta.fileName,
          fileType: fMeta.fileType,
          fileCategory: fMeta.fileCategory,
          subIndex: fileIndex
        });
      });

      if (hasQuote && text) {
        text = text.replace(/^[↪↳↵⤷↩⮑⮡➜➔→]+\s*/, '').trim();
      }

      const hasImages = validImages.length > 0;
      const hasFiles = fileInfoList.length > 0;

      // 4. Construct items according to turn structure:
      // - One turn sequence badge per turn
      // - Each attachment gets its own line
      // - If turn has text, text is turn root
      // - If turn has NO text, the first attachment is the turn root
      // - Same horizontal indentation across all items
      if (text) {
        // A. Turn has text: text row is turn root
        const textPreview = text.length > 50 ? text.substring(0, 50) + '...' : text;
        extractedData.push({
          type: 'text',
          isTurnRoot: true,
          display: textPreview,
          title: text,
          className: 'gemiboost-toc-item',
          queryIndex: index,
          rawText: rawText,
          ...(isEditing ? { isEditing: true } : {})
        });

        // Attachments become subsequent rows in the same turn
        validImages.forEach((img, imgIdx) => {
          const imgInfo = this.extractImageInfo(img, imgIdx, validImages.length);
          extractedData.push({
            type: 'image',
            fileCategory: 'image',
            isTurnRoot: false,
            fileType: imgInfo.fileType,
            fileName: imgInfo.fileName,
            display: imgInfo.display,
            title: imgInfo.fileName || imgInfo.display,
            isDefaultName: imgInfo.isDefaultName,
            imageIndex: imgInfo.imageIndex,
            totalImages: imgInfo.totalImages,
            className: 'gemiboost-toc-item gemiboost-toc-attachment',
            queryIndex: index,
            subIndex: imgIdx,
            rawText: rawText,
            ...(isEditing ? { isEditing: true } : {})
          });
        });

        fileInfoList.forEach((fInfo) => {
          const displayLabel = `[${fInfo.fileType}] ${fInfo.fileName}`;
          extractedData.push({
            type: 'file',
            fileCategory: fInfo.fileCategory,
            isTurnRoot: false,
            fileType: fInfo.fileType,
            fileName: fInfo.fileName,
            display: displayLabel,
            title: fInfo.fileName,
            className: 'gemiboost-toc-item gemiboost-toc-attachment',
            queryIndex: index,
            subIndex: fInfo.subIndex,
            rawText: rawText,
            ...(isEditing ? { isEditing: true } : {})
          });
        });
      } else if (hasImages) {
        // B. Turn is pure attachments starting with images (no text)
        validImages.forEach((img, imgIdx) => {
          const imgInfo = this.extractImageInfo(img, imgIdx, validImages.length);
          extractedData.push({
            type: 'image',
            fileCategory: 'image',
            isTurnRoot: imgIdx === 0, // only first image is turn root
            fileType: imgInfo.fileType,
            fileName: imgInfo.fileName,
            display: imgInfo.display,
            title: imgInfo.fileName || imgInfo.display,
            isDefaultName: imgInfo.isDefaultName,
            imageIndex: imgInfo.imageIndex,
            totalImages: imgInfo.totalImages,
            className: imgIdx === 0
              ? 'gemiboost-toc-item'
              : 'gemiboost-toc-item gemiboost-toc-attachment',
            queryIndex: index,
            subIndex: imgIdx,
            rawText: rawText,
            ...(isEditing ? { isEditing: true } : {})
          });
        });

        fileInfoList.forEach((fInfo) => {
          const displayLabel = `[${fInfo.fileType}] ${fInfo.fileName}`;
          extractedData.push({
            type: 'file',
            fileCategory: fInfo.fileCategory,
            isTurnRoot: false,
            fileType: fInfo.fileType,
            fileName: fInfo.fileName,
            display: displayLabel,
            title: fInfo.fileName,
            className: 'gemiboost-toc-item gemiboost-toc-attachment',
            queryIndex: index,
            subIndex: fInfo.subIndex,
            rawText: rawText,
            ...(isEditing ? { isEditing: true } : {})
          });
        });
      } else if (hasFiles) {
        // C. Turn is pure file(s) (no text, no images)
        fileInfoList.forEach((fInfo, fIdx) => {
          const displayLabel = `[${fInfo.fileType}] ${fInfo.fileName}`;
          extractedData.push({
            type: 'file',
            fileCategory: fInfo.fileCategory,
            isTurnRoot: fIdx === 0, // only first file is turn root
            fileType: fInfo.fileType,
            fileName: fInfo.fileName,
            display: displayLabel,
            title: fInfo.fileName,
            className: fIdx === 0
              ? 'gemiboost-toc-item'
              : 'gemiboost-toc-item gemiboost-toc-attachment',
            queryIndex: index,
            subIndex: fInfo.subIndex,
            rawText: rawText,
            ...(isEditing ? { isEditing: true } : {})
          });
        });
      } else {
        // D. Empty fallback
        extractedData.push({
          type: 'empty',
          isTurnRoot: true,
          display: '[Empty]',
          title: '',
          className: 'gemiboost-toc-item',
          queryIndex: index,
          rawText: '',
          ...(isEditing ? { isEditing: true } : {})
        });
      }
    });

    return extractedData;
  },

  // Semantic alias for extractFromDOM
  extractTOCItems: function () {
    return this.extractFromDOM();
  },

  // Extract clean image info, resolving true filename if present, or human-friendly label
  extractImageInfo: function (img, imgIdx, totalImages) {
    const isPlaceholder = (val) => this.isPlaceholderImageLabel(val);

    // 1. Check explicit filename attributes and intercepted RPC metadata (without stripping name prefixes)
    let realName = '';
    const imgSrc = img.currentSrc || img.src || (img.getAttribute && img.getAttribute('src')) || '';
    const interceptedName = this.lookupImageFilename(imgSrc);
    const directCandidates = [
      img.getAttribute('data-filename'),
      img.getAttribute('data-name'),
      interceptedName
    ];

    const rawContainer = img.closest(
      '.file-preview-container, [class*="file-preview"], [class*="image-preview"], [class*="preview"], [role="group"]'
    );
    let scopedContainer = rawContainer;
    if (rawContainer && typeof rawContainer.querySelectorAll === 'function') {
      const { fileCard } = this._getAttachmentSelectors();
      const groupImgs = rawContainer.querySelectorAll('img');
      const hasSharedAttachmentWrapper = Boolean(
        rawContainer.querySelector(
          `${fileCard}, .new-file-preview-file, user-query-file-carousel, .query-file-carousel, [data-test-id="filename-label"], .filename-label`
        ) ||
        rawContainer.querySelectorAll('user-query-file-preview, .query-file-preview').length > 1
      );
      if ((groupImgs && groupImgs.length > 1) || hasSharedAttachmentWrapper) {
        const tightWrapper = img.closest(
          '.image-preview, [class*="image-preview"], [class*="thumbnail"], [data-test-id*="image"], button.preview-image-button, user-query-file-preview'
        );
        const resolvedTight = tightWrapper === img ? img.parentElement : tightWrapper;
        if (
          resolvedTight &&
          (!resolvedTight.querySelectorAll || resolvedTight.querySelectorAll('img').length <= 1) &&
          !resolvedTight.querySelector?.(`${fileCard}, .new-file-preview-file`)
        ) {
          scopedContainer = resolvedTight;
        } else {
          scopedContainer = null;
        }
      }
    }

    if (scopedContainer) {
      directCandidates.push(
        scopedContainer.getAttribute('data-filename'),
        scopedContainer.getAttribute('data-name')
      );
    }

    for (const cand of directCandidates) {
      if (cand && !isPlaceholder(cand)) {
        realName = cand.trim();
        break;
      }
    }

    // 2. Fallback to heuristic DOM title/alt/aria-label attributes
    if (!realName) {
      const heuristicCandidates = [img.title, img.alt];

      if (scopedContainer) {
        heuristicCandidates.push(
          scopedContainer.title,
          scopedContainer.getAttribute('aria-label')
        );

        // Check buttons inside scoped single-image container
        const btns = scopedContainer.querySelectorAll('button[aria-label]');
        for (const btn of btns) {
          const btnLabel = btn.getAttribute('aria-label');
          if (btnLabel && !isPlaceholder(btnLabel)) {
            const stripped = this._stripAttachmentActionPrefix(btnLabel);
            if (stripped && !isPlaceholder(stripped)) {
              const extMatch = stripped.match(/([^\/\\:*\?"<>|]+\.[a-zA-Z0-9]{2,5})$/);
              if (extMatch) heuristicCandidates.push(extMatch[1]);
              else heuristicCandidates.push(stripped);
            }
          }
        }
      }

      for (const cand of heuristicCandidates) {
        if (cand && !isPlaceholder(cand)) {
          const cleaned = this._stripAttachmentActionPrefix(cand);
          if (cleaned && !isPlaceholder(cleaned)) {
            realName = cleaned;
            break;
          }
        }
      }
    }

    // Determine extension and tag
    let fileType = 'IMG';
    if (realName) {
      const extMatch = realName.match(/\.([a-zA-Z0-9]+)$/);
      if (extMatch) {
        fileType = extMatch[1].toUpperCase();
      }
    }

    const isDefaultName = !realName;
    const baseLabel = totalImages > 1
      ? (GemiBoost.I18n?.t('imageLabelNumbered', [String(imgIdx + 1)], 'Image $1') || `Image ${imgIdx + 1}`)
      : (GemiBoost.I18n?.t('imageLabel', null, 'Image') || 'Image');
    const displayLabel = realName ? `[${fileType}] ${realName}` : `[IMG] ${baseLabel}`;

    return {
      fileName: realName || (totalImages > 1 ? `Image ${imgIdx + 1}` : 'Image'),
      fileType: fileType,
      fileCategory: 'image',
      display: displayLabel,
      isDefaultName: isDefaultName,
      imageIndex: imgIdx,
      totalImages: totalImages
    };
  },

  // Classify file type into one of the granular attachment categories (or fallback 'file')
  detectFileCategory: function (fileType, fileName, isFolder, isQuote, isGitHub) {
    if (isQuote || (fileType && fileType.toLowerCase() === 'quote')) {
      return 'quote';
    }

    if (isFolder || (fileType && fileType.toLowerCase() === 'folder')) {
      return 'folder';
    }

    if (isGitHub || (fileType && fileType.toLowerCase() === 'github')) {
      return 'github';
    }

    const ext = (fileType || '').toLowerCase();
    const name = (fileName || '').toLowerCase();

    if (ext === 'pdf' || name.endsWith('.pdf')) {
      return 'pdf';
    }

    const codeExts = [
      'py', 'js', 'ts', 'jsx', 'tsx', 'html', 'htm', 'css', 'scss', 'sass',
      'json', 'yaml', 'yml', 'xml', 'sql', 'sh', 'bash', 'zsh', 'c', 'cpp',
      'cc', 'cxx', 'h', 'hpp', 'java', 'go', 'rs', 'php', 'rb', 'swift',
      'kt', 'kts', 'dart', 'scala', 'r', 'lua', 'vue', 'svelte'
    ];
    if (codeExts.includes(ext) || codeExts.some((ce) => name.endsWith('.' + ce)) || ext === 'code') {
      return 'code';
    }

    const tableExts = ['csv', 'xlsx', 'xls', 'tsv', 'parquet', 'feather', 'ods'];
    if (tableExts.includes(ext) || tableExts.some((te) => name.endsWith('.' + te))) {
      return 'table';
    }

    const textExts = ['md', 'markdown', 'txt', 'rtf', 'log', 'doc', 'docx', 'odt', 'tex'];
    if (textExts.includes(ext) || textExts.some((te) => name.endsWith('.' + te))) {
      return 'text';
    }

    const audioExts = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'opus', 'wma'];
    if (audioExts.includes(ext) || audioExts.some((ae) => name.endsWith('.' + ae)) || ext === 'audio') {
      return 'audio';
    }

    const videoExts = ['mp4', 'mov', 'webm', 'mkv', 'avi', 'flv', 'wmv'];
    if (videoExts.includes(ext) || videoExts.some((ve) => name.endsWith('.' + ve)) || ext === 'video' || ext === 'youtube') {
      return 'video';
    }

    const archiveExts = ['zip', 'tar', 'gz', 'tgz', 'rar', '7z', 'bz2', 'xz'];
    if (archiveExts.includes(ext) || archiveExts.some((ae) => name.endsWith('.' + ae))) {
      return 'archive';
    }

    const imageExts = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'tiff'];
    if (imageExts.includes(ext) || imageExts.some((ie) => name.endsWith('.' + ie)) || ext === 'image') {
      return 'image';
    }

    return 'file';
  },

  // Detect whether a container represents a quoted text selection (Ask Gemini)
  isQuoteElement: function (fileEl, fileText) {
    if (!fileEl) return false;
    const text = fileText || fileEl.textContent || '';
    const cleanText = text.trim();

    // 0. Explicit Luminous file cards, code-link previews, and uploaded image previews are never quotes
    if (
      fileEl.matches?.('[data-test-id="uploaded-file"], .new-file-preview-container, .new-file-preview-file, [data-test-id="code-link-preview-container"], .code-link-preview-container') ||
      fileEl.querySelector?.('[data-test-id="uploaded-file"], [data-test-id="code-link-preview-container"], .code-link-preview-container, [data-test-id="filename-label"], [data-test-id="luminous-file-icon"], .new-file-preview-file, [data-test-id="uploaded-img"], .preview-image')
    ) {
      return false;
    }

    // 1. Explicit quote wrappers, material/gem quote icons, and leading quote arrows
    if (
      fileEl.matches?.('.submitted-quote-container, .submitted-quote-in-query, [class*="submitted-quote"], .quote-preview-container, [class*="quote-preview"]') ||
      fileEl.querySelector?.('.submitted-quote-container, .submitted-quote-in-query, [class*="submitted-quote"], .quote-preview-container, [class*="quote-preview"], gem-icon.submitted-quote-icon, gem-icon[class*="quote" i]')
    ) {
      return true;
    }

    const quoteIconNames = [
      'prompt_suggestion', 'submitted-quote-icon',
      'subdirectory_arrow_right', 'reply', 'reply_all', 'format_quote', 'quote',
      'turn_right', 'turn_slight_right', 'curved_arrow', 'forward', 'shortcut',
      'call_missed', 'call_missed_outgoing', 'arrow_right_alt', 'east',
      'keyboard_return', 'chat_paste_go'
    ];

    const iconEls = fileEl.querySelectorAll?.(
      'gem-icon, mat-icon, .material-icons, .material-symbols-outlined, [class*="mat-icon"], svg'
    );
    let hasCurvedSvgArrow = false;
    if (iconEls && iconEls.length > 0) {
      for (const iconEl of iconEls) {
        // Exclude close/delete action buttons
        if (iconEl.closest('button[aria-label*="close" i], button[aria-label*="remove" i], button[aria-label*="delete" i], button[aria-label*="关闭" i], button[aria-label*="删除" i]')) {
          continue;
        }

        const textName = (iconEl.textContent || '').trim().toLowerCase();
        const fontIcon = ((iconEl.getAttribute && iconEl.getAttribute('fontIcon')) || '').toLowerCase();
        const svgIcon = ((iconEl.getAttribute && iconEl.getAttribute('svgIcon')) || '').toLowerCase();
        const matName = ((iconEl.getAttribute && iconEl.getAttribute('data-mat-icon-name')) || '').toLowerCase();
        const dataIcon = ((iconEl.getAttribute && iconEl.getAttribute('data-icon')) || '').toLowerCase();
        const ariaLabel = ((iconEl.getAttribute && iconEl.getAttribute('aria-label')) || '').toLowerCase();
        const className = (typeof iconEl.className === 'string' ? iconEl.className : (iconEl.getAttribute && iconEl.getAttribute('class')) || '').toLowerCase();

        const combinedIconInfo = `${textName} ${fontIcon} ${svgIcon} ${matName} ${dataIcon} ${ariaLabel} ${className}`;
        if (quoteIconNames.some((name) => combinedIconInfo.includes(name))) {
          return true;
        }

        // Record SVG curved/hook arrow path as fallback (after filename guard, since CSV/PDF SVGs also contain 'C')
        if (iconEl.tagName && iconEl.tagName.toLowerCase() === 'svg') {
          const pathEl = iconEl.querySelector('path');
          const pathD = pathEl ? (pathEl.getAttribute('d') || '') : '';
          if (
            pathD.includes('C') ||
            pathD.includes('M9.5') ||
            pathD.includes('M6 5') ||
            pathD.includes('15.5 11') ||
            pathD.includes('19 15')
          ) {
            hasCurvedSvgArrow = true;
          }
        }
      }
    }

    // 2. Leading quote arrow symbol check (↪ \u21AA, ↳ \u21B3, ↵ \u21B5, ⤷ \u2937, ↩ \u21A9, ⮑ \u2B91, etc.)
    if (
      /^[↪↳↵⤷↩⮑⮡➜➔→]/i.test(cleanText) ||
      cleanText.includes('↪') ||
      cleanText.includes('↳') ||
      cleanText.includes('⤷')
    ) {
      return true;
    }

    // 3. Button filename guard to prevent real files (including SVGs with 'C' paths or names containing "quote") from matching generic quote rules
    const btns = fileEl.querySelectorAll?.('button[aria-label]') || [];
    for (const btn of btns) {
      const label = (btn.getAttribute?.('aria-label') || '').trim();
      const cleanedLabel = this._stripAttachmentActionPrefix(label);
      const extMatch = cleanedLabel.match(/\.([a-zA-Z0-9]{1,10})$/);
      if (
        extMatch &&
        !/^\d+$/.test(extMatch[1]) &&
        cleanedLabel.length <= 150 &&
        !/^https?:\/\//i.test(cleanedLabel) &&
        !/\s.*\.(?:com|org|net|edu|gov)$/i.test(cleanedLabel) &&
        /^[^\/\\:*?"<>|\r\n]+\.[a-zA-Z0-9]{1,10}$/.test(cleanedLabel)
      ) {
        return false;
      }
    }

    if (hasCurvedSvgArrow) {
      return true;
    }

    // 5. Generic configured quote/citation selector match
    if (GemiBoost.Config?.SELECTORS?.QUOTE_CONTAINER) {
      if (fileEl.matches?.(GemiBoost.Config.SELECTORS.QUOTE_CONTAINER)) {
        return true;
      }
      if (fileEl.querySelector?.(GemiBoost.Config.SELECTORS.QUOTE_CONTAINER)) {
        return true;
      }
    }
    if (
      fileEl.closest?.('[class*="quote"], [class*="citation"], [data-test-id*="quote"]') ||
      fileEl.matches?.('[class*="quote"], [class*="citation"], [data-test-id*="quote"]') ||
      fileEl.querySelector?.('blockquote')
    ) {
      return true;
    }

    // 6. Attribute / aria-label check on container or descendant elements
    const aria = ((fileEl.getAttribute && fileEl.getAttribute('aria-label')) || '').toLowerCase();
    if (
      aria.includes('quote') || aria.includes('citation') || aria.includes('selected') || aria.includes('引用')
    ) {
      return true;
    }
    const labeledDescendant = fileEl.querySelector?.(
      '[aria-label*="quote" i], [aria-label*="citation" i], [aria-label*="selected" i], [aria-label*="引用" i], [title*="quote" i], [title*="引用" i]'
    );
    if (labeledDescendant) {
      return true;
    }

    // 7. Heuristic check: no filename extension at line end, not folder/media/file-size/file-icon
    const endExtMatch = cleanText.match(/\.([a-zA-Z0-9]{1,10})$/m);
    const hasExtension = Boolean(endExtMatch && !/^\d+$/.test(endExtMatch[1]));
    const isFolder = this._hasFolderIndicator(fileEl);
    const isMedia = fileEl.querySelector?.('video, audio, img') !== null;
    const isKnownExtensionlessFile = /^(dockerfile|makefile|license|readme|gemfile|procfile|vagrantfile|jenkinsfile)$/i.test(cleanText.trim());
    const hasFileSize = /\b\d+(\.\d+)?\s*(b|kb|mb|gb|tb|bytes|字节|千字节|兆字节)\b/i.test(cleanText);
    const hasFileDocIcon = Boolean(
      fileEl.querySelector?.(
        'mat-icon[fontIcon*="file" i], mat-icon[fontIcon*="description" i], [class*="file-icon"], [class*="doc-icon"], img[alt*="icon" i]'
      ) ||
      Array.from(fileEl.querySelectorAll?.('mat-icon') || []).some((m) => {
        const name = `${m.textContent || ''} ${m.getAttribute?.('fontIcon') || ''} ${m.getAttribute?.('data-mat-icon-name') || ''}`.toLowerCase();
        return ['description', 'insert_drive_file', 'draft', 'file_present', 'article', 'attach_file', 'picture_as_pdf', 'text_snippet'].some((n) => name.includes(n));
      })
    );

    if (!hasExtension && !isFolder && !isMedia && !isKnownExtensionlessFile && !hasFileSize && !hasFileDocIcon && cleanText.length > 0) {
      return true;
    }

    return false;
  },

  // Extract and clean raw text from a quote container, stripping UI noise elements
  extractCleanQuoteText: function (fileEl) {
    if (!fileEl) return '';
    try {
      const clone = fileEl.cloneNode(true);
      // Remove noise elements: action buttons, visually-hidden screen reader labels, icons, SVGs
      clone.querySelectorAll(
        'button, .cdk-visually-hidden, [class*="visually-hidden"], gem-icon, mat-icon, .material-icons, .material-symbols-outlined, [class*="mat-icon"], svg'
      ).forEach((el) => el.remove());
      let raw = clone.textContent || '';
      // Strip leading arrow characters, quotation marks, and normalize whitespace
      raw = raw.replace(/^[↪↳↵⤷↩⮑⮡➜➔→"“'「『«\s]+/, '').replace(/[”'」』»\s]+$/, '').replace(/\s+/g, ' ').trim();
      return raw;
    } catch (e) {
      const text = fileEl.textContent || '';
      return text.replace(/^[↪↳↵⤷↩⮑⮡➜➔→"“'「『«\s]+/, '').replace(/[”'」』»\s]+$/, '').replace(/\s+/g, ' ').trim();
    }
  },

  // Inspect a file container for a downloadable user-uploaded <video> or <audio> element
  _getUserMediaElementInfo: function (fileEl) {
    if (!fileEl || typeof fileEl.querySelector !== 'function') return null;
    const videoEl = fileEl.querySelector('video');
    const audioEl = !videoEl ? fileEl.querySelector('audio') : null;
    const mediaEl = videoEl || audioEl;
    if (!mediaEl) return null;

    const mediaKind = videoEl ? 'video' : 'audio';
    const sourceEl = mediaEl.querySelector?.('source');
    const mediaSrc =
      mediaEl.currentSrc ||
      mediaEl.getAttribute?.('src') ||
      sourceEl?.getAttribute?.('src') ||
      sourceEl?.src ||
      '';
    const isDownloadableMediaSrc = Boolean(
      mediaSrc &&
      (/^blob:/i.test(mediaSrc) || GemiBoost.Assets?.isAllowedDownloadHost?.(mediaSrc))
    );

    return {
      mediaEl,
      mediaKind,
      mediaSrc,
      isDownloadableMediaSrc
    };
  },

  // Detect whether a file container represents a Google Drive / Docs / Sheets / Slides reference
  _isGoogleDriveAttachment: function (fileEl, fMeta) {
    if (!fileEl) return false;
    const extMatch = (fMeta?.fullFileName || '').match(/\.([a-zA-Z0-9]{1,10})$/);
    const hasExplicitLocalExt = Boolean(extMatch && !/^\d+$/.test(extMatch[1]));
    if (!hasExplicitLocalExt && (fMeta?.fileType === 'SHEET' || fMeta?.fileType === 'SLIDE')) {
      return true;
    }
    if (
      fileEl.querySelector?.(
        'a[href*="drive.google.com/"]:not([href*="/viewer/"]), a[href*="docs.google.com/"]'
      )
    ) {
      return true;
    }
    if (
      fileEl.querySelector?.(
        'img[src*="drive-thirdparty.googleusercontent.com"][src*="vnd.google-apps."], img[alt*="google docs" i], img[alt*="google sheets" i], img[alt*="google slides" i], img[alt*="google drive" i]'
      )
    ) {
      return true;
    }
    if (!hasExplicitLocalExt && fMeta?.fileType === 'DOC') {
      if (fileEl.querySelector?.('img[alt*="docs icon" i]')) {
        return true;
      }
    }
    return false;
  },

  // Extract structured user turn (text content and attached multimodal files)
  extractUserTurn: function (promptEl, options = {}) {
    const {
      assetCollector = null,
      turnIndex = 1,
      userFileMatcher = null
    } = options || {};

    // A. Collect image and file/quote attachments via shared DOM resolvers
    const attachments = [];
    const attachmentItems = [];
    const pushAttachment = (label, { placeholder = '', kind = 'text', isAsset = false } = {}) => {
      attachments.push(label);
      attachmentItems.push({ label, placeholder, kind, isAsset });
    };

    const fileElements = this.getFileAndQuoteElements(promptEl);
    const images = this.getValidImages(promptEl, fileElements);

    // B. Images uploaded by user
    images.forEach((img, imgIdx) => {
      const imgInfo = this.extractImageInfo(img, imgIdx, images.length);
      const label = (!imgInfo.isDefaultName && imgInfo.fileName)
        ? `[${imgInfo.fileType || 'Image'}] ${imgInfo.fileName}`
        : (images.length > 1 ? `[Image ${imgIdx + 1}]` : '[Image]');
      const imgSrc = img.currentSrc || img.src || (img.getAttribute && img.getAttribute('src')) || '';
      let placeholder = '';
      let isAsset = false;

      if (assetCollector && GemiBoost.Assets?.isSupportedImageSrc?.(imgSrc)) {
        const task = assetCollector.registerTask({
          kind: 'image',
          origin: 'user',
          element: img,
          rawUrl: imgSrc,
          alt: (!imgInfo.isDefaultName && imgInfo.fileName)
            ? imgInfo.fileName
            : (images.length > 1 ? `Image ${imgIdx + 1}` : 'Uploaded Image'),
          fileName: (!imgInfo.isDefaultName && imgInfo.fileName) ? imgInfo.fileName : '',
          turnIndex,
          inTableCell: false
        });
        placeholder = task.placeholder;
        isAsset = true;
      }

      pushAttachment(label, { placeholder, kind: 'image', isAsset });
    });

    // C. Attached files, documents, media, and quotes
    let text = this.getPromptTextWithoutAttachments(promptEl, fileElements);
    let hasQuote = false;
    const { fileContainer, fileCard } = this._getAttachmentSelectors();

    fileElements.forEach((fileEl) => {
      const fileText = fileEl.textContent ? fileEl.textContent.trim() : '';

      // Check if container represents a quoted text selection (Ask Gemini)
      if (fileText && this.isQuoteElement(fileEl, fileText)) {
        hasQuote = true;
        const cleanQuote = this.extractCleanQuoteText(fileEl) || fileText.replace(/^[↪↳↵⤷↩⮑⮡➜➔→"“'「『«\s]+/, '').replace(/\s+/g, ' ').trim();
        // Quote represents conversation context, keep full text without 100-char truncation
        pushAttachment(`[Quote] ${cleanQuote}`, { kind: 'quote' });
        return;
      }

      if (!fileText && fileEl.querySelector?.('video, audio')) {
        const mediaInfo = this._getUserMediaElementInfo(fileEl);
        const isAudioOnly = mediaInfo?.mediaKind === 'audio';
        const audioLabel = GemiBoost.I18n?.t('audioFileLabel', null, 'Audio file') || 'Audio file';
        const videoLabel = GemiBoost.I18n?.t('videoFileLabel', null, 'Video file') || 'Video file';
        const defaultName = isAudioOnly ? audioLabel : videoLabel;
        const label = isAudioOnly ? `[Audio] ${audioLabel}` : `[Video] ${videoLabel}`;
        let placeholder = '';
        let isAsset = false;

        if (assetCollector && mediaInfo?.isDownloadableMediaSrc) {
          const task = assetCollector.registerTask({
            kind: mediaInfo.mediaKind,
            origin: 'user',
            element: mediaInfo.mediaEl,
            rawUrl: mediaInfo.mediaSrc,
            fileName: defaultName,
            turnIndex,
            inTableCell: false
          });
          placeholder = task.placeholder;
          isAsset = true;
        }

        pushAttachment(label, { placeholder, kind: mediaInfo?.mediaKind || 'video', isAsset });
        return;
      }

      const fMeta = this.extractFileInfo(fileEl, fileText);
      const lower = fileText.toLowerCase();
      const lowerFull = (fMeta.fullFileName || '').toLowerCase();
      const elHtml = (fileEl.outerHTML || '').toLowerCase();

      const fName = fMeta.fileName;
      const ext = fMeta.ext;
      const category = fMeta.fileCategory;

      const mediaInfo = this._getUserMediaElementInfo(fileEl);
      const isDriveRef = this._isGoogleDriveAttachment(fileEl, fMeta);
      const isAudio =
        category !== 'github' &&
        (/\.(mp3|wav|m4a|aac|ogg|flac)($|\s)/i.test(lowerFull) ||
          elHtml.includes('audio') ||
          fileEl.querySelector('audio'));
      const isImageFile = /\.(png|jpe?g|gif|webp|bmp|svg)($|\s)/i.test(lowerFull);
      const hasFileExtension = /\.[a-zA-Z0-9]{1,10}($|\s)/.test(lowerFull);
      const hasExplicitYouTubeEmbed =
        category !== 'github' &&
        Boolean(
          fileEl.querySelector?.(
            'a[href*="youtube.com"], a[href*="youtu.be"], img[alt*="youtube" i], img[src*="youtube"]'
          )
        );
      const hasTextYouTubeHint =
        category !== 'github' &&
        !hasFileExtension &&
        !ext &&
        (lower.includes('youtube') || lower.includes('youtu.be'));

      const folderFallback = GemiBoost.I18n?.t('folderLabel', null, 'Folder') || 'Folder';
      const audioFallback = GemiBoost.I18n?.t('audioFileLabel', null, 'Audio file') || 'Audio file';
      const videoFallback = GemiBoost.I18n?.t('videoFileLabel', null, 'Video file') || 'Video file';

      // Direct <video> / <audio> attachment with downloadable src inside the file element
      if (
        assetCollector &&
        category !== 'github' &&
        category !== 'folder' &&
        !isDriveRef &&
        !hasExplicitYouTubeEmbed &&
        mediaInfo?.isDownloadableMediaSrc
      ) {
        const isAudioMedia = mediaInfo.mediaKind === 'audio';
        const fallbackMediaName = isAudioMedia ? audioFallback : videoFallback;
        const displayName = fName || fallbackMediaName;
        const label = isAudioMedia ? `[Audio] ${displayName}` : `[Video] ${displayName}`;
        const task = assetCollector.registerTask({
          kind: mediaInfo.mediaKind,
          origin: 'user',
          element: mediaInfo.mediaEl,
          rawUrl: mediaInfo.mediaSrc,
          fileName: fMeta.fullFileName || displayName,
          turnIndex,
          inTableCell: false
        });
        pushAttachment(label, {
          placeholder: task.placeholder,
          kind: mediaInfo.mediaKind,
          isAsset: true
        });
        return;
      }

      if (category === 'github') {
        const displayTarget = (fName || fMeta.sourceUrl || 'GitHub').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
        const safeUrl = fMeta.sourceUrl
          ? fMeta.sourceUrl.replace(/\s+/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')
          : '';
        const attTag = safeUrl ? `[GitHub] [${displayTarget}](${safeUrl})` : `[GitHub] ${displayTarget}`;
        pushAttachment(attTag, { kind: 'github' });
        return;
      }

      if (category === 'folder') {
        pushAttachment(`[Folder] ${fName || folderFallback}`, { kind: 'folder' });
        return;
      }

      if (hasExplicitYouTubeEmbed) {
        pushAttachment('[YouTube Video]', { kind: 'youtube' });
        return;
      }

      // Check whether this file element qualifies as a downloadable user file before plain-text YouTube fallback
      let attTag = '';
      let badgeType = 'File';
      let canMatchDownload = false;

      if (category === 'audio') {
        badgeType = 'Audio';
        attTag = `[Audio] ${fName || audioFallback}`;
        canMatchDownload = true;
      } else if (category === 'video' || (!isAudio && fileEl.querySelector?.('video'))) {
        badgeType = 'Video';
        attTag = `[Video] ${fName || videoFallback}`;
        canMatchDownload = true;
      } else if (category === 'pdf') {
        badgeType = 'PDF';
        attTag = `[PDF] ${fName}`;
        canMatchDownload = true;
      } else if (category === 'code') {
        badgeType = ext || 'Code';
        attTag = `[${badgeType}] ${fName}`;
        canMatchDownload = true;
      } else if (category === 'table') {
        badgeType = ext || 'Table';
        attTag = `[${badgeType}] ${fName}`;
        canMatchDownload = true;
      } else if (category === 'archive') {
        badgeType = ext || 'Archive';
        attTag = `[${badgeType}] ${fName}`;
        canMatchDownload = true;
      } else if (category === 'text') {
        badgeType = ext || 'Text';
        attTag = `[${badgeType}] ${fName}`;
        canMatchDownload = true;
      } else if (category === 'image' || isImageFile) {
        if (fName && !this.isPlaceholderImageLabel(fName) && (/\.[a-zA-Z0-9]{2,5}$/.test(fName) || fileEl.matches?.(fileCard))) {
          badgeType = ext || 'IMG';
          attTag = `[${badgeType}] ${fName}`;
          canMatchDownload = true;
        } else if (images.length === 0) {
          attTag = '[Image]';
        }
      } else if (hasFileExtension || fileEl.matches?.(`${fileContainer}, ${fileCard}`)) {
        if (fName && fName.length < 150) {
          badgeType = ext || 'Document';
          attTag = `[${badgeType}] ${fName}`;
          canMatchDownload = true;
        }
      }

      if (canMatchDownload && !isDriveRef && assetCollector && userFileMatcher) {
        const matched = userFileMatcher.match(fMeta);
        if (matched && matched.url) {
          const resolvedName = matched.resolvedFileName || fMeta.fullFileName || fMeta.fileName || fName || 'file';
          const resolvedExtMatch = resolvedName.match(/\.([a-zA-Z0-9]{1,10})$/);
          const resolvedExt =
            resolvedExtMatch && !/^\d+$/.test(resolvedExtMatch[1])
              ? resolvedExtMatch[1].toUpperCase()
              : '';
          const effectiveBadge =
            (resolvedExt && (!ext || badgeType === 'Document' || badgeType === 'File' || (ext === 'DOC' && resolvedExt === 'DOCX')))
              ? resolvedExt
              : (badgeType || 'File');
          const task = assetCollector.registerTask({
            kind: 'file',
            origin: 'user',
            element: fileEl,
            rawUrl: matched.url,
            fileName: resolvedName,
            fileType: effectiveBadge,
            turnIndex,
            inTableCell: false
          });
          pushAttachment(`[${effectiveBadge}] ${resolvedName}`, {
            placeholder: task.placeholder,
            kind: 'file',
            isAsset: true
          });
          return;
        }
      }

      if (hasTextYouTubeHint && !isDriveRef && !fileEl.querySelector?.('video, audio')) {
        pushAttachment('[YouTube Video]', { kind: 'youtube' });
        return;
      }

      if (attTag) {
        pushAttachment(attTag, { kind: category || 'file' });
      }
    });

    if (hasQuote && text) {
      text = text.replace(/^[↪↳↵⤷↩⮑⮡➜➔→]+\s*/, '').trim();
    }

    return {
      text,
      attachments,
      attachmentItems
    };
  },

  // Backward-compatible string extractor
  extractUserMessage: function (promptEl) {
    const turn = this.extractUserTurn(promptEl);
    const parts = [];
    if (turn.attachments) parts.push(...turn.attachments.map((a) => `> ${a}`));
    if (turn.text) parts.push(turn.text);
    return parts.join('\n\n');
  },

  // Locate the model-response element that corresponds to a user-query
  findAssociatedModelResponse: function (promptEl, index, allModelResponses) {
    // Strategy 1: Forward sibling traversal
    let next = promptEl.nextElementSibling;
    while (next && !next.matches?.(GemiBoost.Config.SELECTORS.USER_QUERY)) {
      if (next.matches?.(GemiBoost.Config.SELECTORS.MODEL_RESPONSE)) {
        return next;
      }
      const childModel = next.querySelector?.(GemiBoost.Config.SELECTORS.MODEL_RESPONSE);
      if (childModel) {
        return childModel;
      }
      next = next.nextElementSibling;
    }

    // Strategy 2: Common parent wrapper
    const parentContainer = promptEl.parentElement;
    if (parentContainer) {
      const containerModel = parentContainer.querySelector(GemiBoost.Config.SELECTORS.MODEL_RESPONSE);
      if (containerModel) {
        return containerModel;
      }
    }

    // Strategy 3: Index-based mapping fallback
    if (index < allModelResponses.length) {
      return allModelResponses[index];
    }

    return null;
  },

  // Extract the conversation title from DOM or document.title
  extractChatTitle: function () {
    const titleEl = document.querySelector(GemiBoost.Config.SELECTORS.CHAT_TITLE);
    if (titleEl && titleEl.textContent && titleEl.textContent.trim()) {
      return titleEl.textContent.trim();
    }

    const docTitle = document.title || '';
    const cleaned = docTitle
      .replace(/ - Google Gemini$/i, '')
      .replace(/ - Gemini$/i, '')
      .replace(/^Gemini - /i, '')
      .trim();

    if (cleaned && cleaned.toLowerCase() !== 'gemini') {
      return cleaned;
    }

    const firstQuery = GemiBoost.Utils.getFirstQueryText();
    if (firstQuery) {
      return firstQuery.substring(0, 30);
    }

    return 'Gemini_Conversation';
  },

  // Parse account index and profile-link status from a single href/data-url string
  _parseHrefAccountInfo: function (rawHref) {
    if (!rawHref) return { index: null, isActiveProfileLink: false };
    try {
      const base = typeof location !== 'undefined' && location.origin ? location.origin : 'https://gemini.google.com';
      const parsed = new URL(rawHref, base);
      const isSignOutOrManage =
        /SignOutOptions|ManageAccount/i.test(parsed.pathname) ||
        parsed.hostname === 'myaccount.google.com';

      const pathMatch = parsed.pathname.match(/^\/u\/(\d+)(?:\/|$)/);
      if (pathMatch) {
        return { index: pathMatch[1], isActiveProfileLink: isSignOutOrManage };
      }

      const authuser = parsed.searchParams.get('authuser');
      if (authuser && /^\d+$/.test(authuser.trim())) {
        return { index: authuser.trim(), isActiveProfileLink: isSignOutOrManage };
      }

      if (isSignOutOrManage) {
        const cont = parsed.searchParams.get('continue');
        if (cont && GemiBoost.Utils?.getAccountIndex) {
          const contIdx = GemiBoost.Utils.getAccountIndex(cont);
          if (contIdx !== null) {
            return { index: contIdx, isActiveProfileLink: true };
          }
        }
        return { index: null, isActiveProfileLink: true };
      }
    } catch (e) {}
    return { index: null, isActiveProfileLink: false };
  },

  // Extract normalized whitespace-separated text from descendant text nodes (prevents adjacent div concatenation)
  _getNormalizedElementText: function (el) {
    if (!el) return '';
    const chunks = [];
    const walk = (node, depth) => {
      if (!node || depth > 12) return;
      if (node.nodeType === 3) {
        const val = (node.nodeValue || '').trim();
        if (val) chunks.push(val);
        return;
      }
      if (node.nodeType === 1) {
        const tag = node.tagName ? node.tagName.toLowerCase() : '';
        if (tag === 'script' || tag === 'style' || tag === 'svg') return;
        const children = node.childNodes || [];
        for (let i = 0; i < children.length; i++) {
          walk(children[i], depth + 1);
        }
      }
    };
    walk(el, 0);
    if (chunks.length > 0) {
      return chunks.join(' ');
    }
    return (el.textContent || '').trim();
  },

  // Extract an explicit numeric Google account index (/u/<n>/ or authuser=<n>) associated with a DOM element
  _extractElementAccountIndex: function (el) {
    if (!el) return { index: null, isActiveProfileLink: false };

    const attrIndex =
      el.getAttribute?.('data-authuser') ??
      el.getAttribute?.('data-account-index') ??
      el.getAttribute?.('data-user-index');
    if (attrIndex !== null && attrIndex !== undefined && /^\d+$/.test(String(attrIndex).trim())) {
      return { index: String(attrIndex).trim(), isActiveProfileLink: false };
    }

    const directOrAncestorLink = el.matches?.('a[href]') ? el : el.closest?.('a[href]');
    if (directOrAncestorLink) {
      return this._parseHrefAccountInfo(directOrAncestorLink.getAttribute?.('href') || '');
    }

    const rawDataUrl = el.getAttribute?.('data-url') || '';
    if (rawDataUrl) {
      const info = this._parseHrefAccountInfo(rawDataUrl);
      if (info.index !== null || info.isActiveProfileLink) {
        return info;
      }
    }

    const isBroadContainer = el.matches?.('#gb, header, [role="banner"], one-google-bar, bard-sidenav');
    const nestedEmailNodes = el.querySelectorAll?.('[data-email*="@"], [data-identifier*="@"], [aria-label*="@"]')?.length || 0;
    if (!isBroadContainer && nestedEmailNodes <= 1) {
      const childAuthEls = Array.from(el.querySelectorAll?.('[data-authuser], [data-account-index], [data-user-index]') || []);
      const attrIndices = new Set();
      for (const childAuthEl of childAuthEls) {
        const childIdx =
          childAuthEl.getAttribute?.('data-authuser') ??
          childAuthEl.getAttribute?.('data-account-index') ??
          childAuthEl.getAttribute?.('data-user-index');
        if (childIdx !== null && childIdx !== undefined && /^\d+$/.test(String(childIdx).trim())) {
          attrIndices.add(String(childIdx).trim());
        }
      }
      if (attrIndices.size === 1) {
        return { index: Array.from(attrIndices)[0], isActiveProfileLink: false };
      }
      if (attrIndices.size > 1) {
        return { index: null, isActiveProfileLink: false };
      }

      const childLinks = Array.from(el.querySelectorAll?.('a[href*="/u/"], a[href*="authuser="], a[href*="SignOutOptions"], a[href*="ManageAccount"]') || []);
      if (childLinks.length > 0) {
        const linkIndices = new Set();
        let activeProfileInfo = null;
        for (const link of childLinks) {
          const info = this._parseHrefAccountInfo(link.getAttribute?.('href') || '');
          if (info.index !== null) linkIndices.add(info.index);
          if (info.isActiveProfileLink && !activeProfileInfo) {
            activeProfileInfo = info;
          }
        }
        if (linkIndices.size > 1) {
          return { index: null, isActiveProfileLink: false };
        }
        if (linkIndices.size === 1) {
          const onlyIdx = Array.from(linkIndices)[0];
          return {
            index: onlyIdx,
            isActiveProfileLink: Boolean(activeProfileInfo && (activeProfileInfo.index === null || activeProfileInfo.index === onlyIdx))
          };
        }
        if (activeProfileInfo) {
          return activeProfileInfo;
        }
      }
    }

    return { index: null, isActiveProfileLink: false };
  },

  // Check whether an account candidate node or one of its ancestors is hidden from view
  _isElementHiddenForAccount: function (el) {
    let cur = el;
    let steps = 0;
    while (cur && steps < 25) {
      if (
        cur.hasAttribute?.('hidden') ||
        cur.getAttribute?.('aria-hidden') === 'true' ||
        cur.hasAttribute?.('inert') ||
        cur.classList?.contains?.('cdk-visually-hidden')
      ) {
        return true;
      }
      if (
        cur.style &&
        (cur.style.display === 'none' || cur.style.visibility === 'hidden' || cur.style.opacity === '0')
      ) {
        return true;
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try {
          const cs = window.getComputedStyle(cur);
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || cs.opacity === '0')) {
            return true;
          }
        } catch (e) {}
      }
      if (typeof document !== 'undefined' && (cur === document.body || cur === document.documentElement)) {
        break;
      }
      cur = cur.parentElement;
      steps++;
    }
    return false;
  },

  // Check whether an aria-label explicitly identifies a Google Account trigger across supported locales
  _isAccountAriaLabel: function (ariaLower) {
    if (!ariaLower) return false;
    return (
      ariaLower.includes('google account') ||
      ariaLower.includes('google 账号') ||
      ariaLower.includes('google 账户') ||
      ariaLower.includes('google 帳戶') ||
      ariaLower.includes('google アカウント') ||
      ariaLower.includes('google 계정') ||
      ariaLower.includes('google-konto') ||
      ariaLower.includes('compte google') ||
      ariaLower.includes('cuenta de google') ||
      ariaLower.includes('conta do google') ||
      ariaLower.includes('account google')
    );
  },

  // Return the MAIN-world WIZ_global_data email only when its captured account scope matches the current URL
  _getMatchedPageAccountEmail: function (activeUrlIndex, activeAuthEmail) {
    const info = this._pageAccountInfo;
    if (!info || !info.email) return '';
    const capturedIdx = info.accountIndex !== undefined ? info.accountIndex : null;
    const currentIdx = activeUrlIndex !== undefined ? activeUrlIndex : null;
    const scopeMatches =
      capturedIdx === currentIdx ||
      (capturedIdx === null && currentIdx === '0') ||
      (capturedIdx === '0' && currentIdx === null);
    if (!scopeMatches) return '';
    if (activeAuthEmail && info.email.toLowerCase() !== activeAuthEmail) return '';
    return info.email;
  },

  // Extract active tab's Google account email from DOM (with WIZ_global_data fallback) while ignoring switcher/chat nodes
  extractUserAccount: function () {
    try {
      const emailRe = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;
      const isLikelyEmail = (val) => Boolean(val && !/\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif)$/i.test(val));
      const activeUrlIndex = GemiBoost.Utils?.getAccountIndex
        ? GemiBoost.Utils.getAccountIndex()
        : null;
      let activeAuthEmail = '';
      try {
        const searchStr = typeof location !== 'undefined' ? location.search : '';
        if (searchStr) {
          const au = new URLSearchParams(searchStr).get('authuser');
          if (au && au.includes('@')) activeAuthEmail = au.trim().toLowerCase();
        }
      } catch (e) {}

      const pageAccountEmail = this._getMatchedPageAccountEmail(activeUrlIndex, activeAuthEmail);

      const hardExcludedSelector = [
        'infinite-scroller',
        'user-query',
        'model-response',
        '.chat-history',
        'conversations-list',
        `#${GemiBoost.Config?.DOM_IDS?.CONTAINER || 'gemiboost-toc-container'}`
      ].join(', ');

      const sidenavExcludedSelector = [
        'gems-list',
        'bot-list',
        '[class*="gem-list"]',
        '[class*="bot-list"]',
        '[class*="conversation"]',
        '[data-test-id*="conversation"]',
        '[data-test-id*="gem"]'
      ].join(', ');

      const sidenavAccountSelector = [
        'sidenav-mavatar-footer',
        '[class*="mavatar"]',
        '[data-test-id*="account-footer"]',
        '[data-test-id*="account-button"]'
      ].join(', ');

      const switcherContainerSelector = [
        '[role="menu"]',
        '[role="dialog"]',
        '[role="listbox"]',
        '[role="menuitem"]',
        '.gb_Zc',
        '[class*="account-switcher"]',
        '[class*="account-list"]'
      ].join(', ');

      const headerContainerSelector = [
        '#gb',
        'one-google-bar',
        '[data-ogsr-up]',
        'header',
        '[role="banner"]',
        'top-bar-actions'
      ].join(', ');

      const candidateSet = new Set();
      const primarySelectors = [
        'button[aria-label*="@"]',
        'a[aria-label*="@"]',
        '[role="button"][aria-label*="@"]',
        '[data-identifier*="@"]',
        '[data-email*="@"]',
        '#gb [aria-label*="@"]',
        'one-google-bar [aria-label*="@"]',
        'header [aria-label*="@"]',
        '[role="banner"] [aria-label*="@"]',
        '[aria-label*="Google 账号"]',
        '[aria-label*="Google 账户"]',
        '[aria-label*="Google 帳戶"]',
        '[aria-label*="Google Account"]',
        '[aria-label*="Google アカウント"]',
        '[aria-label*="Google 계정"]',
        '[aria-label*="Google-Konto"]',
        '[aria-label*="Compte Google"]',
        '[aria-label*="Cuenta de Google"]',
        '[aria-label*="Conta do Google"]',
        '[aria-label*="Account Google"]',
        'a[href*="SignOutOptions"]',
        'a[href*="ManageAccount"]',
        'a[href*="myaccount.google.com"]',
        'sidenav-mavatar-footer a[href]',
        'sidenav-mavatar-footer button',
        'sidenav-mavatar-footer [role="button"]',
        'sidenav-mavatar-footer [aria-label*="@"]',
        'sidenav-mavatar-footer [data-identifier*="@"]',
        'sidenav-mavatar-footer [data-email*="@"]',
        '#gb a[href*="/u/"]',
        '#gb a[href*="authuser="]',
        '#gb a[href*="SignOutOptions"]',
        '#gb [data-authuser]',
        '#gb [data-account-index]',
        '#gb [data-user-index]',
        'one-google-bar a[href*="/u/"]',
        'one-google-bar a[href*="authuser="]',
        'header a[href*="/u/"]',
        'header a[href*="authuser="]',
        '[role="banner"] a[href*="/u/"]',
        '[role="banner"] a[href*="authuser="]',
        '[role="dialog"] a[href*="/u/"]',
        '[role="dialog"] a[href*="authuser="]',
        '[role="menu"] a[href*="/u/"]',
        '[role="menu"] a[href*="authuser="]',
        '[role="listbox"] a[href*="/u/"]',
        '[class*="account-switcher"] a[href]',
        '[class*="account-list"] a[href]'
      ].join(', ');

      document.querySelectorAll(primarySelectors).forEach((el) => candidateSet.add(el));
      document
        .querySelectorAll('img.user-icon, [class*="avatar"] img, #gb img[alt*="@"], header img[alt*="@"], [role="banner"] img[alt*="@"], sidenav-mavatar-footer img[alt*="@"], a[href*="SignOutOptions"] img[alt*="@"], a[href*="ManageAccount"] img[alt*="@"]')
        .forEach((el) => candidateSet.add(el));

      const baseUrl = typeof location !== 'undefined' && location.origin ? location.origin : 'https://gemini.google.com';
      let bestEmail = '';
      let bestScore = -Infinity;

      for (const el of candidateSet) {
        if (!el || el.closest?.(hardExcludedSelector)) continue;

        const ariaLabel = el.getAttribute?.('aria-label') || '';
        const ariaLower = ariaLabel.toLowerCase();
        const { index: elIndex, isActiveProfileLink } = this._extractElementAccountIndex(el);

        // Allow only dedicated account triggers/footers inside bard-sidenav (never chat/gem items)
        if (el.closest?.('bard-sidenav')) {
          if (el.closest?.(sidenavExcludedSelector) && !isActiveProfileLink && !el.closest?.(sidenavAccountSelector)) continue;
          const anchorEl = el.matches?.('a[href]') ? el : el.closest?.('a[href]');
          let isAppOrGemNavLink = false;
          if (anchorEl && !isActiveProfileLink) {
            try {
              const parsed = new URL(anchorEl.getAttribute?.('href') || '', baseUrl);
              isAppOrGemNavLink = /^\/(?:u\/\d+\/)?(?:app|gem|share)(?:\/|$)/.test(parsed.pathname);
            } catch (e) {}
          }
          if (isAppOrGemNavLink) continue;

          const isAllowedInSidenav =
            isActiveProfileLink ||
            Boolean(el.closest?.(sidenavAccountSelector)) ||
            (this._isAccountAriaLabel(ariaLower) && !el.closest?.('[role="menuitem"]'));
          if (!isAllowedInSidenav) continue;
        }

        const dataIdentifier = el.getAttribute?.('data-identifier') || '';
        const dataEmail = el.getAttribute?.('data-email') || '';
        const titleAttr = el.getAttribute?.('title') || el.title || '';
        const altAttr = el.getAttribute?.('alt') || el.alt || '';

        const attrText = `${ariaLabel} ${dataIdentifier} ${dataEmail} ${titleAttr} ${altAttr}`;
        const attrEmails = (attrText.match(new RegExp(emailRe.source, 'g')) || []).filter(isLikelyEmail);
        let match = attrEmails.length > 0 ? [attrEmails[0], attrEmails[0]] : null;
        if (!match && !el.querySelector?.('[aria-label*="@"], [data-email*="@"], [data-identifier*="@"]')) {
          const ownText = this._getNormalizedElementText(el);
          if (ownText && ownText.length < 200) {
            const allMatches = (ownText.match(new RegExp(emailRe.source, 'g')) || []).filter(isLikelyEmail);
            if (allMatches.length === 1) {
              match = [allMatches[0], allMatches[0]];
            }
          }
        }
        if (!match || !isLikelyEmail(match[1])) continue;
        const email = match[1];
        const matchesActiveAuthEmail = Boolean(activeAuthEmail && email.toLowerCase() === activeAuthEmail);

        if (activeUrlIndex !== null) {
          if (elIndex !== null && elIndex !== activeUrlIndex) continue;
        } else if (!matchesActiveAuthEmail && elIndex !== null && elIndex !== '0' && !isActiveProfileLink) {
          continue;
        }

        let score = 0;
        if (matchesActiveAuthEmail) {
          score += 60;
        }

        const isHidden = this._isElementHiddenForAccount(el);
        if (isHidden) {
          // Ensure hidden switcher items or display:none triggers cannot reach >= 0 via context bonuses
          score -= 310;
        } else {
          score += 20;
        }

        const inSwitcher = Boolean(el.closest?.(switcherContainerSelector));
        if (inSwitcher) {
          score -= 35;
        } else {
          if (el.matches?.('button, a, [role="button"]')) {
            score += 20;
          }
          if (el.closest?.(headerContainerSelector)) {
            score += 30;
          } else if (el.closest?.(sidenavAccountSelector)) {
            score += 25;
          }
        }

        if (this._isAccountAriaLabel(ariaLower)) {
          score += 35;
        } else if (ariaLower.includes('google')) {
          score += 15;
        }

        if (isActiveProfileLink) {
          score += 40;
        }

        if (el.hasAttribute?.('aria-haspopup') || el.hasAttribute?.('aria-expanded')) {
          score += 25;
        }

        const ariaCurrent = el.getAttribute?.('aria-current');
        const ariaSelected = el.getAttribute?.('aria-selected');
        const isExplicitActive =
          ariaCurrent === 'true' ||
          ariaSelected === 'true' ||
          el.getAttribute?.('data-active') === 'true' ||
          el.getAttribute?.('data-is-active') === 'true' ||
          el.getAttribute?.('data-selected') === 'true';
        if (isExplicitActive) {
          score += 35;
        } else if (ariaCurrent === 'false' || ariaSelected === 'false') {
          score -= 40;
        }

        if (el.tagName?.toLowerCase() === 'img' || el.querySelector?.('img')) {
          score += 10;
        }

        if (activeUrlIndex !== null && elIndex === activeUrlIndex) {
          score += 45;
        } else if (activeUrlIndex === null && elIndex === '0') {
          score += 15;
        }

        if (!isHidden && pageAccountEmail && email.toLowerCase() === pageAccountEmail.toLowerCase()) {
          score += 25;
        }

        if (score > bestScore) {
          bestScore = score;
          bestEmail = email;
        }
      }

      if (bestScore >= 0 && bestEmail) {
        return bestEmail;
      }

      if (pageAccountEmail) {
        return pageAccountEmail;
      }

      return '';
    } catch (e) {
      console.warn('[GemiBoost] Could not extract user account:', e);
    }
    return '';
  },

  // Extract all (user-query, model-response) pairs in chronological order
  extractConversationData: function (settings = {}, assetCollector = null) {
    const title = this.extractChatTitle();
    const account = settings.includeAccount ? this.extractUserAccount() : '';
    const userPrompts = Array.from(document.querySelectorAll(GemiBoost.Config.SELECTORS.USER_QUERY));
    const modelResponses = Array.from(document.querySelectorAll(GemiBoost.Config.SELECTORS.MODEL_RESPONSE));
    const markdownOptions = { ...settings, includeThinking: false };
    const chatId = GemiBoost.Utils?.getChatId ? (GemiBoost.Utils.getChatId() || '') : '';
    const userFileMatcher = assetCollector ? this.createUserFileMatcher(chatId) : null;

    const turns = [];

    userPrompts.forEach((promptEl, index) => {
      // 1. Determine continuation status before serializing so asset turn indices and task order align chronologically
      const isContinuation = this.isContinuationPlaceholderQuery(promptEl, index, userPrompts) && turns.length > 0;
      const effectiveTurnIndex = isContinuation ? turns.length : turns.length + 1;

      // 2. Extract user prompt and attachments first so user assets precede model assets in ZIP and progress order
      const userTurn = !isContinuation
        ? this.extractUserTurn(promptEl, {
            assetCollector,
            turnIndex: effectiveTurnIndex,
            userFileMatcher
          })
        : null;

      // 3. Find associated model response for this DOM turn and serialize with optional asset collector
      const modelEl = this.findAssociatedModelResponse(promptEl, index, modelResponses);
      let modelMarkdown = '';
      if (modelEl) {
        if (GemiBoost.Markdown) {
          const markedRefs = assetCollector && GemiBoost.Assets?.markAssetRefs
            ? GemiBoost.Assets.markAssetRefs(modelEl, assetCollector)
            : [];
          try {
            modelMarkdown = GemiBoost.Markdown.elementToMarkdown(modelEl, {
              ...markdownOptions,
              assetCollector,
              turnIndex: effectiveTurnIndex
            });
          } finally {
            if (markedRefs.length > 0 && GemiBoost.Assets?.clearAssetRefs) {
              GemiBoost.Assets.clearAssetRefs(markedRefs, assetCollector);
            }
          }
        } else {
          modelMarkdown = modelEl.textContent || '';
        }
      }

      // 4. Merge synthetic continuation turns (e.g. Task/subagent follow-up responses) into the previous turn
      if (isContinuation) {
        const trimmedContinuation = (modelMarkdown || '').trim();
        if (trimmedContinuation) {
          const prevTurn = turns[turns.length - 1];
          prevTurn.model = prevTurn.model && prevTurn.model.trim()
            ? `${prevTurn.model.trim()}\n\n${trimmedContinuation}`
            : trimmedContinuation;
        }
        return;
      }

      turns.push({
        turnIndex: turns.length + 1,
        user: userTurn,
        model: modelMarkdown
      });
    });

    return {
      title,
      url: location.href,
      account,
      exportedAt: new Date(),
      turns
    };
  }
};

GemiBoost.Extractor.initImageFilenameBridge();
