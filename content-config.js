// content-config.js
// Centralized configuration and DOM selector registry for GemiBoost

window.GemiBoost = window.GemiBoost || {};

GemiBoost.Config = {
  // Optional host permissions required to fetch Google-hosted generated images locally across CDN redirects
  IMAGE_HOST_ORIGINS: [
    'https://*.googleusercontent.com/*',
    'https://lh3.google.com/*'
  ],

  // DOM element IDs
  DOM_IDS: {
    CONTAINER: 'gemiboost-toc-container',
    INNER: 'gemiboost-toc-inner',
    LIST: 'gemiboost-toc-list',
    TOGGLE_BTN: 'gemiboost-toc-toggle',
    SYNC_BTN: 'gemiboost-toc-sync-btn',
    EXPORT_BTN: 'gemiboost-toc-export-btn',
    OBSIDIAN_BTN: 'gemiboost-toc-obsidian-btn'
  },

  // DOM selectors for Gemini Web UI
  SELECTORS: {
    MAIN_CONTAINER: 'bard-sidenav-container',
    CHAT_SCROLLER: [
      'infinite-scroller[data-test-id="chat-history-container"]',
      'infinite-scroller.chat-history'
    ],
    USER_QUERY: 'user-query',
    QUERY_TEXT: '.query-text, p.query-text-line, .query-content',
    HIDDEN_LABEL: '.cdk-visually-hidden, [class*="visually-hidden"]',
    FILE_CARD: '[data-test-id="uploaded-file"], .new-file-preview-container',
    EXPLICIT_QUOTE_CARD: '.submitted-quote-container, .submitted-quote-in-query, .quote-preview-container, .citation-preview',
    FILE_CONTAINER: '.file-preview-container, [class*="file-preview"], [data-test-id*="file-preview"], [data-test-id="uploaded-file"], [data-test-id="code-link-preview-container"], .code-link-preview-container',
    QUOTE_CONTAINER: [
      '.submitted-quote-container',
      '.submitted-quote-in-query',
      '[class*="submitted-quote"]',
      'blockquote.submitted-quote-container',
      'blockquote[aria-label*="quote" i]',
      'blockquote',
      'gem-icon.submitted-quote-icon',
      '.quote-preview-container',
      '[class*="quote-preview"]',
      '.citation-preview',
      '[class*="citation-preview"]',
      '[class*="quote"]',
      '[class*="citation"]',
      '[data-test-id*="quote"]',
      '[data-test-id*="citation"]',
      '[aria-label*="quote" i]',
      '[aria-label*="citation" i]',
      '[aria-label*="quoted" i]',
      '[aria-label*="引用" i]'
    ].join(', '),
    MODEL_RESPONSE: 'model-response',
    MESSAGE_CONTENT: 'message-content, .model-response-text, .markdown',
    THINKING_CONTAINER: [
      'spark-thinking-steps',
      '.spark-thinking-container',
      '.thinking-header',
      'thinking-process',
      'thinking-steps',
      '[class*="spark-thinking"]',
      '[class*="thinking-container"]',
      '[class*="thought-container"]',
      '[class*="thinking-process"]',
      '.thinking-content',
      '.thought-content',
      '[data-test-id*="thinking"]',
      '[data-test-id*="thought"]',
      'details.thinking-process',
      'details.thought-container',
      'details[class*="thinking"]',
      'details[class*="thought"]'
    ].join(', '),
    CODE_BLOCK: 'code-block, pre:has(code)',
    CODE_CONTAINER: '.code-container, pre',
    CODE_DECORATION: '.code-block-decoration',
    CODE_LANG: '.code-block-decoration span, [class*="language-"]',
    MATH_TEX_ANNOTATION: 'annotation[encoding="application/x-tex"]',
    MATH_DISPLAY: '.katex-display',
    MATH_INLINE: '.katex:not(.katex-display *)',
    CHAT_TITLE: 'h1.conversation-title, .conversation-title, [data-test-id="conversation-title"]',
    TOP_BAR_ACTIONS: [
      'top-bar-actions .buttons-container',
      'top-bar-actions .top-bar-actions',
      'top-bar-actions'
    ],
    TOP_BAR_CONTAINERS: [
      'top-bar-actions',
      'header',
      '[role="banner"]'
    ],
    CHAT_SCROLLER_EXCLUDE: 'infinite-scroller, user-query, model-response, [class*="mini-app"], .chat-history',
    IMMERSIVE_PANEL: 'immersive-panel, code-immersive-panel, extended-response-panel',
    TOGGLE_MOUNT_EXCLUDE: 'infinite-scroller, user-query, model-response, [class*="mini-app"], .chat-history, immersive-panel, code-immersive-panel, extended-response-panel, immersive-editor',
    STOP_BUTTON: [
      'button[aria-label*="Stop" i]',
      'button[aria-label*="停止" i]',
      'button[aria-label*="応答を停止" i]',
      'button[aria-label*="중지"]:not([aria-label*="일시"])',
      'button[data-testid*="stop" i]',
      'button[data-test-id*="stop" i]',
      'button.stop-button',
      'button.stop-generating-button',
      'mat-icon[data-mat-icon-name*="stop" i]',
      'mat-icon[fonticon*="stop" i]'
    ].join(', '),
    INLINE_EDIT_CONTROL: [
      'textarea',
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"])',
      '[contenteditable="true"]',
      '[contenteditable=""]',
      '[contenteditable="plaintext-only"]',
      '[role="textbox"]',
      'rich-textarea',
      '.ql-editor'
    ].join(', ')
  },

  // Timing constants (milliseconds)
  TIMING: {
    DEBOUNCE_DOM_OBSERVER_MS: 1000,
    SYNC_PULSE_INTERVAL_MS: 120,
    SYNC_PULSE_MAX_INTERVAL_MS: 350,
    SYNC_QUIET_INITIAL_TIMEOUT_MS: 1200,
    SYNC_QUIET_AFTER_BATCH_MS: 1800,
    SYNC_QUIET_PER_50_TURNS_MS: 450,
    SYNC_QUIET_MAX_TIMEOUT_MS: 3500,
    SYNC_MIN_QUIET_PROBES: 4,
    SYNC_MAX_NUDGES_PER_QUIET: 2,
    SYNC_BATCH_UI_THROTTLE_MS: 800,
    SYNC_MAX_DURATION_MS: 180000,
    SYNC_SPINNER_SELECTOR: '[role="progressbar"], mat-progress-spinner, mat-spinner, [aria-busy="true"]',
    NAVIGATE_SCROLL_RETRY_MS: 200,
    NAVIGATE_SCROLL_MAX_ATTEMPTS: 10,
    MOUNT_BUTTON_RETRY_MS: 200,
    MOUNT_BUTTON_MAX_ATTEMPTS: 15,
    SYNC_ICON_FEEDBACK_MS: 900,
    EXPORT_FEEDBACK_MS: 1200
  },

  // Cache schema version for invalidating stale formats
  CACHE_VERSION: 7,

  // Chat cache storage limits and LRU index configuration
  CACHE: {
    INDEX_KEY: 'gemiboost_chat_index',
    KEY_PREFIX: 'gemiboost_chat_',
    MAX_CHATS: 80,
    MAX_TOTAL_BYTES: 6 * 1024 * 1024,
    MAX_SINGLE_CHAT_BYTES: 2 * 1024 * 1024,
    TOUCH_INTERVAL_MS: 5 * 60 * 1000,
    LOCAL_FALLBACK_MAX_CHATS: 25,
    LOCAL_FALLBACK_MAX_BYTES: 1024 * 1024
  },

  // User configurable preferences and storage keys
  SETTINGS: {
    STORAGE_KEY: 'gemiboost_export_settings',
    LEGACY_KEYS: [
      'includeLink',
      'includeAccount',
      'includePromptNumber',
      'enableNotifications',
      'obsidianFolder',
      'obsidianVault',
      'obsidianSilent',
      'obsidianPromptFolder',
      'obsidianFolderHistory'
    ],
    DEFAULTS: {
      includeLink: false,
      includeAccount: false,
      includePromptNumber: true,
      bundleAssets: true,
      enableNotifications: true,
      obsidianFolder: 'Gemini',
      obsidianVault: '',
      obsidianSilent: true,
      obsidianPromptFolder: true,
      obsidianFolderHistory: ['Gemini'],
      obsidianBundleAssets: false,
      obsidianZipFallback: false,
      obsidianVaultDirName: '',
      obsidianDuplicatePolicy: 'overwrite'
    }
  }
};
