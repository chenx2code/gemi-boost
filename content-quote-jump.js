// content-quote-jump.js
// Click a submitted quote card in a Gemini user-query to jump back to its exact origin in an earlier model-response

window.GemiBoost = window.GemiBoost || {};

(function () {
  'use strict';

  const HIGHLIGHT_NAME = 'gemiboost-quote-origin';
  const TOAST_ID = 'gemiboost-quote-jump-toast';
  const OVERLAY_CONTAINER_ID = 'gemiboost-quote-highlight-overlay';
  const ANCHOR_INDEX_KEY = 'gemiboost_quote_anchors_index';
  const ANCHOR_KEY_PREFIX = 'gemiboost_quote_anchors_';
  const MAX_BUFFER_SIZE = 15;
  const MAX_ANCHORS_PER_CHAT = 100;
  const MAX_ANCHOR_CHATS = 40;
  const CONTEXT_WINDOW_CHARS = 25;
  const HIGHLIGHT_DURATION_MS = 2600;
  const DRAG_THRESHOLD_PX = 5;
  const MAX_SPANS_PER_TURN_BLIND = 5;
  const MAX_SPANS_PER_TURN_ANCHORED = 40;
  const MAX_HYDRATE_STEPS = 60;
  const MAX_HYDRATE_DURATION_MS = 15000;
  const HYDRATE_MIN_QUIET_PROBES = 4;
  const HYDRATE_MAX_NUDGES = 2;
  const PREVIEW_COMMIT_WINDOW_MS = 6000;
  const COMMIT_ID_RETRY_MS = 250;
  const COMMIT_ID_MAX_ATTEMPTS = 8;

  const QUOTE_CARD_SELECTOR =
    'blockquote.submitted-quote-container, .submitted-quote-container, .submitted-quote-in-query';
  const QUOTE_PREVIEW_SELECTOR = '.quote-preview-container, [class*="quote-preview"]';
  const TURN_CONTAINER_SELECTOR = '.conversation-container';
  const PROMPT_BUBBLE_SELECTORS = [
    '.user-query-bubble-with-background',
    '[class*="query-bubble-with-background"]',
    '.query-content'
  ];
  const BLOCK_BOUNDARY_SELECTOR =
    'p, li, div, h1, h2, h3, h4, h5, h6, pre, blockquote, tr, td, th, dt, dd, section, article';
  const NON_FLOATING_BUTTON_EXCLUDE_SELECTOR = [
    'user-query',
    'model-response',
    'bard-sidenav',
    'top-bar-actions',
    'header',
    '[role="banner"]',
    'rich-textarea',
    '.input-area-container',
    '[class*="input-area"]',
    '[class*="prompt-container"]',
    '.text-input-field',
    'form',
    'button[aria-label*="Send" i]',
    'button[aria-label*="发送" i]',
    'button[aria-label*="傳送" i]',
    'button[aria-label*="送信" i]',
    'button[aria-label*="보내기" i]',
    '.send-button',
    '#gemiboost-toc-container'
  ].join(', ');

  function t(key, subs, fallback) {
    if (GemiBoost.I18n && typeof GemiBoost.I18n.t === 'function') {
      return GemiBoost.I18n.t(key, subs, fallback);
    }
    return fallback || key;
  }

  function normalizeText(str) {
    if (!str) return '';
    return String(str)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buildLooseWithMap(flatText) {
    const looseChars = [];
    const looseToFlatIdx = [];
    let lastWasSpace = true;

    for (let i = 0; i < flatText.length; i++) {
      const ch = flatText[i];
      if (/[\s\p{P}\p{S}]/u.test(ch)) {
        if (!lastWasSpace && looseChars.length > 0) {
          looseChars.push(' ');
          looseToFlatIdx.push(i);
          lastWasSpace = true;
        }
      } else {
        looseChars.push(ch.toLowerCase());
        looseToFlatIdx.push(i);
        lastWasSpace = false;
      }
    }

    while (looseChars.length > 0 && looseChars[looseChars.length - 1] === ' ') {
      looseChars.pop();
      looseToFlatIdx.pop();
    }

    return { looseText: looseChars.join(''), looseToFlatIdx };
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  // Strict match: allow prefix matching ONLY when quoteText explicitly ends with an ellipsis
  function isQuoteTextMatch(selectionExact, quoteText) {
    if (!selectionExact || !quoteText) return false;
    if (selectionExact === quoteText) return true;
    const hasEllipsis = /(?:\.{3}|…)+$/.test(quoteText);
    if (hasEllipsis) {
      const stripped = quoteText.replace(/(?:\.{3}|…)+$/, '').trim();
      if (stripped.length >= 6 && selectionExact.startsWith(stripped)) {
        return true;
      }
    }
    return false;
  }

  // Detect ultra-short quotes (e.g. single CJK char "的" or 1-2 ASCII chars "p"/"is") that should not blind-search full history
  function isUltraShortQuote(str) {
    if (!str) return true;
    const trimmed = String(str).trim();
    if (trimmed.length <= 1) return true;
    if (/^[a-zA-Z0-9]+$/.test(trimmed) && trimmed.length < 3) return true;
    return false;
  }

  // Stable cross-turn ranking: main body > thinking, lower tier > higher tier, higher context/tier score > lower; ties preserve nearest-first order
  function rankMatches(matches) {
    if (!Array.isArray(matches) || matches.length <= 1) return matches || [];
    return matches.slice().sort((a, b) => {
      const thinkDiff = (a.includeThinking ? 1 : 0) - (b.includeThinking ? 1 : 0);
      if (thinkDiff !== 0) return thinkDiff;
      const tierDiff = (a.tier || 99) - (b.tier || 99);
      if (tierDiff !== 0) return tierDiff;
      const ctxDiff = (b.contextScore || 0) - (a.contextScore || 0);
      if (ctxDiff !== 0) return ctxDiff;
      return (b.tierScore || 0) - (a.tierScore || 0);
    });
  }

  // Extract high-signal prose anchor clauses from a quote that may contain duplicated/distorted KaTeX or rich formatting
  function extractAnchorChunks(strippedQuote) {
    if (!strippedQuote || strippedQuote.length < 10) return [];

    // Split on CJK & Latin clause punctuation (preserving decimal numbers like 1.96)
    const rawClauses = strippedQuote
      .split(/[。！？；，、：,;:\n\r\(\)（）\[\]【】“”"‘’]+|(?<!\d)\.(?!\d)/)
      .map((s) => s.trim())
      .filter(Boolean);

    const chunks = [];
    const seenLoose = new Set();
    const pushIfHighSignal = (raw) => {
      const { looseText } = buildLooseWithMap(raw);
      if (looseText.length < 5 || seenLoose.has(looseText)) return;

      // Reject pure numeric / single-letter math-variable noise (e.g. "15 p 15p", "15 p 1 p 15p 1 p")
      const cjkCount = (looseText.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
      const latinWords = (looseText.match(/[a-z]{3,}/g) || []).length;
      if (cjkCount >= 4 || latinWords >= 2) {
        seenLoose.add(looseText);
        chunks.push({ raw, loose: looseText, len: looseText.length });
      }
    };

    const trimEdgeWords = (slice, trimStart, trimEnd) => {
      let s = slice.trim();
      if (trimStart && /^[a-zA-Z0-9]/.test(s) && s.includes(' ')) {
        s = s.replace(/^\S+\s+/, '');
      }
      if (trimEnd && /[a-zA-Z0-9]$/.test(s) && s.includes(' ')) {
        s = s.replace(/\s+\S+$/, '');
      }
      return s.trim();
    };

    // Pattern for short space-separated math/formula runs embedded inside a prose clause (e.g. "p p", "15 p 15p", "x t + 1")
    const embeddedFormulaRunRe = /(?:^|\s)[a-zA-Z0-9+\-−×÷=<>^_{}\\/]{1,4}(?:\s+[a-zA-Z0-9+\-−×÷=<>^_{}\\/]{1,4})+(?=\s|$)/g;

    for (const clause of rawClauses) {
      pushIfHighSignal(clause);

      // For 12+ char clauses with an embedded duplicated formula in the middle, extract clean prose pieces around the formula
      if (clause.length >= 12 && embeddedFormulaRunRe.test(clause)) {
        embeddedFormulaRunRe.lastIndex = 0;
        const pieces = clause.split(embeddedFormulaRunRe).map((p) => p.trim()).filter(Boolean);
        for (const piece of pieces) {
          pushIfHighSignal(piece);
        }
      }

      // For long clauses (28+ chars), also extract word-boundary head/tail windows
      if (clause.length >= 28) {
        const win = 24;
        pushIfHighSignal(trimEdgeWords(clause.slice(0, win), false, true));
        pushIfHighSignal(trimEdgeWords(clause.slice(-win), true, false));
      }
    }

    return chunks;
  }

  // Extend a matched prefix span greedily along flatText while characters agree with strippedQuote
  function extendPrefixEnd(flatText, startIdx, strippedQuote) {
    if (!flatText || !strippedQuote || startIdx < 0 || startIdx >= flatText.length) {
      return startIdx;
    }
    let fi = startIdx;
    let qi = 0;
    const fLen = flatText.length;
    const qLen = strippedQuote.length;
    while (fi < fLen && qi < qLen) {
      if (flatText[fi] === strippedQuote[qi]) {
        fi++;
        qi++;
      } else {
        break;
      }
    }
    // Avoid ending in the middle of an ASCII word if we stopped early due to mismatch
    let endIdx = fi;
    if (qi < qLen && endIdx > startIdx && endIdx < fLen &&
        /[a-zA-Z0-9]/.test(flatText[endIdx - 1]) && /[a-zA-Z0-9]/.test(flatText[endIdx])) {
      let trimmed = endIdx;
      while (trimmed > startIdx && /[a-zA-Z0-9]/.test(flatText[trimmed - 1])) {
        trimmed--;
      }
      if (trimmed > startIdx + 24) {
        endIdx = trimmed;
      }
    }
    while (endIdx > startIdx && /\s/.test(flatText[endIdx - 1])) {
      endIdx--;
    }
    return endIdx;
  }

  // Tier 4: Bridge multiple ordered prose anchors across formula/symbol/truncation gaps
  function findTier4BridgedSpans(flatText, strippedQuote, precomputedLoose) {
    const chunks = extractAnchorChunks(strippedQuote);
    if (chunks.length === 0) return [];

    const { looseText: looseFlat, looseToFlatIdx } = precomputedLoose || buildLooseWithMap(flatText);
    if (!looseFlat || looseToFlatIdx.length === 0) return [];

    const perChunkHits = [];
    for (let ci = 0; ci < chunks.length; ci++) {
      const c = chunks[ci];
      const hits = [];
      let pos = 0;
      while ((pos = looseFlat.indexOf(c.loose, pos)) !== -1 && hits.length < 12) {
        const endLoose = pos + c.loose.length - 1;
        if (pos < looseToFlatIdx.length && endLoose < looseToFlatIdx.length) {
          const fStart = looseToFlatIdx[pos];
          const fEnd = looseToFlatIdx[endLoose] + 1;
          if (fEnd > fStart) {
            hits.push({ chunkIdx: ci, flatStart: fStart, flatEnd: fEnd, looseLen: c.len });
          }
        }
        pos += Math.max(1, c.loose.length);
      }
      if (hits.length > 0) {
        perChunkHits.push(hits);
      }
    }

    if (perChunkHits.length === 0) return [];

    const maxSpan = Math.max(Math.round(strippedQuote.length * 2.8), 420);
    let bestChain = null;

    for (let g = 0; g < perChunkHits.length; g++) {
      for (const seed of perChunkHits[g]) {
        let curEnd = seed.flatEnd;
        let matchedCount = 1;
        let matchedChars = seed.looseLen;
        let lastHit = seed;

        for (let ng = g + 1; ng < perChunkHits.length; ng++) {
          const nextHit = perChunkHits[ng].find(
            (h) => h.flatStart >= curEnd && h.flatEnd - seed.flatStart <= maxSpan
          );
          if (nextHit) {
            curEnd = nextHit.flatEnd;
            matchedCount++;
            matchedChars += nextHit.looseLen;
            lastHit = nextHit;
          }
        }

        const qualifies =
          (matchedCount >= 2 && matchedChars >= 12) ||
          (matchedCount === 1 && matchedChars >= 16);
        if (!qualifies) continue;

        const spanLen = lastHit.flatEnd - seed.flatStart;
        const score = matchedChars * 10 + matchedCount * 40 - Math.round(spanLen * 0.05);
        if (!bestChain || score > bestChain.score) {
          bestChain = {
            start: seed.flatStart,
            end: lastHit.flatEnd,
            tier: 4,
            tierScore: score
          };
        }
      }
    }

    return bestChain
      ? [{ start: bestChain.start, end: bestChain.end, tier: 4, tierScore: bestChain.tierScore }]
      : [];
  }

  GemiBoost.QuoteJump = {
    _initialized: false,
    _routeEpoch: 0,
    _selectionBuffer: [],
    _pendingAnchor: null,
    _lastPreviewText: '',
    _hasActivePreview: false,
    _lastPreviewActiveAt: 0,
    _pendingAnchorExpiryTimer: null,
    _pendingCommits: [],
    _pendingCommitTimer: null,
    _boundQuotes: new WeakSet(),
    _anchorCacheChatKey: null,
    _anchorCache: {},
    _selectionDebounceTimer: null,
    _mutationDebounceTimer: null,
    _previewObserver: null,
    _pointerDownPos: null,
    _highlightTimer: null,
    _lastAlignedCard: null,
    _cancelActiveJump: null,

    // Exported pure helpers for unit verification
    _helpers: {
      normalizeText,
      buildLooseWithMap,
      isQuoteTextMatch,
      isUltraShortQuote,
      hashString,
      rankMatches,
      extractAnchorChunks,
      extendPrefixEnd,
      findTier4BridgedSpans
    },

    // Initialize event delegation, selection capture, and filtered DOM observer
    init: function () {
      if (this._initialized || typeof document === 'undefined') return;
      this._initialized = true;

      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onClick = this._handleClick.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onSelectionChange = this._handleSelectionChange.bind(this);
      this._onMouseUp = this._handleMouseUp.bind(this);

      this._onHoverAlign = this._handleHoverAlign.bind(this);
      document.addEventListener('pointerover', this._onHoverAlign, { capture: true, passive: true });
      document.addEventListener('focusin', this._onHoverAlign, { capture: true, passive: true });
      document.addEventListener('pointerdown', this._onPointerDown, { capture: true, passive: true });
      document.addEventListener('click', this._onClick, { capture: true });
      document.addEventListener('keydown', this._onKeyDown, { capture: true });
      document.addEventListener('selectionchange', this._onSelectionChange, { passive: true });
      document.addEventListener('mouseup', this._onMouseUp, { passive: true });

      this._startDomObserver();
      this._markExistingSubmittedQuotes();
    },

    // Clean up transient UI, highlights, pending commits, and bump routeEpoch on SPA route switch
    resetState: function () {
      this._routeEpoch++;
      this._abortActiveJump();
      this._clearHighlight();
      this._selectionBuffer = [];
      this._pendingAnchor = null;
      this._lastPreviewText = '';
      this._hasActivePreview = false;
      this._lastPreviewActiveAt = 0;
      this._pendingCommits = [];
      this._anchorCacheChatKey = null;
      this._anchorCache = {};
      this._lastAlignedCard = null;

      if (this._selectionDebounceTimer) {
        clearTimeout(this._selectionDebounceTimer);
        this._selectionDebounceTimer = null;
      }
      if (this._mutationDebounceTimer) {
        clearTimeout(this._mutationDebounceTimer);
        this._mutationDebounceTimer = null;
      }
      if (this._pendingCommitTimer) {
        clearTimeout(this._pendingCommitTimer);
        this._pendingCommitTimer = null;
      }
      if (this._pendingAnchorExpiryTimer) {
        clearTimeout(this._pendingAnchorExpiryTimer);
        this._pendingAnchorExpiryTimer = null;
      }
    },

    // -------------------------------------------------------------------------
    // Storage: Per-chat quote anchor persistence with global LRU cap
    // -------------------------------------------------------------------------

    _getAnchorStorageKey: function () {
      const chatId = GemiBoost.Utils?.getChatId?.();
      if (!chatId) return null;
      const scope = GemiBoost.Utils?.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
      return `${ANCHOR_KEY_PREFIX}${scope}_${chatId}`;
    },

    _loadAnchorsForCurrentChat: function (expectedEpoch) {
      const epoch = typeof expectedEpoch === 'number' ? expectedEpoch : this._routeEpoch;
      const key = this._getAnchorStorageKey();
      if (!key) return Promise.resolve({});
      if (this._anchorCacheChatKey === key) {
        return Promise.resolve(this._anchorCache);
      }
      if (!GemiBoost.Storage?.isContextValid?.()) {
        return Promise.resolve({});
      }
      return new Promise((resolve) => {
        try {
          chrome.storage.local.get([key], (res) => {
            if (epoch !== this._routeEpoch || chrome.runtime?.lastError) {
              resolve({});
              return;
            }
            const data = res && res[key] && typeof res[key] === 'object' ? res[key] : {};
            this._anchorCacheChatKey = key;
            this._anchorCache = data;
            resolve(data);
          });
        } catch (e) {
          resolve({});
        }
      });
    },

    _touchAnchorLruIndex: function (storageKey) {
      if (!storageKey || !GemiBoost.Storage?.isContextValid?.()) return;
      try {
        chrome.storage.local.get([ANCHOR_INDEX_KEY], (res) => {
          if (chrome.runtime?.lastError) return;
          const index = Array.isArray(res?.[ANCHOR_INDEX_KEY]) ? res[ANCHOR_INDEX_KEY].filter((k) => k !== storageKey) : [];
          index.push(storageKey);

          const toRemove = [];
          while (index.length > MAX_ANCHOR_CHATS) {
            const oldest = index.shift();
            if (oldest) toRemove.push(oldest);
          }

          chrome.storage.local.set({ [ANCHOR_INDEX_KEY]: index }, () => {
            void chrome.runtime?.lastError;
          });
          if (toRemove.length > 0) {
            chrome.storage.local.remove(toRemove, () => {
              void chrome.runtime?.lastError;
            });
          }
        });
      } catch (e) {}
    },

    _saveAnchor: async function (quoteKey, anchorRecord, expectedEpoch) {
      const epoch = typeof expectedEpoch === 'number' ? expectedEpoch : this._routeEpoch;
      const storageKey = this._getAnchorStorageKey();
      if (!storageKey || !quoteKey || !anchorRecord) return;

      const current = await this._loadAnchorsForCurrentChat(epoch);
      if (epoch !== this._routeEpoch) return;

      // Store compact record (omit full exact text to prevent storage bloat)
      const compactRecord = {
        sourceTurnId: anchorRecord.sourceTurnId,
        prefix: (anchorRecord.prefix || '').slice(-CONTEXT_WINDOW_CHARS),
        suffix: (anchorRecord.suffix || '').slice(0, CONTEXT_WINDOW_CHARS),
        ts: anchorRecord.ts || Date.now()
      };

      const updated = { ...current, [quoteKey]: compactRecord };
      const keys = Object.keys(updated);
      if (keys.length > MAX_ANCHORS_PER_CHAT) {
        keys
          .sort((a, b) => (updated[a]?.ts || 0) - (updated[b]?.ts || 0))
          .slice(0, keys.length - MAX_ANCHORS_PER_CHAT)
          .forEach((k) => delete updated[k]);
      }

      this._anchorCacheChatKey = storageKey;
      this._anchorCache = updated;

      if (!GemiBoost.Storage?.isContextValid?.()) return;
      try {
        chrome.storage.local.set({ [storageKey]: updated }, () => {
          if (!chrome.runtime?.lastError) {
            this._touchAnchorLruIndex(storageKey);
          }
        });
      } catch (e) {}
    },

    _buildQuoteCompositeKey: function (quoteEl, normQuote) {
      const turnId = this._getTurnContainerId(quoteEl);
      if (turnId) {
        return `${turnId}:${hashString(normQuote)}`;
      }
      const queryIdx = quoteEl.closest?.('user-query')?.dataset?.gbQueryIndex;
      if (queryIdx !== undefined && queryIdx !== '') {
        return `idx_${queryIdx}:${hashString(normQuote)}`;
      }
      return '';
    },

    // -------------------------------------------------------------------------
    // Track A: In-memory selection buffer -> preview lock -> guarded commit
    // -------------------------------------------------------------------------

    _getTurnContainerId: function (el) {
      const turn = el?.closest?.(TURN_CONTAINER_SELECTOR);
      return turn && turn.id ? turn.id : '';
    },

    _handleSelectionChange: function () {
      if (this._selectionDebounceTimer) {
        clearTimeout(this._selectionDebounceTimer);
      }
      this._selectionDebounceTimer = setTimeout(() => {
        this._selectionDebounceTimer = null;
        this._captureModelSelection();
      }, 90);
    },

    _handleMouseUp: function () {
      this._captureModelSelection();
    },

    // Capture selection strictly when both ends lie inside the same <model-response>
    _captureModelSelection: function () {
      const sel = window.getSelection ? window.getSelection() : null;
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

      const range = sel.getRangeAt(0);
      const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
      const endEl = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer;
      if (!startEl || !endEl) return;

      const modelSel = GemiBoost.Config?.SELECTORS?.MODEL_RESPONSE || 'model-response';
      const startModel = startEl.closest?.(modelSel);
      const endModel = endEl.closest?.(modelSel);
      if (!startModel || startModel !== endModel) return;

      const exact = normalizeText(sel.toString());
      if (exact.length < 1) return;

      const turnId = this._getTurnContainerId(startModel);
      const { prefix, suffix, cleanExact } = this._extractSelectionContext(startModel, range);

      const entry = { turnId, exact, cleanExact: cleanExact || '', prefix, suffix, ts: Date.now() };
      const prev = this._selectionBuffer[this._selectionBuffer.length - 1];
      if (prev && prev.turnId === entry.turnId && prev.exact === entry.exact && prev.prefix === entry.prefix) {
        prev.ts = entry.ts;
        return;
      }

      this._selectionBuffer.push(entry);
      if (this._selectionBuffer.length > MAX_BUFFER_SIZE) {
        this._selectionBuffer.shift();
      }
    },

    _extractSelectionContext: function (modelEl, range) {
      try {
        const contentRoot = this._getModelContentRoot(modelEl);
        const { flatText, segments } = this._buildNormalizedTextMap(contentRoot, { includeThinking: false });
        if (!flatText || segments.length === 0) {
          return { prefix: '', suffix: '' };
        }

        const startFlat = this._domPointToFlatOffset(segments, range.startContainer, range.startOffset, false);
        const endFlat = this._domPointToFlatOffset(segments, range.endContainer, range.endOffset, true);
        if (startFlat === -1 || endFlat === -1 || endFlat < startFlat) {
          return { prefix: '', suffix: '' };
        }

        const prefix = flatText.slice(Math.max(0, startFlat - CONTEXT_WINDOW_CHARS), startFlat).trim();
        const suffix = flatText.slice(endFlat, Math.min(flatText.length, endFlat + CONTEXT_WINDOW_CHARS)).trim();
        const cleanExact = flatText.slice(startFlat, endFlat).trim();
        return { prefix, suffix, cleanExact };
      } catch (e) {
        return { prefix: '', suffix: '' };
      }
    },

    _findNewestBufferMatch: function (quoteText) {
      for (let i = this._selectionBuffer.length - 1; i >= 0; i--) {
        const item = this._selectionBuffer[i];
        if (isQuoteTextMatch(item.exact, quoteText) || (item.cleanExact && isQuoteTextMatch(item.cleanExact, quoteText))) {
          return item;
        }
      }
      return null;
    },

    _getActivePreviewElement: function () {
      const candidates = Array.from(document.querySelectorAll(QUOTE_PREVIEW_SELECTOR));
      for (const el of candidates) {
        if (!el.closest('user-query') && !el.closest('model-response')) {
          return el;
        }
      }
      return null;
    },

    _stripHiddenMathFromClone: function (el) {
      if (!el || !el.querySelector?.('.katex-mathml, .cdk-visually-hidden, [class*="visually-hidden"]')) {
        return el;
      }
      try {
        const clone = el.cloneNode(true);
        clone.querySelectorAll('.katex-mathml, .cdk-visually-hidden, [class*="visually-hidden"]').forEach((n) => n.remove());
        return clone;
      } catch (e) {
        return el;
      }
    },

    _extractPreviewText: function (previewEl) {
      if (!previewEl) return '';
      const cleanedEl = this._stripHiddenMathFromClone(previewEl);
      if (GemiBoost.Extractor?.extractCleanQuoteText) {
        return normalizeText(GemiBoost.Extractor.extractCleanQuoteText(cleanedEl));
      }
      return normalizeText(cleanedEl.textContent);
    },

    // Lightweight mutation filter: skip high-frequency AI streaming mutations inside <model-response>
    _isRelevantMutation: function (mutations) {
      if (this._hasActivePreview || this._pendingCommits.length > 0) return true;
      for (const m of mutations) {
        const targetEl = m.target?.nodeType === 3 ? m.target.parentElement : m.target;
        if (!targetEl || typeof targetEl.closest !== 'function') continue;

        // Ignore token streaming inside model-response
        if (targetEl.closest('model-response')) continue;

        if (targetEl.closest('user-query') || targetEl.closest(QUOTE_PREVIEW_SELECTOR)) {
          return true;
        }
        if (m.type === 'childList') {
          for (const n of m.addedNodes) {
            if (n.nodeType !== 1) continue;
            if (
              n.matches?.(`user-query, ${QUOTE_CARD_SELECTOR}, ${QUOTE_PREVIEW_SELECTOR}, ${TURN_CONTAINER_SELECTOR}`) ||
              n.querySelector?.(`user-query, ${QUOTE_CARD_SELECTOR}, ${QUOTE_PREVIEW_SELECTOR}`)
            ) {
              return true;
            }
          }
          for (const n of m.removedNodes) {
            if (n.nodeType !== 1) continue;
            if (n.matches?.(QUOTE_PREVIEW_SELECTOR) || n.querySelector?.(QUOTE_PREVIEW_SELECTOR)) {
              return true;
            }
          }
        }
      }
      return false;
    },

    _startDomObserver: function () {
      if (typeof MutationObserver === 'undefined' || !document.body) return;
      this._previewObserver = new MutationObserver((mutations) => {
        if (!this._isRelevantMutation(mutations)) return;
        if (this._mutationDebounceTimer) return;
        this._mutationDebounceTimer = setTimeout(() => {
          this._mutationDebounceTimer = null;
          this._syncPreviewAndSubmittedQuotes();
        }, 120);
      });
      this._previewObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    },

    _markExistingSubmittedQuotes: function () {
      const existing = document.querySelectorAll(QUOTE_CARD_SELECTOR);
      existing.forEach((el) => {
        const card = this._resolveCanonicalQuoteCard(el);
        if (card) {
          this._boundQuotes.add(card);
          this._enhanceQuoteCard(card);
        }
      });
    },

    _enhanceQuoteCard: function (cardEl) {
      if (!cardEl || cardEl.dataset.gbQuoteJumpReady === '1') return;
      cardEl.dataset.gbQuoteJumpReady = '1';
      cardEl.setAttribute('aria-label', t('quoteJumpTooltip', null, 'Click to jump to original text'));
      if (!cardEl.getAttribute('role')) {
        cardEl.setAttribute('role', 'button');
      }
      if (!cardEl.hasAttribute('tabindex')) {
        cardEl.setAttribute('tabindex', '0');
      }
    },

    // Queue optimistic commit until the new turn's hex container ID stabilizes
    _enqueueAnchorCommit: function (card, chosen, quoteText) {
      const epoch = this._routeEpoch;
      const immediateTurnId = this._getTurnContainerId(card);
      if (immediateTurnId) {
        this._saveAnchor(`${immediateTurnId}:${hashString(quoteText)}`, {
          sourceTurnId: chosen.turnId,
          prefix: chosen.prefix,
          suffix: chosen.suffix,
          ts: Date.now()
        }, epoch);
        return;
      }

      this._pendingCommits.push({
        card,
        chosen,
        quoteText,
        epoch,
        attempts: 0
      });
      this._schedulePendingCommitFlush();
    },

    _schedulePendingCommitFlush: function () {
      if (this._pendingCommitTimer || this._pendingCommits.length === 0) return;
      this._pendingCommitTimer = setTimeout(() => {
        this._pendingCommitTimer = null;
        this._flushPendingCommits();
      }, COMMIT_ID_RETRY_MS);
    },

    _flushPendingCommits: function () {
      const remaining = [];
      for (const job of this._pendingCommits) {
        if (job.epoch !== this._routeEpoch || !job.card?.isConnected) continue;
        job.attempts++;
        const turnId = this._getTurnContainerId(job.card);
        if (turnId) {
          this._saveAnchor(`${turnId}:${hashString(job.quoteText)}`, {
            sourceTurnId: job.chosen.turnId,
            prefix: job.chosen.prefix,
            suffix: job.chosen.suffix,
            ts: Date.now()
          }, job.epoch);
          continue;
        }
        if (job.attempts >= COMMIT_ID_MAX_ATTEMPTS) {
          const fallbackKey = this._buildQuoteCompositeKey(job.card, job.quoteText);
          if (fallbackKey) {
            this._saveAnchor(fallbackKey, {
              sourceTurnId: job.chosen.turnId,
              prefix: job.chosen.prefix,
              suffix: job.chosen.suffix,
              ts: Date.now()
            }, job.epoch);
          }
          continue;
        }
        remaining.push(job);
      }
      this._pendingCommits = remaining;
      if (remaining.length > 0) {
        this._schedulePendingCommitFlush();
      }
    },

    // Reconcile quote preview state and ONLY commit Track A anchors for genuinely newly-submitted bottom quotes
    _syncPreviewAndSubmittedQuotes: function () {
      if (GemiBoost.App?.isDomStaleFromPreviousRoute?.()) return;

      const userQueries = GemiBoost.Utils?.getUserQueryElements
        ? GemiBoost.Utils.getUserQueryElements()
        : Array.from(document.querySelectorAll('user-query'));

      const now = Date.now();
      const withinPreviewWindow = now - this._lastPreviewActiveAt < PREVIEW_COMMIT_WINDOW_MS;
      if (!this._hasActivePreview && this._pendingAnchor && !withinPreviewWindow) {
        this._pendingAnchor = null;
        this._lastPreviewActiveAt = 0;
        if (this._pendingAnchorExpiryTimer) {
          clearTimeout(this._pendingAnchorExpiryTimer);
          this._pendingAnchorExpiryTimer = null;
        }
      }

      const canCommitNewQuote = this._hasActivePreview || withinPreviewWindow;

      let committedNewQuote = false;

      for (let qIdx = 0; qIdx < userQueries.length; qIdx++) {
        const qEl = userQueries[qIdx];
        const isLastQuery = qIdx === userQueries.length - 1;
        const quoteEls = this._getQuoteCardsInQuery(qEl);

        for (const card of quoteEls) {
          this._enhanceQuoteCard(card);
          if (this._boundQuotes.has(card)) continue;
          this._boundQuotes.add(card);

          // Guard: never bind historical / route-switched / upward-hydrated quotes
          if (!isLastQuery || !canCommitNewQuote) continue;

          const quoteText = this._extractQuoteText(card);
          if (!quoteText) continue;

          let chosen = null;
          if (this._pendingAnchor && (isQuoteTextMatch(this._pendingAnchor.exact, quoteText) || (this._pendingAnchor.cleanExact && isQuoteTextMatch(this._pendingAnchor.cleanExact, quoteText)))) {
            chosen = this._pendingAnchor;
          } else {
            chosen = this._findNewestBufferMatch(quoteText);
          }

          if (chosen && chosen.turnId) {
            this._enqueueAnchorCommit(card, chosen, quoteText);
            committedNewQuote = true;
          }
        }
      }

      if (committedNewQuote) {
        this._pendingAnchor = null;
        this._lastPreviewText = '';
        this._hasActivePreview = false;
        this._lastPreviewActiveAt = 0;
        if (this._pendingAnchorExpiryTimer) {
          clearTimeout(this._pendingAnchorExpiryTimer);
          this._pendingAnchorExpiryTimer = null;
        }
      }

      // Sync active quote preview above the composer
      const previewEl = this._getActivePreviewElement();
      if (previewEl) {
        const previewText = this._extractPreviewText(previewEl);
        this._lastPreviewActiveAt = Date.now();
        if (this._pendingAnchorExpiryTimer) {
          clearTimeout(this._pendingAnchorExpiryTimer);
          this._pendingAnchorExpiryTimer = null;
        }
        if (previewText && (!this._hasActivePreview || previewText !== this._lastPreviewText)) {
          const match = this._findNewestBufferMatch(previewText);
          this._pendingAnchor = match ? { ...match } : null;
          this._lastPreviewText = previewText;
        }
        this._hasActivePreview = true;
      } else if (this._hasActivePreview) {
        // Keep _pendingAnchor alive for PREVIEW_COMMIT_WINDOW_MS in case Gemini removes the preview before mounting the submitted query
        this._hasActivePreview = false;
        this._lastPreviewText = '';
        this._lastPreviewActiveAt = Date.now();
        if (this._pendingAnchorExpiryTimer) {
          clearTimeout(this._pendingAnchorExpiryTimer);
        }
        const expiryEpoch = this._routeEpoch;
        this._pendingAnchorExpiryTimer = setTimeout(() => {
          this._pendingAnchorExpiryTimer = null;
          if (expiryEpoch !== this._routeEpoch || this._hasActivePreview) return;
          if (Date.now() - this._lastPreviewActiveAt >= PREVIEW_COMMIT_WINDOW_MS) {
            this._pendingAnchor = null;
            this._lastPreviewActiveAt = 0;
          }
        }, PREVIEW_COMMIT_WINDOW_MS);
      }
    },

    // -------------------------------------------------------------------------
    // Click & Keyboard Delegation + Identical-Text Replacement Guard
    // -------------------------------------------------------------------------

    _handleHoverAlign: function (e) {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      const rawQuote = target.closest(QUOTE_CARD_SELECTOR);
      if (!rawQuote || !rawQuote.closest('user-query')) return;
      const card = this._resolveCanonicalQuoteCard(rawQuote);
      if (!card || card === this._lastAlignedCard) return;
      this._lastAlignedCard = card;
      this._alignQuotePillToBubble(card);
    },

    // Measure live right-edge overhang between quote blockquote and prompt bubble to align ::before pill to 0px error
    _alignQuotePillToBubble: function (cardEl) {
      if (!cardEl || !cardEl.style) return;
      try {
        const promptEl = cardEl.closest('user-query');
        let bubbleEl = null;
        if (promptEl && typeof promptEl.querySelectorAll === 'function') {
          for (const sel of PROMPT_BUBBLE_SELECTORS) {
            const candidates = promptEl.querySelectorAll(sel);
            for (const cand of candidates) {
              if (cand && !cand.matches?.('.query-bubble-anchor')) {
                bubbleEl = cand;
                break;
              }
            }
            if (bubbleEl) break;
          }
        }
        if (!bubbleEl) {
          if (cardEl.style.getPropertyValue('--gb-quote-pill-inset-right') !== '0px') {
            cardEl.style.setProperty('--gb-quote-pill-inset-right', '0px');
          }
          return;
        }
        const cardRect = cardEl.getBoundingClientRect();
        const bubbleRect = bubbleEl.getBoundingClientRect();
        if (cardRect.width <= 0 || bubbleRect.width <= 0) return;

        const rightOverhang = Math.round(cardRect.right - bubbleRect.right);
        const clampedRight = rightOverhang > 0 && rightOverhang <= 36 ? `${rightOverhang}px` : '0px';
        if (cardEl.style.getPropertyValue('--gb-quote-pill-inset-right') !== clampedRight) {
          cardEl.style.setProperty('--gb-quote-pill-inset-right', clampedRight);
        }

        // Tighten vertical inset proportionally when blockquote has generous native vertical padding
        const cs = getComputedStyle(cardEl);
        const padTop = parseFloat(cs.paddingTop) || 0;
        const insetY = padTop >= 12 ? `${Math.min(8, Math.round(padTop * 0.45))}px` : '2px';
        if (cardEl.style.getPropertyValue('--gb-quote-pill-inset-y') !== insetY) {
          cardEl.style.setProperty('--gb-quote-pill-inset-y', insetY);
        }
      } catch (e) {}
    },

    _handlePointerDown: function (e) {
      if (e.button !== 0) return;
      this._pointerDownPos = { x: e.clientX, y: e.clientY };
    },

    _handleKeyDown: function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      const rawQuote = target.closest(QUOTE_CARD_SELECTOR);
      if (!rawQuote || !rawQuote.closest('user-query')) return;

      // Guard 0: Do not hijack native links or nested buttons if Gemini ever adds them
      const innerInteractive = target.closest('a[href], button, [role="button"]');
      if (innerInteractive && innerInteractive !== rawQuote && rawQuote.contains(innerInteractive)) {
        return;
      }

      const card = this._resolveCanonicalQuoteCard(rawQuote);
      if (!card) return;
      const promptEl = card.closest('user-query');
      if (promptEl && GemiBoost.Extractor?.isTurnEditing?.(promptEl)) return;

      e.preventDefault();
      e.stopPropagation();
      this.jumpToOrigin(card);
    },

    _handleClick: function (e) {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;

      // A. Submitted quote card click inside <user-query>
      const rawQuote = target.closest(QUOTE_CARD_SELECTOR);
      if (rawQuote && rawQuote.closest('user-query')) {
        // Guard 0: Do not hijack native links or nested buttons if Gemini ever adds them
        const innerInteractive = target.closest('a[href], button, [role="button"]');
        if (innerInteractive && innerInteractive !== rawQuote && rawQuote.contains(innerInteractive)) {
          return;
        }

        const card = this._resolveCanonicalQuoteCard(rawQuote);
        if (!card) return;

        // Guard 1: Ignore drag-selection / text copy inside the quote card
        if (this._pointerDownPos) {
          const dx = Math.abs(e.clientX - this._pointerDownPos.x);
          const dy = Math.abs(e.clientY - this._pointerDownPos.y);
          if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) return;
        }
        const activeSel = window.getSelection ? window.getSelection().toString().trim() : '';
        if (activeSel.length > 0) return;

        // Guard 2: Ignore while the query is in inline-edit mode
        const promptEl = card.closest('user-query');
        if (promptEl && GemiBoost.Extractor?.isTurnEditing?.(promptEl)) return;

        e.preventDefault();
        e.stopPropagation();
        this.jumpToOrigin(card);
        return;
      }

      // B. Detect clicking a floating overlay Ask Gemini button (handles replacing quote with identical text)
      const clickedBtn = target.closest('button, [role="button"]');
      if (clickedBtn && !clickedBtn.closest(NON_FLOATING_BUTTON_EXCLUDE_SELECTOR)) {
        const latestSel = this._selectionBuffer[this._selectionBuffer.length - 1];
        if (latestSel && Date.now() - latestSel.ts < 12000) {
          const candidate = { ...latestSel };
          const clickEpoch = this._routeEpoch;
          setTimeout(() => {
            if (clickEpoch !== this._routeEpoch) return;
            const previewEl = this._getActivePreviewElement();
            if (!previewEl) return;
            const previewText = this._extractPreviewText(previewEl);
            if (previewText && (isQuoteTextMatch(candidate.exact, previewText) || (candidate.cleanExact && isQuoteTextMatch(candidate.cleanExact, previewText)))) {
              if (this._pendingAnchorExpiryTimer) {
                clearTimeout(this._pendingAnchorExpiryTimer);
                this._pendingAnchorExpiryTimer = null;
              }
              this._pendingAnchor = candidate;
              this._lastPreviewText = previewText;
              this._hasActivePreview = true;
              this._lastPreviewActiveAt = Date.now();
            }
          }, 150);
        }
      }
    },

    _resolveCanonicalQuoteCard: function (el) {
      if (!el) return null;
      const inner = el.matches?.('blockquote.submitted-quote-container, .submitted-quote-container')
        ? el
        : el.querySelector?.('blockquote.submitted-quote-container, .submitted-quote-container');
      return inner || el;
    },

    _getQuoteCardsInQuery: function (queryEl) {
      if (!queryEl) return [];
      const raw = Array.from(queryEl.querySelectorAll(QUOTE_CARD_SELECTOR));
      const seen = new Set();
      const cards = [];
      for (const el of raw) {
        const card = this._resolveCanonicalQuoteCard(el);
        if (card && !seen.has(card)) {
          seen.add(card);
          cards.push(card);
        }
      }
      return cards;
    },

    _extractQuoteText: function (cardEl) {
      if (!cardEl) return '';
      const explicitTextEl = cardEl.querySelector?.('p.submitted-quote-text, .submitted-quote-text');
      if (explicitTextEl && explicitTextEl.textContent) {
        const cleanedEl = this._stripHiddenMathFromClone(explicitTextEl);
        const clean = normalizeText(cleanedEl.textContent);
        if (clean) return clean;
      }
      if (GemiBoost.Extractor && typeof GemiBoost.Extractor.extractCleanQuoteText === 'function') {
        return normalizeText(GemiBoost.Extractor.extractCleanQuoteText(cardEl));
      }
      return normalizeText(cardEl.textContent);
    },

    // -------------------------------------------------------------------------
    // Track B: Cross-node TreeWalker text map (with block boundary spaces) & 3-tier matching
    // -------------------------------------------------------------------------

    _getModelContentRoot: function (modelEl) {
      if (!modelEl) return null;
      const msgSel = GemiBoost.Config?.SELECTORS?.MESSAGE_CONTENT || 'message-content, .model-response-text, .markdown';
      return modelEl.querySelector?.(msgSel) || modelEl;
    },

    _shouldSkipNode: function (node, includeThinking) {
      const el = node.nodeType === 3 ? node.parentElement : node;
      if (!el || typeof el.closest !== 'function') return true;
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      if (tag === 'script' || tag === 'style' || tag === 'svg' || tag === 'noscript') return true;
      if (el.closest('.katex-mathml, .code-block-decoration, .cdk-visually-hidden, [class*="visually-hidden"]')) {
        return true;
      }
      const ariaHiddenAncestor = el.closest('[aria-hidden="true"]');
      if (ariaHiddenAncestor && !ariaHiddenAncestor.matches?.('.katex-html') && !ariaHiddenAncestor.closest?.('.katex-html')) {
        return true;
      }
      if (!includeThinking) {
        const thinkingSel = GemiBoost.Config?.SELECTORS?.THINKING_CONTAINER;
        if (thinkingSel && el.closest(thinkingSel)) {
          return true;
        }
      }
      return false;
    },

    // Build normalized flatText + parallel offset segments using textContent (works under content-visibility: auto)
    // Inserts a logical separator space across distinct block-level elements (<p>, <li>, etc.) and <br> breaks
    _buildNormalizedTextMap: function (rootEl, options = {}) {
      const { includeThinking = false } = options;
      if (!rootEl || this._shouldSkipNode(rootEl, includeThinking)) {
        return { flatText: '', segments: [] };
      }

      const thinkingSel = !includeThinking ? GemiBoost.Config?.SELECTORS?.THINKING_CONTAINER : '';
      const skipSel = '.katex-mathml, .code-block-decoration, .cdk-visually-hidden, [class*="visually-hidden"]';
      const walker = document.createTreeWalker(
        rootEl,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        {
          acceptNode: (n) => {
            if (n.nodeType === 1) {
              const tag = n.tagName ? n.tagName.toLowerCase() : '';
              if (tag === 'script' || tag === 'style' || tag === 'svg' || tag === 'noscript') {
                return NodeFilter.FILTER_REJECT;
              }
              if (n.matches?.(skipSel) || (thinkingSel && n.matches?.(thinkingSel))) {
                return NodeFilter.FILTER_REJECT;
              }
              // Keep visible KaTeX (.katex-html carries aria-hidden="true" by design) while rejecting other hidden icons/labels
              if (
                n.getAttribute?.('aria-hidden') === 'true' &&
                !n.matches?.('.katex-html') &&
                !n.closest?.('.katex-html')
              ) {
                return NodeFilter.FILTER_REJECT;
              }
              return tag === 'br' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        }
      );
      const segments = [];
      const flatChars = [];
      let lastWasSpace = true;
      let prevBlockEl = null;

      let node;
      while ((node = walker.nextNode())) {
        if (node.nodeType === 1) {
          // Virtual separator for <br> line breaks (cleanly bridged by _flatSpanToRange)
          if (flatChars.length > 0 && !lastWasSpace) {
            flatChars.push(' ');
            lastWasSpace = true;
          }
          continue;
        }
        const raw = node.nodeValue || '';
        if (!raw) continue;

        const currBlockEl = node.parentElement?.closest?.(BLOCK_BOUNDARY_SELECTOR) || null;
        const hasVisibleChar = /\S/.test(raw);
        if (hasVisibleChar && prevBlockEl && currBlockEl && currBlockEl !== prevBlockEl && !lastWasSpace) {
          // Virtual block separator (not owned by any segment, cleanly bridged by _flatSpanToRange)
          flatChars.push(' ');
          lastWasSpace = true;
        }

        let segFlatStart = -1;
        let segRawStart = -1;
        const charMap = [];

        for (let i = 0; i < raw.length; i++) {
          let ch = raw[i];
          if (/\s/.test(ch)) {
            if (!lastWasSpace) {
              if (segFlatStart === -1) {
                segFlatStart = flatChars.length;
                segRawStart = i;
              }
              charMap.push(i);
              flatChars.push(' ');
              lastWasSpace = true;
            }
          } else {
            if (ch === '\u2018' || ch === '\u2019') ch = "'";
            else if (ch === '\u201C' || ch === '\u201D') ch = '"';
            if (segFlatStart === -1) {
              segFlatStart = flatChars.length;
              segRawStart = i;
            }
            charMap.push(i);
            flatChars.push(ch);
            lastWasSpace = false;
          }
        }

        if (segFlatStart !== -1 && charMap.length > 0) {
          segments.push({
            node,
            rawStart: segRawStart,
            flatStart: segFlatStart,
            flatEnd: flatChars.length,
            charMap
          });
          if (hasVisibleChar && currBlockEl) {
            prevBlockEl = currBlockEl;
          }
        }
      }

      while (flatChars.length > 0 && flatChars[flatChars.length - 1] === ' ') {
        flatChars.pop();
      }
      return { flatText: flatChars.join(''), segments };
    },

    _domPointToFlatOffset: function (segments, container, offset, isEnd) {
      for (const seg of segments) {
        if (seg.node === container) {
          for (let j = 0; j < seg.charMap.length; j++) {
            if (seg.charMap[j] >= offset) {
              return seg.flatStart + j;
            }
          }
          return seg.flatEnd;
        }
      }
      if (container && container.nodeType === 1) {
        let fallback = -1;
        for (const seg of segments) {
          if (container.contains(seg.node)) {
            if (!isEnd) return seg.flatStart;
            fallback = seg.flatEnd;
          }
        }
        return fallback;
      }
      return -1;
    },

    _flatSpanToRange: function (segments, flatStart, flatEnd) {
      if (!segments || segments.length === 0 || flatEnd <= flatStart) return null;

      let startNode = null;
      let startOffset = 0;
      let endNode = null;
      let endOffset = 0;

      for (const seg of segments) {
        if (!startNode && flatStart < seg.flatEnd) {
          const clampedStart = Math.max(seg.flatStart, flatStart);
          const localIdx = Math.max(0, Math.min(seg.charMap.length - 1, clampedStart - seg.flatStart));
          startNode = seg.node;
          startOffset = seg.charMap[localIdx];
        }
        if (seg.flatStart < flatEnd) {
          const clampedEnd = Math.min(seg.flatEnd, flatEnd);
          const lastCharIdx = Math.max(0, Math.min(seg.charMap.length - 1, clampedEnd - 1 - seg.flatStart));
          endNode = seg.node;
          endOffset = Math.min((seg.node.nodeValue || '').length, seg.charMap[lastCharIdx] + 1);
        }
        if (seg.flatEnd >= flatEnd && startNode && endNode) {
          break;
        }
      }

      if (!startNode || !endNode) return null;
      try {
        const range = document.createRange();
        range.setStart(startNode, startOffset);
        range.setEnd(endNode, endOffset);
        return range;
      } catch (e) {
        return null;
      }
    },

    _scoreAnchorContext: function (flatText, startIdx, endIdx, anchorHint) {
      if (!anchorHint) return 0;
      let score = 0;
      if (anchorHint.prefix) {
        const actualPre = flatText.slice(Math.max(0, startIdx - anchorHint.prefix.length - 4), startIdx).trim();
        if (actualPre.endsWith(anchorHint.prefix)) score += 100;
        else if (anchorHint.prefix.length >= 6 && actualPre.includes(anchorHint.prefix.slice(-8))) score += 40;
      }
      if (anchorHint.suffix) {
        const actualSuf = flatText.slice(endIdx, Math.min(flatText.length, endIdx + anchorHint.suffix.length + 4)).trim();
        if (actualSuf.startsWith(anchorHint.suffix)) score += 100;
        else if (anchorHint.suffix.length >= 6 && actualSuf.includes(anchorHint.suffix.slice(0, 8))) score += 40;
      }
      return score;
    },

    _findMatchesInModel: function (modelEl, normQuote, anchorHint) {
      if (!modelEl || !normQuote) return [];

      const runSearch = (rootEl, includeThinking) => {
        const { flatText, segments } = this._buildNormalizedTextMap(rootEl, { includeThinking });
        if (!flatText) return [];

        const spans = [];

        const maxSpans = anchorHint ? MAX_SPANS_PER_TURN_ANCHORED : MAX_SPANS_PER_TURN_BLIND;

        // Tier 1: Exact normalized match (capped to prevent high-frequency word explosion)
        let pos = 0;
        while ((pos = flatText.indexOf(normQuote, pos)) !== -1 && spans.length < maxSpans) {
          spans.push({ start: pos, end: pos + normQuote.length, tier: 1 });
          pos += Math.max(1, normQuote.length);
        }

        // Tier 2: Truncated quote (ellipsis or very long quote) -> full stripped or head + tail match
        let tier2PrefixFallback = null;
        if (spans.length === 0) {
          const stripped = normQuote.replace(/(?:\.{3}|…)+$/, '').trim();
          if (stripped.length >= 16 && stripped !== normQuote) {
            const p = flatText.indexOf(stripped);
            if (p !== -1) {
              spans.push({ start: p, end: p + stripped.length, tier: 2 });
            }
          }
          if (spans.length === 0 && stripped.length > 50) {
            const head = stripped.slice(0, 36);
            const tail = stripped.slice(-26);
            const hIdx = flatText.indexOf(head);
            if (hIdx !== -1) {
              const tIdx = flatText.indexOf(tail, hIdx + head.length);
              if (tIdx !== -1 && tIdx - hIdx < stripped.length * 2.5) {
                spans.push({ start: hIdx, end: tIdx + tail.length, tier: 2 });
              } else {
                // Defer head-only match instead of blocking Tier 3 / Tier 4, and greedily extend prefix
                const extEnd = extendPrefixEnd(flatText, hIdx, stripped);
                const end = Math.max(hIdx + head.length, extEnd);
                tier2PrefixFallback = {
                  start: hIdx,
                  end,
                  tier: 4,
                  tierScore: (end - hIdx) * 10
                };
              }
            }
          }
        }

        // Tier 3: Character-mapped loose match (works identically for CJK and Latin)
        let looseFlatCache = null;
        if (spans.length === 0 && normQuote.length >= 4) {
          const { looseText: looseQuote } = buildLooseWithMap(normQuote);
          if (looseQuote.length >= 4) {
            looseFlatCache = buildLooseWithMap(flatText);
            const { looseText: looseFlat, looseToFlatIdx } = looseFlatCache;
            let lPos = 0;
            while ((lPos = looseFlat.indexOf(looseQuote, lPos)) !== -1 && spans.length < maxSpans) {
              const lEnd = lPos + looseQuote.length - 1;
              if (lPos < looseToFlatIdx.length && lEnd < looseToFlatIdx.length) {
                const fStart = looseToFlatIdx[lPos];
                const fEnd = looseToFlatIdx[lEnd] + 1;
                if (fEnd > fStart) {
                  spans.push({ start: fStart, end: fEnd, tier: 3, tierScore: 0 });
                }
              }
              lPos += Math.max(1, looseQuote.length);
            }
          }
        }

        // Tier 4: Multi-anchor clause bridging (reuses looseFlatCache; handles duplicated KaTeX, dropped radicals/fractions)
        if (spans.length === 0) {
          const strippedForBridge = normQuote.replace(/(?:\.{3}|…)+$/, '').trim();
          let bridged = [];
          if (strippedForBridge.length >= 12) {
            bridged = findTier4BridgedSpans(flatText, strippedForBridge, looseFlatCache);
          }
          if (bridged.length > 0 && tier2PrefixFallback) {
            const best = bridged[0];
            // If both anchor the same passage, take the union so trailing KaTeX variables or bridged tails are both covered
            if (best.start <= tier2PrefixFallback.end && tier2PrefixFallback.start <= best.end) {
              const mergedStart = Math.min(best.start, tier2PrefixFallback.start);
              const mergedEnd = Math.max(best.end, tier2PrefixFallback.end);
              spans.push({
                start: mergedStart,
                end: mergedEnd,
                tier: 4,
                tierScore: Math.max(best.tierScore || 0, (mergedEnd - mergedStart) * 10)
              });
            } else if ((tier2PrefixFallback.end - tier2PrefixFallback.start) > (best.end - best.start)) {
              spans.push(tier2PrefixFallback);
            } else {
              spans.push(...bridged);
            }
          } else if (bridged.length > 0) {
            spans.push(...bridged);
          } else if (tier2PrefixFallback) {
            spans.push(tier2PrefixFallback);
          }
        }

        const results = [];
        for (const sp of spans) {
          const range = this._flatSpanToRange(segments, sp.start, sp.end);
          if (!range) continue;
          const contextScore = this._scoreAnchorContext(flatText, sp.start, sp.end, anchorHint);
          results.push({
            modelEl,
            range,
            tier: sp.tier,
            tierScore: sp.tierScore || 0,
            contextScore,
            includeThinking
          });
        }

        if (anchorHint && results.length > 1) {
          results.sort((a, b) => b.contextScore - a.contextScore);
        }
        return results;
      };

      const mainRoot = this._getModelContentRoot(modelEl);
      let found = runSearch(mainRoot, false);
      if (found.length === 0) {
        found = runSearch(modelEl, true);
      }
      return found;
    },

    // Partition mounted <model-response> elements relative to promptEl
    _partitionModelsAroundPrompt: function (promptEl) {
      const modelSel = GemiBoost.Config?.SELECTORS?.MODEL_RESPONSE || 'model-response';
      const allModels = Array.from(document.querySelectorAll(modelSel));
      const earlier = [];
      const excludedModels = new WeakSet();
      const excludedTurnIds = new Set();

      const promptTurnId = this._getTurnContainerId(promptEl);
      if (promptTurnId) excludedTurnIds.add(promptTurnId);

      for (const mEl of allModels) {
        const rel = mEl.compareDocumentPosition(promptEl);
        if (rel & Node.DOCUMENT_POSITION_FOLLOWING) {
          earlier.push(mEl);
        } else {
          excludedModels.add(mEl);
          const tid = this._getTurnContainerId(mEl);
          if (tid) excludedTurnIds.add(tid);
        }
      }

      return {
        earlierNewestFirst: earlier.reverse(),
        excludedModels,
        excludedTurnIds
      };
    },

    // -------------------------------------------------------------------------
    // Public Entry: Jump to Origin with Route Epoch Safety & Two-Stage Landing
    // -------------------------------------------------------------------------

    jumpToOrigin: async function (quoteEl) {
      if (!quoteEl) return;
      if (GemiBoost.Sync?.isCurrentlySyncing?.()) {
        this._showToastMessage(t('quoteJumpSyncBusy', null, 'History sync in progress, please try again shortly'));
        return;
      }

      const normQuote = this._extractQuoteText(quoteEl);
      if (!normQuote) return;

      const epoch = this._routeEpoch;
      this._abortActiveJump();
      this._clearHighlight();

      const scroller = GemiBoost.Utils?.getChatScrollContainer ? GemiBoost.Utils.getChatScrollContainer() : null;
      if (!scroller) return;

      const promptEl = quoteEl.closest?.('user-query');
      if (!promptEl) return;

      const originTurnId = this._getTurnContainerId(quoteEl);
      const originScrollTop = scroller.scrollTop;
      const originScrollHeight = scroller.scrollHeight;

      // 1. Load Track A saved anchors (guarded by route epoch)
      const anchors = await this._loadAnchorsForCurrentChat(epoch);
      if (epoch !== this._routeEpoch || !scroller.isConnected) return;

      const compositeKey = this._buildQuoteCompositeKey(quoteEl, normQuote);
      const savedAnchor = compositeKey ? anchors[compositeKey] || null : null;

      const originCtx = {
        originQuoteEl: quoteEl,
        originTurnId,
        originScrollTop,
        originScrollHeight
      };

      let matches = [];
      const scannedModels = new WeakSet();
      const { earlierNewestFirst, excludedModels, excludedTurnIds } = this._partitionModelsAroundPrompt(promptEl);
      const modelSel = GemiBoost.Config?.SELECTORS?.MODEL_RESPONSE || 'model-response';

      let unmountedAnchorTurnId = '';
      if (savedAnchor && savedAnchor.sourceTurnId) {
        const anchorTurnEl = document.getElementById(savedAnchor.sourceTurnId);
        const anchorModel = anchorTurnEl?.querySelector?.(modelSel) || null;
        if (anchorModel && !excludedModels.has(anchorModel)) {
          scannedModels.add(anchorModel);
          matches = this._findMatchesInModel(anchorModel, normQuote, savedAnchor);
          if (matches.length > 0) {
            this._landOnMatch(matches[0], scroller, epoch);
            return;
          }
        } else if (!anchorTurnEl && scroller.scrollTop > 50) {
          // Track A target turn is not mounted yet -> hydrate upward for it first before falling back to nearby turns
          unmountedAnchorTurnId = savedAnchor.sourceTurnId;
        }
      }

      // 2. Scan currently mounted earlier <model-response> elements
      // Blind ultra-short quotes (no Track A anchor) only inspect the immediately preceding reply
      const ultraShortBlind = !savedAnchor && isUltraShortQuote(normQuote);
      const mountedCandidates = ultraShortBlind ? earlierNewestFirst.slice(0, 1) : earlierNewestFirst;

      for (const mEl of mountedCandidates) {
        if (scannedModels.has(mEl)) continue;
        scannedModels.add(mEl);
        const mHits = this._findMatchesInModel(mEl, normQuote, savedAnchor);
        if (mHits.length > 0) {
          matches.push(...mHits);
          // Fast early-exit when no unmounted Track A turn is pending and we hit a main-body Tier 1 exact match
          if (!unmountedAnchorTurnId && !mHits[0].includeThinking && mHits[0].tier === 1) {
            break;
          }
        }
      }

      // 3. If Track A turn is unmounted, hydrate upward to locate it first (keeping mounted matches as fallback)
      if (unmountedAnchorTurnId) {
        this._hydrateAndFindOrigin({
          normQuote,
          savedAnchor,
          preferAnchorTurnId: unmountedAnchorTurnId,
          fallbackHits: matches,
          scannedModels,
          excludedModels,
          excludedTurnIds,
          scroller,
          originCtx,
          epoch
        });
        return;
      }

      // 4. Found in mounted DOM -> land on single best ranked match
      if (matches.length > 0) {
        const best = rankMatches(matches)[0];
        this._landOnMatch(best, scroller, epoch);
        return;
      }

      // 5. Not found in mounted DOM -> hydrate older history upward (skipped for blind ultra-short quotes)
      if (!ultraShortBlind && scroller.scrollTop > 50) {
        this._hydrateAndFindOrigin({
          normQuote,
          savedAnchor,
          preferAnchorTurnId: '',
          fallbackHits: [],
          scannedModels,
          excludedModels,
          excludedTurnIds,
          scroller,
          originCtx,
          epoch
        });
        return;
      }

      this._notifyNotFound();
    },

    _getTopQuerySignature: function () {
      const queries = GemiBoost.Utils?.getUserQueryElements
        ? GemiBoost.Utils.getUserQueryElements()
        : Array.from(document.querySelectorAll('user-query'));
      const first = queries[0] || null;
      if (!first) return '';
      if (GemiBoost.Utils && typeof GemiBoost.Utils.getFirstQuerySignature === 'function') {
        return GemiBoost.Utils.getFirstQuerySignature(first);
      }
      return (first.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    },

    // Upward lazy-load hydration with RPC + spinner + quiet-probe + scroll-nudge true-top verification
    _hydrateAndFindOrigin: function (ctx) {
      const {
        normQuote,
        savedAnchor,
        preferAnchorTurnId,
        fallbackHits,
        scannedModels,
        excludedModels,
        excludedTurnIds,
        scroller,
        originCtx,
        epoch
      } = ctx;

      let aborted = false;
      let stepTimer = null;
      let attempts = 0;
      let quietProbes = 0;
      let nudges = 0;
      let lastTopSig = this._getTopQuerySignature();
      let lastScrollHeight = scroller.scrollHeight;
      const startedAt = Date.now();
      const collectedFallback = Array.isArray(fallbackHits) ? fallbackHits.slice() : [];

      const onUserInterrupt = (e) => {
        if (e.target?.closest?.('#gemiboost-toc-container')) return;
        cancel();
      };

      const cancel = () => {
        aborted = true;
        if (stepTimer) {
          clearTimeout(stepTimer);
          stepTimer = null;
        }
        window.removeEventListener('wheel', onUserInterrupt, { capture: true });
        window.removeEventListener('touchstart', onUserInterrupt, { capture: true });
        window.removeEventListener('keydown', onUserInterrupt, { capture: true });
      };

      window.addEventListener('wheel', onUserInterrupt, { capture: true, passive: true });
      window.addEventListener('touchstart', onUserInterrupt, { capture: true, passive: true });
      window.addEventListener('keydown', onUserInterrupt, { capture: true, passive: true });
      this._cancelActiveJump = cancel;

      const finishNotFoundOrFallback = () => {
        cancel();
        if (collectedFallback.length > 0) {
          const bestFallback = rankMatches(collectedFallback)[0];
          this._landOnMatch(bestFallback, scroller, epoch);
          return;
        }
        this._restoreOriginPosition(originCtx, scroller);
        this._notifyNotFound();
      };

      const step = () => {
        if (aborted || epoch !== this._routeEpoch || !scroller.isConnected) {
          cancel();
          return;
        }
        attempts++;

        const modelSel = GemiBoost.Config?.SELECTORS?.MODEL_RESPONSE || 'model-response';

        // 1. Check Track A target turn ID if it has now hydrated
        if (savedAnchor?.sourceTurnId) {
          const anchorTurnEl = document.getElementById(savedAnchor.sourceTurnId);
          const anchorModel = anchorTurnEl?.querySelector?.(modelSel) || null;
          if (anchorModel && !scannedModels.has(anchorModel) && !excludedModels.has(anchorModel)) {
            scannedModels.add(anchorModel);
            const hits = this._findMatchesInModel(anchorModel, normQuote, savedAnchor);
            if (hits.length > 0) {
              cancel();
              this._landOnMatch(hits[0], scroller, epoch);
              return;
            }
          }
        }

        // 2. Incrementally scan newly hydrated earlier turns safely even if original promptEl was virtualized out
        const allModels = Array.from(document.querySelectorAll(modelSel)).reverse();
        const newHits = [];
        for (const mEl of allModels) {
          if (scannedModels.has(mEl) || excludedModels.has(mEl)) continue;
          const tid = this._getTurnContainerId(mEl);
          if (tid && excludedTurnIds.has(tid)) {
            excludedModels.add(mEl);
            continue;
          }
          scannedModels.add(mEl);
          const hits = this._findMatchesInModel(mEl, normQuote, savedAnchor);
          if (hits.length > 0) newHits.push(...hits);
        }

        if (newHits.length > 0) {
          if (preferAnchorTurnId) {
            // Keep searching upward for Track A's exact turn while remembering fallback matches
            collectedFallback.push(...newHits);
          } else {
            const best = rankMatches(newHits)[0];
            cancel();
            this._landOnMatch(best, scroller, epoch);
            return;
          }
        }

        // 3. Check budget / timeout
        if (attempts >= MAX_HYDRATE_STEPS || Date.now() - startedAt >= MAX_HYDRATE_DURATION_MS) {
          finishNotFoundOrFallback();
          return;
        }

        // 4. Verify true top of conversation (RPC + spinner + top signature/height stability + gentle nudge)
        const curTopSig = this._getTopQuerySignature();
        const curScrollHeight = scroller.scrollHeight;
        const domProgressed = curTopSig !== lastTopSig || curScrollHeight !== lastScrollHeight;
        if (domProgressed) {
          lastTopSig = curTopSig;
          lastScrollHeight = curScrollHeight;
          quietProbes = 0;
          nudges = 0;
        }

        const rpc = GemiBoost.Extractor?.getRpcActivity ? GemiBoost.Extractor.getRpcActivity() : null;
        const rpcBusy = Boolean(rpc && rpc.inFlightCount > 0);
        const spinnerBusy = Boolean(GemiBoost.Sync?.hasTopLoadingIndicator?.(scroller));

        if (scroller.scrollTop <= 5) {
          if (rpcBusy || spinnerBusy || domProgressed) {
            quietProbes = 0;
            stepTimer = setTimeout(step, 260);
            return;
          }
          quietProbes++;
          if (quietProbes >= HYDRATE_MIN_QUIET_PROBES) {
            finishNotFoundOrFallback();
            return;
          }
          if (nudges < HYDRATE_MAX_NUDGES) {
            nudges++;
            scroller.scrollTop = 2;
            scroller.scrollTop = 0;
          }
          stepTimer = setTimeout(step, 320);
          return;
        }

        quietProbes = 0;
        scroller.scrollTop = Math.max(0, scroller.scrollTop - Math.max(scroller.clientHeight * 1.2, 900));
        stepTimer = setTimeout(step, 260);
      };

      step();
    },

    // Two-stage landing with user-interrupt listeners and cancelable rAF
    _landOnMatch: function (match, scroller, expectedEpoch) {
      if (!match || !match.range || !scroller) return;
      const epoch = typeof expectedEpoch === 'number' ? expectedEpoch : this._routeEpoch;

      let canceled = false;
      let cancelAnim = null;
      let rafId = null;

      const onUserInterrupt = (e) => {
        if (e.target?.closest?.('#gemiboost-toc-container')) return;
        cleanup();
      };

      const cleanup = () => {
        canceled = true;
        if (cancelAnim) {
          cancelAnim();
          cancelAnim = null;
        }
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        window.removeEventListener('wheel', onUserInterrupt, { capture: true });
        window.removeEventListener('touchstart', onUserInterrupt, { capture: true });
        window.removeEventListener('keydown', onUserInterrupt, { capture: true });
      };

      window.addEventListener('wheel', onUserInterrupt, { capture: true, passive: true });
      window.addEventListener('touchstart', onUserInterrupt, { capture: true, passive: true });
      window.addEventListener('keydown', onUserInterrupt, { capture: true, passive: true });
      this._cancelActiveJump = cleanup;

      const getViewport = () => {
        if (GemiBoost.Utils?.getScrollerViewportRect) {
          return GemiBoost.Utils.getScrollerViewportRect(scroller);
        }
        const r = scroller.getBoundingClientRect();
        return { top: r.top, height: r.height || scroller.clientHeight || 0 };
      };

      const animate = (targetTop, duration, done) => {
        if (canceled || epoch !== this._routeEpoch) return;
        if (GemiBoost.UI && typeof GemiBoost.UI.animateScrollTo === 'function') {
          cancelAnim = GemiBoost.UI.animateScrollTo(scroller, targetTop, duration, () => {
            cancelAnim = null;
            if (!canceled && epoch === this._routeEpoch && done) done();
          });
        } else {
          scroller.scrollTop = targetTop;
          if (done) done();
        }
      };

      const vp = getViewport();
      const desiredTop = Math.max(72, Math.round(vp.height * 0.28));

      const commonNode = match.range.commonAncestorContainer;
      const blockEl =
        (commonNode.nodeType === 1 ? commonNode : commonNode.parentElement)?.closest?.(BLOCK_BOUNDARY_SELECTOR) ||
        match.modelEl;

      const initialRangeRect = match.range.getBoundingClientRect();
      const isLayoutSkipped = initialRangeRect.height === 0 && initialRangeRect.width === 0;
      const coarseRect = isLayoutSkipped ? blockEl.getBoundingClientRect() : initialRangeRect;

      const delta1 = (coarseRect.top - vp.top) - desiredTop;
      const targetScrollTop1 = scroller.scrollTop + delta1;
      const duration1 = Math.min(520, Math.max(240, Math.round(200 + Math.sqrt(Math.abs(delta1)) * 4.2)));

      const finish = () => {
        if (canceled || epoch !== this._routeEpoch) return;
        cleanup();
        this._cancelActiveJump = null;
        this._applyHighlight(match.range);
      };

      animate(targetScrollTop1, duration1, () => {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (canceled || epoch !== this._routeEpoch) return;
          const freshVp = getViewport();
          const freshRect = match.range.getBoundingClientRect();
          if (freshRect.height > 0 || freshRect.width > 0) {
            const delta2 = (freshRect.top - freshVp.top) - desiredTop;
            if (Math.abs(delta2) > 15) {
              animate(scroller.scrollTop + delta2, 140, finish);
              return;
            }
          }
          finish();
        });
      });
    },

    // -------------------------------------------------------------------------
    // Zero-DOM-Mutation Highlighting (CSS Custom Highlight API + Overlay Fallback)
    // -------------------------------------------------------------------------

    _applyHighlight: function (range) {
      this._clearHighlight();
      if (!range) return;

      let appliedNative = false;
      try {
        if (typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined') {
          CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(range));
          appliedNative = true;
        }
      } catch (e) {
        appliedNative = false;
      }

      if (!appliedNative) {
        this._applyOverlayHighlight(range);
      }

      this._highlightTimer = setTimeout(() => {
        this._clearHighlight();
      }, HIGHLIGHT_DURATION_MS);
    },

    _applyOverlayHighlight: function (range) {
      try {
        const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
        if (rects.length === 0) return;

        const container = document.createElement('div');
        container.id = OVERLAY_CONTAINER_ID;
        container.className = 'gemiboost-quote-highlight-overlay';
        rects.forEach((r) => {
          const box = document.createElement('div');
          box.className = 'gemiboost-quote-highlight-rect';
          box.style.left = `${r.left}px`;
          box.style.top = `${r.top}px`;
          box.style.width = `${r.width}px`;
          box.style.height = `${r.height}px`;
          container.appendChild(box);
        });
        document.body.appendChild(container);
      } catch (e) {}
    },

    _clearHighlight: function () {
      if (this._highlightTimer) {
        clearTimeout(this._highlightTimer);
        this._highlightTimer = null;
      }
      try {
        if (typeof CSS !== 'undefined' && CSS.highlights) {
          CSS.highlights.delete(HIGHLIGHT_NAME);
        }
      } catch (e) {}
      const overlay = document.getElementById(OVERLAY_CONTAINER_ID);
      if (overlay) overlay.remove();
    },

    _abortActiveJump: function () {
      if (typeof this._cancelActiveJump === 'function') {
        this._cancelActiveJump();
        this._cancelActiveJump = null;
      }
    },

    // -------------------------------------------------------------------------
    // Internal Not-Found Rollback & Toast Notification
    // -------------------------------------------------------------------------

    _restoreOriginPosition: function (originCtx, scroller) {
      if (!originCtx || !scroller) return;

      let targetEl =
        originCtx.originQuoteEl && originCtx.originQuoteEl.isConnected ? originCtx.originQuoteEl : null;
      if (!targetEl && originCtx.originTurnId) {
        const turnEl = document.getElementById(originCtx.originTurnId);
        targetEl = turnEl?.querySelector?.(QUOTE_CARD_SELECTOR) || turnEl;
      }

      if (targetEl) {
        const vp = GemiBoost.Utils?.getScrollerViewportRect
          ? GemiBoost.Utils.getScrollerViewportRect(scroller)
          : { top: scroller.getBoundingClientRect().top, height: scroller.clientHeight };
        const rect = targetEl.getBoundingClientRect();
        const targetTop = scroller.scrollTop + (rect.top - vp.top) - Math.max(80, Math.round(vp.height * 0.3));
        const dist = Math.abs(targetTop - scroller.scrollTop);
        const dur = Math.min(520, Math.max(240, Math.round(200 + Math.sqrt(dist) * 4.2)));
        if (GemiBoost.UI?.animateScrollTo) {
          this._cancelActiveJump = GemiBoost.UI.animateScrollTo(scroller, targetTop, dur);
        } else {
          scroller.scrollTop = targetTop;
        }
      } else if (typeof originCtx.originScrollTop === 'number') {
        const heightDelta =
          typeof originCtx.originScrollHeight === 'number'
            ? Math.max(0, scroller.scrollHeight - originCtx.originScrollHeight)
            : 0;
        const adjustedTop = originCtx.originScrollTop + heightDelta;
        if (GemiBoost.UI?.animateScrollTo) {
          this._cancelActiveJump = GemiBoost.UI.animateScrollTo(scroller, adjustedTop, 380);
        } else {
          scroller.scrollTop = adjustedTop;
        }
      }
    },

    _showToastMessage: function (msg) {
      if (GemiBoost.UI && typeof GemiBoost.UI.showActionToast === 'function') {
        GemiBoost.UI.showActionToast({
          id: TOAST_ID,
          tone: 'neutral',
          message: msg,
          durationMs: 3200
        });
      } else {
        console.info('[GemiBoost QuoteJump]', msg);
      }
    },

    _notifyNotFound: function () {
      this._showToastMessage(
        t('quoteJumpNotFound', null, 'Original quoted passage not found in this conversation')
      );
    }
  };
})();
