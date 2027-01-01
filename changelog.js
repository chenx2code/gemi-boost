// changelog.js
// Built-in release changelog with strict zero-innerHTML DOM construction,
// shared 5-language & theme preferences with obsidian-guide.js, ScrollSpy TOC,
// and muted-loop video demo with click-to-pause/play.

(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SUPPORTED_LANGS = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko'];
  const LANG_STORAGE_KEY = 'gb_guide_lang';
  const THEME_STORAGE_KEY = 'gb_guide_theme';
  const CONTACT_EMAIL = 'cx2dev@outlook.com';

  const LANG_META = {
    en: { label: 'English', htmlLang: 'en' },
    zh_CN: { label: '简体中文', htmlLang: 'zh-CN' },
    zh_TW: { label: '繁體中文', htmlLang: 'zh-TW' },
    ja: { label: '日本語', htmlLang: 'ja' },
    ko: { label: '한국어', htmlLang: 'ko' }
  };

  const CONTENT = {
    en: {
      pageTitle: 'Changelog — GemiBoost',
      crumb: 'Changelog',
      tocHeading: 'Releases',
      latestBadge: 'Latest',
      heroTitle: 'Changelog',
      heroSubtitle: 'See new features, refinements, and fixes in each release of GemiBoost.',
      mediaLabel: 'Click-to-Origin Quote Jump demo',
      pauseLabel: 'Pause demo',
      playLabel: 'Play demo',
      footerFeedback: 'Questions or feedback? Contact',
      copiedToast: 'Email address copied',
      releases: [
        {
          id: 'v1-1-31',
          version: 'v1.1.31',
          latest: true,
          media: 'assets/changelog-quote-jump.mp4',
          items: [
            { title: 'Click-to-Origin Quote Jump: ', desc: 'Click any quoted passage in your prompts to jump right back to its original spot and highlight it—including LaTeX formulas, multi-paragraph quotes, and unloaded earlier turns in long chats.' },
            { title: 'Release Highlights & Changelog: ', desc: 'Subtle NEW toolbar badge on feature updates, plus a clickable version pill in the popup to review highlights or open this changelog anytime.' }
          ]
        },
        {
          id: 'v1-1-30',
          version: 'v1.1.30',
          items: [
            { title: 'UI polish: ', desc: 'Unified popup, toast, and Obsidian button styling while removing redundant prompts.' }
          ]
        },
        {
          id: 'v1-1-29',
          version: 'v1.1.29',
          items: [
            { title: 'Attachments (ZIP): ', desc: 'Bundle images, videos, audio, files, and Canvas content into a single ZIP export with live progress and cancel controls.' },
            { title: 'Obsidian upgrades & built-in guide: ', desc: 'Added Obsidian attachment exports, duplicate note policies (Update / Copy), and a built-in multilingual Obsidian export guide.' },
            { title: 'Quick feedback & polish: ', desc: 'Added a one-click contact email popover in the popup footer and automatically hid the outline button in fullscreen Canvas.' }
          ]
        },
        {
          id: 'v1-1-26',
          version: 'v1.1.26',
          items: [
            { title: 'Initial store release: ', desc: 'Launched GemiBoost with sidebar outline navigation, one-click Markdown & Obsidian export, desktop notifications, and multilingual light/dark theme support.' }
          ]
        }
      ]
    },
    zh_CN: {
      pageTitle: '更新日志 — GemiBoost',
      crumb: '更新日志',
      tocHeading: '版本历史',
      latestBadge: '最新',
      heroTitle: '更新日志',
      heroSubtitle: '了解 GemiBoost 每个版本带来的新功能、体验优化与问题修复。',
      mediaLabel: '引用直达原文演示',
      pauseLabel: '暂停演示',
      playLabel: '播放演示',
      footerFeedback: '遇到问题或有建议？联系作者',
      copiedToast: '已复制邮箱地址',
      releases: [
        {
          id: 'v1-1-31',
          version: 'v1.1.31',
          latest: true,
          media: 'assets/changelog-quote-jump.mp4',
          items: [
            { title: '引用直达原文：', desc: '点击提问中的引用内容，即可直接跳回上文对应位置并高亮显示；同时兼容 LaTeX 数学公式、跨段落引用，以及长对话未加载历史消息的自动向上定位。' },
            { title: '版本更新提醒与日志：', desc: '重点功能更新后在扩展工具栏轻量提示 NEW，随时点击设置弹窗右上角版本号即可查看更新亮点或打开本页浏览历史版本。' }
          ]
        },
        {
          id: 'v1-1-30',
          version: 'v1.1.30',
          items: [
            { title: '界面视觉优化：', desc: '统一设置弹窗、轻提示与 Obsidian 按钮样式，并精简多余提示。' }
          ]
        },
        {
          id: 'v1-1-29',
          version: 'v1.1.29',
          items: [
            { title: '打包附件 (ZIP)：', desc: '支持将对话中的图片、音视频、文件与 Canvas 一并打包导出为 ZIP，并支持导出进度展示与随时取消。' },
            { title: 'Obsidian 导出升级与内置指南：', desc: '支持携带附件导出至本地 Obsidian 仓库、同名笔记冲突策略（更新 / 副本），并新增多语言内置 Obsidian 导出指南。' },
            { title: '快捷反馈与细节优化：', desc: '设置弹窗页脚新增联系邮箱一键复制入口；Canvas 全屏模式下自动隐藏目录按钮。' }
          ]
        },
        {
          id: 'v1-1-26',
          version: 'v1.1.26',
          items: [
            { title: '首个商店发布版本：', desc: '正式推出 GemiBoost，提供 Gemini 侧边栏目录导航、Markdown 与 Obsidian 一键导出、后台回复提醒，以及多语言与浅 / 深色主题支持。' }
          ]
        }
      ]
    },
    zh_TW: {
      pageTitle: '更新紀錄 — GemiBoost',
      crumb: '更新紀錄',
      tocHeading: '版本歷史',
      latestBadge: '最新',
      heroTitle: '更新紀錄',
      heroSubtitle: '瀏覽 GemiBoost 每個版本的新功能、體驗最佳化與問題修正。',
      mediaLabel: '引用直達原文示範',
      pauseLabel: '暫停示範',
      playLabel: '播放示範',
      footerFeedback: '遇到問題或有建議？聯絡作者',
      copiedToast: '已複製電子郵件地址',
      releases: [
        {
          id: 'v1-1-31',
          version: 'v1.1.31',
          latest: true,
          media: 'assets/changelog-quote-jump.mp4',
          items: [
            { title: '引用直達原文：', desc: '點選提問中的引用內容，即可直接跳回上文對應位置並以柔和藍色醒目提示；同時相容 LaTeX 數學公式、跨段落引用，以及長對話較早未載入輪次的自動向上定位。' },
            { title: '版本更新通知與紀錄：', desc: '重點功能更新後於擴充功能工具列輕量顯示 NEW，隨時點選設定視窗右上角版本號即可檢視更新亮點或開啟本頁瀏覽歷史版本。' }
          ]
        },
        {
          id: 'v1-1-30',
          version: 'v1.1.30',
          items: [
            { title: '介面視覺最佳化：', desc: '統一設定視窗、輕提示與 Obsidian 按鈕樣式，並精簡多餘提示。' }
          ]
        },
        {
          id: 'v1-1-29',
          version: 'v1.1.29',
          items: [
            { title: '打包附件 (ZIP)：', desc: '支援將對話中的圖片、影音、檔案與 Canvas 一併打包匯出為 ZIP，並提供匯出進度顯示與隨時取消。' },
            { title: 'Obsidian 匯出升級與內建指南：', desc: '支援攜帶附件匯出至本機 Obsidian 保管庫、重複筆記處理策略（更新 / 副本），並新增多語言內建 Obsidian 匯出指南。' },
            { title: '快速回饋與細節最佳化：', desc: '設定視窗頁尾新增聯絡信箱一鍵複製入口；Canvas 全螢幕模式下自動隱藏目錄按鈕。' }
          ]
        },
        {
          id: 'v1-1-26',
          version: 'v1.1.26',
          items: [
            { title: '首個商店發佈版本：', desc: '正式推出 GemiBoost，提供 Gemini 側邊欄目錄導覽、Markdown 與 Obsidian 一鍵匯出、背景回覆通知，以及多語言與淺／深色主題支援。' }
          ]
        }
      ]
    },
    ja: {
      pageTitle: '更新履歴 — GemiBoost',
      crumb: '更新履歴',
      tocHeading: 'リリース',
      latestBadge: '最新',
      heroTitle: '更新履歴',
      heroSubtitle: 'GemiBoost の各バージョンにおける新機能、改善点、修正内容を確認できます。',
      mediaLabel: '引用元への移動デモ',
      pauseLabel: 'デモを一時停止',
      playLabel: 'デモを再生',
      footerFeedback: 'ご意見・お問い合わせ：',
      copiedToast: 'メールアドレスをコピーしました',
      releases: [
        {
          id: 'v1-1-31',
          version: 'v1.1.31',
          latest: true,
          media: 'assets/changelog-quote-jump.mp4',
          items: [
            { title: '引用元へのワンクリック移動：', desc: 'プロンプト内の引用をクリックすると、過去の回答にある該当箇所へ滑らかに移動してハイライト表示します。LaTeX 数式や段落をまたぐ引用、未読み込みの過去履歴の自動読み込みにも対応しています。' },
            { title: '更新ハイライトと履歴ページ：', desc: '主要アップデート時にツールバーへ控えめな NEW バッジを表示し、設定ポップアップ右上のバージョン表示からいつでも詳細や本ページを確認できます。' }
          ]
        },
        {
          id: 'v1-1-30',
          version: 'v1.1.30',
          items: [
            { title: 'UI スタイルの統一：', desc: '設定ポップアップや通知、Obsidian ボタンの見た目を統一し、冗長な表示を整理しました。' }
          ]
        },
        {
          id: 'v1-1-29',
          version: 'v1.1.29',
          items: [
            { title: '添付ファイル (ZIP) 保存：', desc: '会話内の画像・音声／動画・ファイルおよび Canvas をまとめて ZIP 保存でき、進捗表示や途中キャンセルにも対応しました。' },
            { title: 'Obsidian 連携強化と内蔵ガイド：', desc: 'ローカルの Obsidian 保管庫への添付ファイル付きエクスポートや重複時のポリシー（上書き／コピー）、多言語対応の Obsidian エクスポートガイドを追加しました。' },
            { title: 'お問い合わせ導線と細部の改善：', desc: '設定ポップアップ下部に連絡先メールのワンクリックコピーを追加し、全画面 Canvas 編集中は目次ボタンを自動で非表示にしました。' }
          ]
        },
        {
          id: 'v1-1-26',
          version: 'v1.1.26',
          items: [
            { title: 'ストア初回リリース：', desc: 'Gemini 向けのサイドバー目次ナビゲーション、Markdown／Obsidian ワンクリックエクスポート、回答完了通知、多言語およびライト／ダークテーマ対応を備えて公開しました。' }
          ]
        }
      ]
    },
    ko: {
      pageTitle: '업데이트 기록 — GemiBoost',
      crumb: '업데이트 기록',
      tocHeading: '버전 목록',
      latestBadge: '최신',
      heroTitle: '업데이트 기록',
      heroSubtitle: 'GemiBoost의 새로운 기능, 개선 사항 및 버그 수정 내역을 확인하세요.',
      mediaLabel: '인용 원문 바로가기 데모',
      pauseLabel: '데모 일시정지',
      playLabel: '데모 재생',
      footerFeedback: '피드백 및 문의:',
      copiedToast: '이메일 주소가 복사되었습니다',
      releases: [
        {
          id: 'v1-1-31',
          version: 'v1.1.31',
          latest: true,
          media: 'assets/changelog-quote-jump.mp4',
          items: [
            { title: '인용 원문 바로가기: ', desc: '프롬프트의 인용 내용을 클릭하면 이전 답변의 원래 위치로 부드럽게 이동해 강조 표시합니다. LaTeX 수식, 문단을 넘나드는 인용 및 아직 로드되지 않은 이전 대화의 자동 불러오기까지 지원합니다.' },
            { title: '업데이트 알림 및 기록 페이지: ', desc: '주요 기능 업데이트 시 툴바에 NEW 배지를 표시하며, 설정 팝업 우측 상단 버전 칩을 눌러 언제든 주요 변경 사항과 이 기록 페이지를 열 수 있습니다.' }
          ]
        },
        {
          id: 'v1-1-30',
          version: 'v1.1.30',
          items: [
            { title: 'UI 스타일 통일: ', desc: '설정 팝업, 토스트 및 Obsidian 버튼 디자인을 통일하고 불필요한 안내를 정리했습니다.' }
          ]
        },
        {
          id: 'v1-1-29',
          version: 'v1.1.29',
          items: [
            { title: '첨부파일 (ZIP) 내보내기: ', desc: '대화의 이미지, 오디오/동영상, 파일 및 Canvas를 하나의 ZIP으로 묶어 내보낼 수 있으며 진행 표시와 취소 기능을 지원합니다.' },
            { title: 'Obsidian 업그레이드 및 내장 가이드: ', desc: '로컬 Obsidian 보관함 첨부파일 내보내기, 중복 처리 정책(업데이트 / 복사본), 다국어 내장 Obsidian 내보내기 가이드를 추가했습니다.' },
            { title: '빠른 피드백 및 세부 개선: ', desc: '설정 팝업 하단에 이메일 원클릭 복사 팝오버를 추가하고, 전체 화면 Canvas 편집 시 목차 버튼이 자동으로 숨겨지도록 개선했습니다.' }
          ]
        },
        {
          id: 'v1-1-26',
          version: 'v1.1.26',
          items: [
            { title: '스토어 첫 정식 출시: ', desc: 'Gemini 사이드바 목차 탐색, Markdown / Obsidian 원클릭 내보내기, 데스크톱 알림, 다국어 및 라이트/다크 테마 지원으로 정식 출시했습니다.' }
          ]
        }
      ]
    }
  };

  let currentLang = 'en';
  let toastTimer = null;
  let spyHandler = null;

  function safeStorageGet(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      if (window.localStorage) window.localStorage.setItem(key, value);
    } catch (e) {}
  }

  function normalizeLang(raw) {
    if (!raw || typeof raw !== 'string') return 'en';
    const lower = raw.trim().replace(/_/g, '-').toLowerCase();
    if (lower === 'zh-tw' || lower === 'zh-hk' || lower === 'zh-mo' || lower.startsWith('zh-hant')) return 'zh_TW';
    if (lower === 'zh' || lower === 'zh-cn' || lower === 'zh-sg' || lower.startsWith('zh-hans') || lower.startsWith('zh-')) return 'zh_CN';
    if (lower.startsWith('ja')) return 'ja';
    if (lower.startsWith('ko')) return 'ko';
    return 'en';
  }

  function detectInitialLang() {
    const saved = safeStorageGet(LANG_STORAGE_KEY);
    if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
    let browserLang = '';
    try {
      if (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage) {
        browserLang = chrome.i18n.getUILanguage() || '';
      }
    } catch (e) {}
    if (!browserLang && typeof navigator !== 'undefined') {
      browserLang = navigator.language || '';
    }
    return normalizeLang(browserLang);
  }

  function getSystemDarkPreference() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {
      return false;
    }
  }

  function resolveEffectiveTheme() {
    const saved = safeStorageGet(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return getSystemDarkPreference() ? 'dark' : 'light';
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (k === 'className') node.className = attrs[k];
        else if (k === 'textContent') node.textContent = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (children) {
      children.forEach((c) => {
        if (typeof c === 'string') node.appendChild(document.createTextNode(c));
        else if (c) node.appendChild(c);
      });
    }
    return node;
  }

  function svgIcon(viewBox, w, h, paths, extra) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.setAttribute('aria-hidden', 'true');
    if (extra) {
      Object.keys(extra).forEach((k) => svg.setAttribute(k, extra[k]));
    }
    paths.forEach((d) => {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    });
    return svg;
  }

  function renderThemeButton() {
    const btn = document.getElementById('themeToggleBtn');
    if (!btn) return;
    btn.textContent = '';
    const isDark = resolveEffectiveTheme() === 'dark';
    if (isDark) {
      btn.appendChild(svgIcon('0 0 24 24', 15, 15, [
        'M12 3v2M12 19v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M3 12h2M19 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8Z'
      ], { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round' }));
    } else {
      btn.appendChild(svgIcon('0 0 24 24', 15, 15, [
        'M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z'
      ], { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    }
  }

  function applyThemeToRoot() {
    const saved = safeStorageGet(THEME_STORAGE_KEY);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.setAttribute('data-theme', saved);
      if (meta) meta.setAttribute('content', saved);
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (meta) meta.setAttribute('content', 'light dark');
    }
    renderThemeButton();
  }

  function showToast(text) {
    const toast = document.getElementById('guideToast');
    if (!toast) return;
    toast.textContent = '';
    toast.appendChild(svgIcon('0 0 24 24', 15, 15, ['M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z'], {
      class: 'guide-toast-check',
      fill: 'currentColor'
    }));
    toast.appendChild(el('span', { textContent: text }));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2200);
  }

  function renderLangMenu() {
    const pop = document.getElementById('langPopover');
    const trigger = document.getElementById('langTriggerBtn');
    if (!pop) return;
    pop.textContent = '';
    SUPPORTED_LANGS.forEach((code) => {
      const opt = el('button', {
        type: 'button',
        className: 'lang-option',
        role: 'menuitemradio',
        'aria-checked': code === currentLang ? 'true' : 'false'
      }, [
        el('span', { textContent: LANG_META[code].label }),
        svgIcon('0 0 24 24', 15, 15, ['M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z'], {
          class: 'lang-option-check',
          fill: 'currentColor'
        })
      ]);
      opt.addEventListener('click', () => {
        currentLang = code;
        safeStorageSet(LANG_STORAGE_KEY, code);
        pop.hidden = true;
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
        renderPage();
      });
      pop.appendChild(opt);
    });
  }

  function buildReleaseMedia(mediaPath, data) {
    const wrap = el('div', { className: 'release-media' });
    const video = document.createElement('video');
    video.src = mediaPath;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.setAttribute('loop', '');
    video.setAttribute('aria-label', data.mediaLabel);
    video.preload = 'auto';

    const toggleBtn = el('button', {
      type: 'button',
      className: 'release-media-toggle',
      'aria-label': data.pauseLabel,
      title: data.pauseLabel
    });

    function renderToggleIcon(isPaused) {
      toggleBtn.textContent = '';
      wrap.classList.toggle('is-paused', isPaused);
      toggleBtn.setAttribute('aria-label', isPaused ? data.playLabel : data.pauseLabel);
      toggleBtn.title = isPaused ? data.playLabel : data.pauseLabel;
      toggleBtn.setAttribute('aria-pressed', isPaused ? 'true' : 'false');
      if (isPaused) {
        toggleBtn.appendChild(svgIcon('0 0 16 16', 16, 16, [
          'M5.2 3.35a.7.7 0 011.06-.6l6.45 4.65a.7.7 0 010 1.2l-6.45 4.65a.7.7 0 01-1.06-.6V3.35z'
        ], { fill: 'currentColor' }));
      } else {
        toggleBtn.appendChild(svgIcon('0 0 16 16', 16, 16, [
          'M4.25 3h2.5a.5.5 0 01.5.5v9a.5.5 0 01-.5.5h-2.5a.5.5 0 01-.5-.5v-9a.5.5 0 01.5-.5zM9.25 3h2.5a.5.5 0 01.5.5v9a.5.5 0 01-.5.5h-2.5a.5.5 0 01-.5-.5v-9a.5.5 0 01.5-.5z'
        ], { fill: 'currentColor' }));
      }
    }

    function togglePlay() {
      if (video.paused) {
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } else {
        video.pause();
      }
    }

    video.addEventListener('play', () => renderToggleIcon(false));
    video.addEventListener('pause', () => renderToggleIcon(true));
    video.addEventListener('error', () => {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    });

    wrap.addEventListener('click', (e) => {
      if (e.target.closest('.release-media-toggle')) return;
      togglePlay();
    });
    toggleBtn.addEventListener('click', togglePlay);

    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      video.autoplay = true;
      video.setAttribute('autoplay', '');
      renderToggleIcon(false);
      video.addEventListener('canplay', () => {
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => renderToggleIcon(true));
      }, { once: true });
    } else {
      renderToggleIcon(true);
    }

    wrap.appendChild(video);
    wrap.appendChild(toggleBtn);
    return wrap;
  }

  function bindScrollSpy() {
    const links = Array.from(document.querySelectorAll('.toc-link'));
    const sections = links.map((l) => document.getElementById(l.getAttribute('data-toc-id'))).filter(Boolean);
    if (sections.length === 0) return;

    function setActive(activeId) {
      links.forEach((l) => l.classList.toggle('is-active', l.getAttribute('data-toc-id') === activeId));
    }

    function update() {
      let activeId = sections[0].id;
      const docEl = document.documentElement;
      const atBottom =
        window.scrollY > 0 &&
        docEl.scrollHeight > window.innerHeight &&
        window.innerHeight + window.scrollY >= docEl.scrollHeight - 4;
      if (atBottom) {
        activeId = sections[sections.length - 1].id;
      } else {
        for (const sec of sections) {
          if (sec.getBoundingClientRect().top <= 110) activeId = sec.id;
        }
      }
      setActive(activeId);
    }

    links.forEach((link) => {
      link.addEventListener('click', () => {
        const targetId = link.getAttribute('data-toc-id');
        if (targetId) setActive(targetId);
      });
    });

    if (spyHandler) window.removeEventListener('scroll', spyHandler);
    spyHandler = update;
    window.addEventListener('scroll', spyHandler, { passive: true });
    update();
  }

  function renderPage() {
    const data = CONTENT[currentLang] || CONTENT.en;
    document.documentElement.lang = LANG_META[currentLang].htmlLang;
    document.title = data.pageTitle;
    const crumb = document.getElementById('headerCrumbTitle');
    const langLabel = document.getElementById('langTriggerLabel');
    const footerLabel = document.getElementById('footerFeedbackLabel');
    if (crumb) crumb.textContent = data.crumb;
    if (langLabel) langLabel.textContent = LANG_META[currentLang].label;
    if (footerLabel) footerLabel.textContent = data.footerFeedback;
    renderLangMenu();

    const toc = document.getElementById('docToc');
    if (toc) {
      toc.textContent = '';
      toc.appendChild(el('p', { className: 'toc-heading', textContent: data.tocHeading }));
      data.releases.forEach((rel, idx) => {
        const children = [el('span', { textContent: rel.version })];
        if (rel.latest) children.push(el('span', { className: 'toc-latest-dot', textContent: data.latestBadge }));
        toc.appendChild(el('a', {
          className: idx === 0 ? 'toc-link is-active' : 'toc-link',
          href: '#' + rel.id,
          'data-toc-id': rel.id
        }, children));
      });
    }

    const article = document.getElementById('docArticle');
    if (article) {
      article.textContent = '';
      article.appendChild(el('div', { className: 'doc-hero' }, [
        el('h1', { textContent: data.heroTitle }),
        el('p', { className: 'doc-subtitle', textContent: data.heroSubtitle })
      ]));

      data.releases.forEach((rel) => {
        const section = el('section', {
          className: rel.latest ? 'release-block is-latest' : 'release-block',
          id: rel.id
        });
        const metaChildren = [el('h2', { className: 'release-ver', textContent: rel.version })];
        if (rel.latest) metaChildren.push(el('span', { className: 'release-latest-pill', textContent: data.latestBadge }));
        section.appendChild(el('div', { className: 'release-meta' }, metaChildren));

        if (rel.media) {
          section.appendChild(buildReleaseMedia(rel.media, data));
        }

        const list = el('ul', { className: 'change-list' });
        rel.items.forEach((it) => {
          list.appendChild(el('li', { className: 'change-item' }, [
            el('div', { className: 'change-body' }, [
              el('strong', { textContent: it.title }),
              it.desc
            ])
          ]));
        });
        section.appendChild(list);
        article.appendChild(section);
      });
    }

    bindScrollSpy();
  }

  document.addEventListener('DOMContentLoaded', () => {
    currentLang = detectInitialLang();
    applyThemeToRoot();
    renderPage();

    const trigger = document.getElementById('langTriggerBtn');
    const pop = document.getElementById('langPopover');
    const wrap = document.getElementById('langMenuWrap');
    if (trigger && pop) {
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextOpen = pop.hidden;
        pop.hidden = !nextOpen;
        trigger.setAttribute('aria-expanded', String(nextOpen));
      });
    }
    document.addEventListener('click', (e) => {
      if (wrap && pop && !wrap.contains(e.target) && !pop.hidden) {
        pop.hidden = true;
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && pop && !pop.hidden) {
        pop.hidden = true;
        if (trigger) {
          trigger.setAttribute('aria-expanded', 'false');
          trigger.focus();
        }
      }
    });

    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const next = resolveEffectiveTheme() === 'dark' ? 'light' : 'dark';
        safeStorageSet(THEME_STORAGE_KEY, next);
        applyThemeToRoot();
      });
    }

    function fallbackCopy(text, onDone) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok && onDone) onDone();
      } catch (e) {}
    }

    const copyBtn = document.getElementById('copyEmailBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const onDone = () => showToast((CONTENT[currentLang] || CONTENT.en).copiedToast);
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(CONTACT_EMAIL).then(onDone, () => {
            fallbackCopy(CONTACT_EMAIL, onDone);
          });
          return;
        }
        fallbackCopy(CONTACT_EMAIL, onDone);
      });
    }
  });
})();
