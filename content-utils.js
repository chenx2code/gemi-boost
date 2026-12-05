// content-utils.js
// Utility functions for GemiBoost

window.GemiBoost = window.GemiBoost || {};

(function () {
  'use strict';

  const IMAGE_EXTENSION_RE = /\.(?:png|jpe?g|gif|webp|bmp|svg|ico|tiff?|heic|heif|avif|jfif|dng|raw|psd)$/i;
  const ATTACHMENT_ACTION_PREFIX_RE = /^(?:open|view|preview|download|remove|delete|show|打开|查看|预览|下载|移除|删除|開啟|打開|檢視|預覽|下載|刪除)\s+/i;
  const VIEWER_PROMPT_PREFIXES = [
    'show the uploaded image',
    'open the uploaded image'
  ];

  // Exact lowercase UI placeholder labels across EN, zh-CN, zh-TW/HK, JA, and KO
  const PLACEHOLDER_IMAGE_EXACT_LABELS = new Set([
    // English
    'uploaded image preview',
    'uploaded image',
    'image preview',
    'preview image',
    'preview',
    'image',
    '[image]',
    'open image in lightbox',
    'remove attachment',
    'delete attachment',
    'image attachment',
    'user uploaded image',
    'download image',
    // Simplified Chinese
    '图片',
    '上传的图片预览',
    '上传的图片',
    '图片预览',
    '预览图片',
    '预览',
    '移除图片',
    '删除图片',
    '移除附件',
    '删除附件',
    '图片附件',
    '用户上传的图片',
    '下载图片',
    // Traditional Chinese
    '圖片',
    '上傳的圖片預覽',
    '上傳的圖片',
    '圖片預覽',
    '預覽圖片',
    '預覽',
    '移除圖片',
    '刪除圖片',
    '移除附件',
    '刪除附件',
    '圖片附件',
    '使用者上傳的圖片',
    '用戶上傳的圖片',
    '下載圖片',
    // Japanese
    '画像',
    'アップロードした画像のプレビュー',
    'アップロードされた画像のプレビュー',
    'アップロードした画像',
    'アップロードされた画像',
    '画像のプレビュー',
    '画像プレビュー',
    'プレビュー画像',
    'プレビュー',
    '画像を削除',
    '画像を削除する',
    '添付ファイルを削除',
    '添付ファイルを削除する',
    '添付を削除',
    '画像添付',
    '添付画像',
    'ユーザーがアップロードした画像',
    'ユーザーによってアップロードされた画像',
    '画像をダウンロード',
    // Korean
    '이미지',
    '업로드한 이미지 미리보기',
    '업로드된 이미지 미리보기',
    '업로드한 이미지 미리 보기',
    '업로드된 이미지 미리 보기',
    '업로드한 이미지',
    '업로드된 이미지',
    '이미지 미리보기',
    '이미지 미리 보기',
    '미리보기 이미지',
    '미리 보기 이미지',
    '미리보기',
    '미리 보기',
    '이미지 삭제',
    '이미지 제거',
    '첨부파일 삭제',
    '첨부 파일 삭제',
    '첨부파일 제거',
    '첨부 파일 제거',
    '이미지 첨부',
    '첨부 이미지',
    '첨부된 이미지',
    '사용자가 업로드한 이미지',
    '이미지 다운로드'
  ]);

  const PLACEHOLDER_IMAGE_SUBSTRINGS = [
    'in a lightbox',
    'in the lightbox',
    '在灯箱中',
    '在燈箱中',
    '燈箱中顯示',
    'ライトボックス',
    '라이트박스'
  ];

  const PLACEHOLDER_IMAGE_PREFIXES = [
    // English
    'show the uploaded image',
    'open the uploaded image',
    'open image',
    'view image',
    'remove image',
    'delete image',
    'preview image',
    // Simplified Chinese
    '打开图片',
    '查看图片',
    '查看大图',
    '在灯箱中显示',
    '显示上传的图片',
    '打开上传的图片',
    '预览图片',
    // Traditional Chinese
    '開啟圖片',
    '打開圖片',
    '檢視圖片',
    '查看圖片',
    '檢視大圖',
    '查看大圖',
    '在燈箱中顯示',
    '顯示上傳的圖片',
    '開啟上傳的圖片',
    '預覽圖片',
    // Japanese
    '画像を開く',
    '画像を表示',
    '画像をプレビュー',
    '画像を拡大',
    '拡大表示',
    'アップロードした画像を表示',
    'アップロードされた画像を表示',
    'アップロードした画像を開く',
    'アップロードされた画像を開く',
    // Korean
    '이미지 열기',
    '이미지 보기',
    '크게 보기',
    '큰 이미지로 보기',
    '업로드한 이미지 보기',
    '업로드된 이미지 보기',
    '업로드한 이미지 표시',
    '업로드된 이미지 표시',
    '업로드한 이미지 열기',
    '업로드된 이미지 열기'
  ];

  // Trailing action-verb forms used in SOV languages (Japanese / Korean)
  const PLACEHOLDER_IMAGE_SUFFIXES = [
    '画像を表示',
    '画像を開く',
    '画像を削除',
    '画像を拡大',
    '이미지 보기',
    '이미지 열기',
    '이미지 삭제',
    '이미지 제거'
  ];

  GemiBoost.Utils = {
  // Debounce function to limit execution frequency (with optional .cancel() helper)
  debounce: function (func, wait) {
    let timeout = null;
    const debounced = function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        timeout = null;
        func.apply(this, args);
      }, wait);
    };
    debounced.cancel = function () {
      if (timeout !== null) {
        clearTimeout(timeout);
        timeout = null;
      }
    };
    return debounced;
  },

  // Promise-based sleep delay with optional AbortSignal cancellation
  sleep: function (ms, signal) {
    if (signal && signal.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      let timer = null;
      const onAbort = () => {
        if (timer !== null) clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve();
      };
      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', onAbort, { once: true });
      }
      timer = setTimeout(() => {
        if (signal && typeof signal.removeEventListener === 'function') {
          signal.removeEventListener('abort', onAbort);
        }
        resolve();
      }, ms);
    });
  },

  // Parse pathname and search string from a full URL, relative path, or current location
  _parseUrlParts: function (urlOrPath, search) {
    if (urlOrPath === undefined) {
      const loc = typeof location !== 'undefined' ? location : null;
      return {
        pathname: loc && typeof loc.pathname === 'string' ? loc.pathname : '',
        search: typeof search === 'string'
          ? search
          : (loc && typeof loc.search === 'string' ? loc.search : '')
      };
    }

    if (typeof urlOrPath !== 'string' || !urlOrPath) {
      return {
        pathname: '',
        search: typeof search === 'string' ? search : ''
      };
    }

    if (/^https?:\/\//i.test(urlOrPath)) {
      try {
        const parsed = new URL(urlOrPath);
        return {
          pathname: parsed.pathname || '',
          search: typeof search === 'string' ? search : (parsed.search || '')
        };
      } catch (e) {
        return {
          pathname: '',
          search: typeof search === 'string' ? search : ''
        };
      }
    }

    const noHash = urlOrPath.split('#')[0];
    const queryIdx = noHash.indexOf('?');
    if (queryIdx !== -1) {
      return {
        pathname: noHash.slice(0, queryIdx),
        search: typeof search === 'string' ? search : noHash.slice(queryIdx)
      };
    }

    return {
      pathname: noHash,
      search: typeof search === 'string' ? search : ''
    };
  },

  // Extract Google multi-account numeric index from /u/<index>/ path or ?authuser=<index> query param
  getAccountIndex: function (urlOrPath, search) {
    const parts = this._parseUrlParts(urlOrPath, search);
    const pathMatch = parts.pathname.match(/^\/u\/(\d+)(?:\/|$)/);
    if (pathMatch) {
      return pathMatch[1];
    }

    if (parts.search) {
      try {
        const params = new URLSearchParams(parts.search);
        const authuser = params.get('authuser');
        if (authuser && /^\d+$/.test(authuser.trim())) {
          return authuser.trim();
        }
      } catch (e) {}
    }

    return null;
  },

  // Derive deterministic storage scope for current Google account ('u0', 'u1', ... or 'default')
  getAccountScope: function (urlOrPath, search) {
    const accountIndex = this.getAccountIndex(urlOrPath, search);
    if (accountIndex !== null) {
      return `u${accountIndex}`;
    }

    const parts = this._parseUrlParts(urlOrPath, search);
    if (parts.search) {
      try {
        const params = new URLSearchParams(parts.search);
        const authuser = params.get('authuser');
        if (authuser && authuser.trim()) {
          const clean = authuser.trim().toLowerCase().replace(/[^a-z0-9._@-]/g, '_');
          if (clean) return `acct_${clean}`;
        }
      } catch (e) {}
    }

    return 'default';
  },

  // Extract chat ID from URL pathname (/app/<chatId> or /u/<index>/app/<chatId>)
  getChatId: function (pathname = undefined) {
    const parts = this._parseUrlParts(pathname);
    const match = parts.pathname.match(/^(?:\/u\/\d+)?\/app\/([a-zA-Z0-9_-]+)\/?$/);
    return match ? match[1] : null;
  },

  // Check if current page (or given URL/pathname) is an active chat conversation page
  isChatPage: function (pathname = undefined) {
    return Boolean(this.getChatId(pathname));
  },

  // Detect the scrollable container for the chat history
  getChatScrollContainer: function () {
    const userQuerySelector = GemiBoost.Config.SELECTORS.USER_QUERY;
    const uq = document.querySelector(userQuerySelector);

    if (uq) {
      let p = uq.parentElement;
      while (p && p !== document.body) {
        const s = window.getComputedStyle(p);
        if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && p.scrollHeight > p.clientHeight) {
          return p;
        }
        p = p.parentElement;
      }
    }

    for (const selector of GemiBoost.Config.SELECTORS.CHAT_SCROLLER) {
      const el = document.querySelector(selector);
      if (el) return el;
    }

    return document.documentElement;
  },

  // Return real user-query elements, delegating to Extractor placeholder filtering when loaded
  getUserQueryElements: function () {
    if (GemiBoost.Extractor && typeof GemiBoost.Extractor.getUserQueryElements === 'function') {
      return GemiBoost.Extractor.getUserQueryElements();
    }
    const sel = GemiBoost.Config?.SELECTORS?.USER_QUERY || 'user-query';
    return typeof document !== 'undefined' ? Array.from(document.querySelectorAll(sel)) : [];
  },

  // Retrieve text from the earliest rendered user query for signature comparisons
  getFirstQueryText: function () {
    const first = this.getUserQueryElements()[0] || null;
    if (!first) return '';
    const textNode = first.querySelector(GemiBoost.Config.SELECTORS.QUERY_TEXT) || first;
    return textNode.textContent.trim().slice(0, 40);
  },

  // Extract and clean raw prompt text from a query DOM node, stripping hidden screen reader labels
  getCleanPromptText: function (queryEl) {
    if (!queryEl) return '';
    const textNode = queryEl.querySelector(GemiBoost.Config.SELECTORS.QUERY_TEXT) || queryEl;
    let text = textNode.textContent ? textNode.textContent.trim() : '';
    const hiddenLabel = queryEl.querySelector(GemiBoost.Config.SELECTORS.HIDDEN_LABEL);
    if (hiddenLabel && hiddenLabel.textContent) {
      const hiddenText = hiddenLabel.textContent.trim();
      if (text.startsWith(hiddenText)) {
        text = text.substring(hiddenText.length).trim();
      }
    }
    return text;
  },

  // Retrieve full text + attachment count from earliest query to avoid 40-char truncation collisions
  getFirstQuerySignature: function (firstEl) {
    const first = firstEl !== undefined
      ? firstEl
      : (this.getUserQueryElements()[0] || null);
    if (!first) return '';
    const cleanText = this.getCleanPromptText(first);
    const selectors = GemiBoost.Config?.SELECTORS || {};
    const signatureSelectors = [
      'img',
      selectors.FILE_CONTAINER || '.file-preview-container, [class*="file-preview"], [data-test-id*="file-preview"], [data-test-id="uploaded-file"]',
      selectors.FILE_CARD,
      selectors.QUOTE_CONTAINER || '[class*="submitted-quote"]',
      '[data-test-id*="attachment"]'
    ].filter(Boolean).join(', ');
    const attCount = first.querySelectorAll
      ? first.querySelectorAll(signatureSelectors).length
      : 0;
    return `${cleanText}|${attCount}`;
  },

  // Return viewport-relative top/height for a scroll container (root scrollers report negative top on scroll)
  getScrollerViewportRect: function (scroller) {
    if (!scroller) return { top: 0, height: 0 };
    const isRootScroller =
      typeof document !== 'undefined' &&
      (scroller === document.documentElement || scroller === document.body);
    const rawRect = typeof scroller.getBoundingClientRect === 'function'
      ? scroller.getBoundingClientRect()
      : null;
    if (isRootScroller) {
      const viewportHeight =
        scroller.clientHeight ||
        (typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 0) ||
        (rawRect ? rawRect.height : 0) ||
        0;
      return { top: 0, height: viewportHeight };
    }
    return {
      top: rawRect ? rawRect.top : 0,
      height: (rawRect ? rawRect.height : 0) || scroller.clientHeight || 0
    };
  },

  // Capture current scroll anchor element so reading position can be restored after prepended hydration
  captureScrollAnchor: function (scroller) {
    if (!scroller) return null;
    const initialScrollTop = scroller.scrollTop || 0;
    let anchorEl = null;
    let offsetFromTop = 0;

    if (typeof scroller.getBoundingClientRect === 'function' && typeof document !== 'undefined') {
      const scrollerRect = this.getScrollerViewportRect(scroller);
      const queries = this.getUserQueryElements();
      for (const q of queries) {
        if (typeof q.getBoundingClientRect !== 'function') continue;
        const rect = q.getBoundingClientRect();
        if (rect.bottom >= scrollerRect.top - 20) {
          anchorEl = q;
          offsetFromTop = rect.top - scrollerRect.top;
          break;
        }
      }
    }

    return {
      scrollTop: initialScrollTop,
      anchorEl,
      offsetFromTop
    };
  },

  // Restore scroll position accurately relative to captured anchor element (fallback to raw scrollTop)
  restoreScrollAnchor: function (scroller, anchor) {
    if (!scroller || !anchor) return;
    if (
      anchor.anchorEl &&
      anchor.anchorEl.isConnected &&
      typeof anchor.anchorEl.getBoundingClientRect === 'function' &&
      typeof scroller.getBoundingClientRect === 'function'
    ) {
      const scrollerRect = this.getScrollerViewportRect(scroller);
      const rect = anchor.anchorEl.getBoundingClientRect();
      const delta = (rect.top - scrollerRect.top) - anchor.offsetFromTop;
      if (Math.abs(delta) > 1) {
        scroller.scrollTop = Math.max(0, scroller.scrollTop + delta);
      }
      return;
    }
    scroller.scrollTop = Math.max(0, anchor.scrollTop || 0);
  },

  // Strip leading slash command or skill identifier (e.g. "/multi-subagent-search ")
  stripSlashCommand: function (text) {
    if (!text) return '';
    return text.replace(/^\/[a-zA-Z0-9_\-\.]+\s*/, '').trim();
  },

  // Strip localized UI action verb prefixes from attachment aria-labels (e.g. "Open report.pdf")
  stripAttachmentActionPrefix: function (label) {
    if (!label || typeof label !== 'string') return '';
    return label.replace(ATTACHMENT_ACTION_PREFIX_RE, '').trim();
  },

  // Identify generic UI placeholder labels vs real image filenames across supported locales
  isPlaceholderImageLabel: function (val) {
    if (!val || typeof val !== 'string') return true;
    const clean = val.trim().toLowerCase();
    if (!clean) return true;

    if (
      IMAGE_EXTENSION_RE.test(clean) &&
      !VIEWER_PROMPT_PREFIXES.some((prefix) => clean.startsWith(prefix))
    ) {
      return false;
    }

    if (PLACEHOLDER_IMAGE_EXACT_LABELS.has(clean)) {
      return true;
    }

    if (PLACEHOLDER_IMAGE_SUBSTRINGS.some((substr) => clean.includes(substr))) {
      return true;
    }

    if (PLACEHOLDER_IMAGE_PREFIXES.some((prefix) => clean.startsWith(prefix))) {
      return true;
    }

    return PLACEHOLDER_IMAGE_SUFFIXES.some((suffix) => clean.endsWith(suffix));
  }
  };
})();

// Global alias for backwards compatibility
window.Utils = GemiBoost.Utils;
