// content-markdown.js
// Specialized DOM-to-Markdown serialization engine for Gemini Web

window.GemiBoost = window.GemiBoost || {};

GemiBoost.Markdown = {
  // Convert an HTML element (or tree) into clean, standard Markdown
  elementToMarkdown: function (rootElement, options = {}) {
    if (!rootElement) return '';

    // Clone element to safely sanitize and isolate without affecting live DOM
    const clone = rootElement.cloneNode(true);
    // Pair cloned <img> nodes with live counterparts so rendered dimensions remain readable during preprocessing
    const liveImgs = rootElement.querySelectorAll?.('img') || [];
    const cloneImgs = clone.querySelectorAll?.('img') || [];
    const liveNodeMap = liveImgs.length === cloneImgs.length && liveImgs.length > 0 ? new WeakMap() : null;
    if (liveNodeMap) {
      for (let i = 0; i < cloneImgs.length; i++) {
        liveNodeMap.set(cloneImgs[i], liveImgs[i]);
      }
    }
    const effectiveOptions = liveNodeMap ? { ...options, _liveNodeMap: liveNodeMap } : options;
    this.preprocessElement(clone, effectiveOptions);

    const rawMarkdown = this.serializeNode(clone, effectiveOptions);
    return this.postprocessMarkdown(rawMarkdown);
  },

  // Remove UI noise elements (copy buttons, icons, visually-hidden labels) before serialization
  preprocessElement: function (element, options = {}) {
    // Selectors for elements that should not appear in the exported markdown
    const ignoredSelectors = [
      'button',
      '.cdk-visually-hidden',
      '[class*="visually-hidden"]',
      'mat-icon',
      '.material-icons',
      '.material-symbols-outlined',
      '[class*="mat-icon"]',
      'svg:not(.katex svg)',
      '.copy-button',
      '.code-block-decoration button',
      'share-button',
      '.response-actions',
      '.action-buttons',
      'remy-goal-status-footer',
      // Strip native model response footer and action bar (which may echo a prompt summary)
      '.response-container-footer',
      'message-actions'
    ];

    const shouldPreserveButton = (btn) => {
      if (!btn || btn.tagName?.toLowerCase() !== 'button') return false;
      if (btn.matches?.('full-width-image, generated-image, single-image, generated-file, video-player, immersive-entry-chip')) {
        return true;
      }
      if (btn.querySelector?.('full-width-image, generated-image, single-image, generated-file, video-player, immersive-entry-chip')) {
        return true;
      }
      const imgs = btn.querySelectorAll?.('img') || [];
      for (const img of imgs) {
        if (!this.isUIIcon(img, options)) {
          return true;
        }
      }
      return false;
    };

    ignoredSelectors.forEach((sel) => {
      element.querySelectorAll(sel).forEach((el) => {
        if (sel === 'button' && shouldPreserveButton(el)) return;
        el.remove();
      });
    });

    // If includeThinking is false (default), strip all thinking containers before serialization
    if (!options.includeThinking) {
      if (GemiBoost.Config?.SELECTORS?.THINKING_CONTAINER) {
        element.querySelectorAll(GemiBoost.Config.SELECTORS.THINKING_CONTAINER).forEach((el) => el.remove());
        if (element.matches?.(GemiBoost.Config.SELECTORS.THINKING_CONTAINER)) {
          element.replaceChildren();
        }
      }
    }
  },

  // Recursively serialize a DOM node to Markdown
  serializeNode: function (node, context = {}) {
    if (!node) return '';

    // 1. Text node
    if (node.nodeType === Node.TEXT_NODE) {
      if (context.isCodeBlock) {
        return node.nodeValue;
      }
      return node.nodeValue.replace(/\r\n/g, '\n');
    }

    // 2. Not an element node
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node;
    const tagName = el.tagName.toLowerCase();

    // 3. KaTeX and fallback [data-math] math formulas
    if (el.classList.contains('katex-display') || el.matches?.(GemiBoost.Config.SELECTORS.MATH_DISPLAY)) {
      const tex = this.extractTex(el);
      return tex ? `\n\n$$\n${tex}\n$$\n\n` : '';
    }

    if (el.classList.contains('katex') || el.matches?.(GemiBoost.Config.SELECTORS.MATH_INLINE)) {
      const tex = this.extractTex(el);
      return tex ? `$${tex}$` : '';
    }

    // Fallback for unhydrated [data-math]/[data-tex] containers without rendered KaTeX nodes
    if (
      !context.isCodeBlock &&
      tagName !== 'code-block' &&
      tagName !== 'pre' &&
      tagName !== 'code' &&
      (el.hasAttribute?.('data-math') || el.hasAttribute?.('data-tex')) &&
      !el.querySelector?.('.katex, .katex-display, p, ul, ol, table, pre, code-block')
    ) {
      const tex = this.getMathAttrTex(el);
      if (tex) {
        const isDisplay =
          el.classList.contains('math-block') ||
          tagName === 'div' ||
          el.getAttribute('display') === 'block' ||
          tex.includes('\n');
        return isDisplay ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
      }
    }

    // 4. Thinking process (Flash Thinking / Reasoning blocks / Task steps / Spark components)
    if (
      tagName === 'thinking-process' ||
      tagName === 'spark-thinking-steps' ||
      tagName === 'thinking-steps' ||
      el.matches?.(GemiBoost.Config.SELECTORS.THINKING_CONTAINER) ||
      el.classList.contains('thinking-content') ||
      el.classList.contains('thought-container') ||
      el.classList.contains('spark-thinking-container') ||
      el.classList.contains('thinking-header')
    ) {
      if (!context.includeThinking) {
        return '';
      }
      if (context.isInsideThinking) {
        return this.serializeChildren(el, context);
      }
      const label = GemiBoost.I18n?.t('thoughtProcess', null, 'Thought Process') || 'Thought Process';
      const thinkingContent = this.serializeChildren(el, { ...context, isInsideThinking: true }).trim();
      if (!thinkingContent) return '';
      const quoted = thinkingContent
        .split('\n')
        .map((line) => line.trim())
        .filter((line, idx, arr) => line || (idx > 0 && arr[idx - 1]))
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');
      return `\n\n> 💭 **[${label}]**\n${quoted}\n\n`;
    }

    // 5. Code blocks (custom Gemini <code-block> or standard <pre><code>)
    if (tagName === 'code-block' || tagName === 'pre') {
      return this.serializeCodeBlock(el);
    }

    // 6. Tables
    if (tagName === 'table') {
      return this.serializeTable(el, context);
    }

    // 7. Headings
    if (/^h[1-6]$/.test(tagName)) {
      const level = parseInt(tagName[1], 10);
      const text = this.serializeChildren(el, context).trim();
      return `\n\n${'#'.repeat(level)} ${text}\n\n`;
    }

    // 8. Paragraphs and block divisions
    if (tagName === 'p') {
      const content = this.serializeChildren(el, context).trim();
      return content ? `\n\n${content}\n\n` : '';
    }

    if (context.isInsideThinking && (tagName === 'div' || tagName === 'summary')) {
      const content = this.serializeChildren(el, context).trim();
      return content ? `\n${content}\n` : '';
    }

    // 9. Blockquotes
    if (tagName === 'blockquote') {
      const quoteText = this.serializeChildren(el, context).trim();
      const prefixed = quoteText
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
      return `\n\n${prefixed}\n\n`;
    }

    // 10. Lists (unordered and ordered)
    if (tagName === 'ul' || tagName === 'ol') {
      const isOrdered = tagName === 'ol';
      const listItems = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
      const depth = context.listDepth || 0;
      const indent = '  '.repeat(depth);

      const itemsMarkdown = listItems.map((li, index) => {
        const marker = isOrdered ? `${index + 1}. ` : '- ';
        const childContext = { ...context, listDepth: depth + 1 };
        const itemContent = this.serializeChildren(li, childContext).trim();
        return `${indent}${marker}${itemContent}`;
      });

      return `\n\n${itemsMarkdown.join('\n')}\n\n`;
    }

    if (tagName === 'li') {
      return this.serializeChildren(el, context);
    }

    // 11. Inline code
    if (tagName === 'code' && !context.isCodeBlock) {
      const codeText = el.textContent || '';
      return `\`${codeText}\``;
    }

    // 12. Inline text styling
    if (tagName === 'strong' || tagName === 'b') {
      const content = this.serializeChildren(el, context);
      return content ? `**${content}**` : '';
    }

    if (tagName === 'em' || tagName === 'i') {
      const content = this.serializeChildren(el, context);
      return content ? `*${content}*` : '';
    }

    if (tagName === 's' || tagName === 'del' || tagName === 'strike') {
      const content = this.serializeChildren(el, context);
      return content ? `~~${content}~~` : '';
    }

    // 13. Links
    if (tagName === 'a') {
      const href = el.getAttribute('href') || '';
      const text = this.serializeChildren(el, context).trim() || href;
      if (!href || href.startsWith('javascript:')) return text;
      return `[${text}](${href})`;
    }

    // 14. Generated non-text assets & Images & UI Icons
    if (tagName === 'full-width-image') {
      const liveEl = this.resolveLiveAssetNode(el, context);
      const imgEl = liveEl?.querySelector?.('img') || el.querySelector?.('img');
      const src = imgEl?.getAttribute?.('src') || '';
      if (!src) return '';
      const alt = this.cleanImageAlt(imgEl?.getAttribute?.('alt') || '', 'Generated Image', false);

      if (context.assetCollector && GemiBoost.Assets?.isSupportedImageSrc?.(src)) {
        const task = context.assetCollector.registerTask({
          kind: 'image',
          element: imgEl,
          rawUrl: src,
          alt,
          turnIndex: context.turnIndex || 1,
          inTableCell: Boolean(context.inTableCell)
        });
        return context.inTableCell ? task.placeholder : `\n\n${task.placeholder}\n\n`;
      }
      return this.formatFallbackImage(src, alt, Boolean(context.inTableCell), true);
    }

    if (tagName === 'generated-file') {
      const liveEl = this.resolveLiveAssetNode(el, context);
      const videoEl = liveEl?.querySelector?.('video') || el.querySelector?.('video');
      const audioEl = !videoEl ? (liveEl?.querySelector?.('audio') || el.querySelector?.('audio')) : null;
      if (videoEl || audioEl) {
        const mediaEl = videoEl || audioEl;
        const mediaKind = videoEl ? 'video' : 'audio';
        const src =
          mediaEl.currentSrc ||
          mediaEl.getAttribute?.('src') ||
          mediaEl.querySelector?.('source')?.getAttribute?.('src') ||
          '';
        if (context.assetCollector && src) {
          const task = context.assetCollector.registerTask({
            kind: mediaKind,
            element: mediaEl,
            rawUrl: src,
            turnIndex: context.turnIndex || 1,
            inTableCell: Boolean(context.inTableCell)
          });
          return context.inTableCell ? task.placeholder : `\n\n${task.placeholder}\n\n`;
        }
        const label = videoEl ? 'Generated Video' : 'Generated Audio';
        return context.inTableCell ? `[${label}]` : `\n\n> ${videoEl ? '🎬' : '🎵'} **${label}**\n\n`;
      }

      const rawName =
        (GemiBoost.Assets?.extractGeneratedFileName ? GemiBoost.Assets.extractGeneratedFileName(liveEl) : '') ||
        'Generated File';
      if (context.assetCollector) {
        const task = context.assetCollector.registerTask({
          kind: 'file',
          element: liveEl,
          fileName: rawName,
          turnIndex: context.turnIndex || 1,
          inTableCell: Boolean(context.inTableCell)
        });
        return context.inTableCell ? task.placeholder : `\n\n${task.placeholder}\n\n`;
      }
      const safeName = this.escapeMarkdownTextLabel(rawName);
      return context.inTableCell ? `[${safeName}]` : `\n\n> 📦 **Generated File:** ${safeName}\n\n`;
    }

    if (tagName === 'video-player' || tagName === 'video' || tagName === 'audio') {
      const liveEl = this.resolveLiveAssetNode(el, context);
      const mediaEl =
        tagName === 'video-player'
          ? (liveEl?.querySelector?.('video') || el.querySelector?.('video') || liveEl)
          : liveEl;
      const isAudio = tagName === 'audio';
      const mediaKind = isAudio ? 'audio' : 'video';
      const src =
        mediaEl?.currentSrc ||
        mediaEl?.getAttribute?.('src') ||
        mediaEl?.querySelector?.('source')?.getAttribute?.('src') ||
        '';
      if (context.assetCollector && src) {
        const task = context.assetCollector.registerTask({
          kind: mediaKind,
          element: mediaEl,
          rawUrl: src,
          turnIndex: context.turnIndex || 1,
          inTableCell: Boolean(context.inTableCell)
        });
        return context.inTableCell ? task.placeholder : `\n\n${task.placeholder}\n\n`;
      }
      const label = isAudio ? 'Generated Audio' : 'Generated Video';
      return context.inTableCell ? `[${label}]` : `\n\n> ${isAudio ? '🎵' : '🎬'} **${label}**\n\n`;
    }

    if (tagName === 'immersive-entry-chip') {
      const liveEl = this.resolveLiveAssetNode(el, context);
      const meta = GemiBoost.Assets?.parseMetadataKeyFromJslog
        ? GemiBoost.Assets.parseMetadataKeyFromJslog(liveEl)
        : { artifactId: '', fileName: '' };
      const label =
        meta.fileName ||
        (GemiBoost.Assets?.extractCanvasLabel ? GemiBoost.Assets.extractCanvasLabel(liveEl) : '') ||
        'Canvas';
      const hasActionOrPreview = Boolean(
        liveEl?.querySelector?.('inline-preview, gem-processing-card button, gem-button button, button, [role="button"]')
      );
      if (context.assetCollector && hasActionOrPreview) {
        const task = context.assetCollector.registerTask({
          kind: 'canvas',
          element: liveEl,
          artifactId: meta.artifactId,
          fileName: label,
          turnIndex: context.turnIndex || 1,
          inTableCell: Boolean(context.inTableCell)
        });
        return context.inTableCell ? task.placeholder : `\n\n${task.placeholder}\n\n`;
      }
      const safeLabel = this.escapeMarkdownTextLabel(label);
      return context.inTableCell
        ? `[Canvas: ${safeLabel}]`
        : `\n\n> 📄 **Canvas:** ${safeLabel}\n\n`;
    }

    // 15. Images & UI Icons
    if (tagName === 'img') {
      const src = el.getAttribute('src') || '';
      const rawAlt = el.getAttribute('alt') || '';
      if (!src) return '';

      // Check if this image is a micro UI/branding/service/file icon
      if (this.isUIIcon(el, context)) {
        const emoji = this.getUIIconEmoji(el, context);
        if (!emoji) return '';
        const nextNode = el.nextSibling;
        if (nextNode && nextNode.nodeType === Node.TEXT_NODE) {
          // Collapse leading HTML indentation/newlines on the following text to keep icon inline
          nextNode.nodeValue = nextNode.nodeValue.replace(/^[\r\n\t ]+/, '');
        }
        return `${emoji} `;
      }

      const isGeneratedImageBlock = Boolean(el.closest?.('generated-image, single-image'));
      const fallbackAlt = this.cleanImageAlt(
        rawAlt,
        (isGeneratedImageBlock || this.isGoogleAuthImageUrl(src)) ? 'Generated Image' : 'image',
        false
      );
      if (context.assetCollector && GemiBoost.Assets?.isSupportedImageSrc?.(src)) {
        const liveEl = this.resolveLiveAssetNode(el, context);
        const task = context.assetCollector.registerTask({
          kind: 'image',
          element: liveEl,
          rawUrl: src,
          alt: fallbackAlt,
          turnIndex: context.turnIndex || 1,
          inTableCell: Boolean(context.inTableCell)
        });
        return (isGeneratedImageBlock && !context.inTableCell)
          ? `\n\n${task.placeholder}\n\n`
          : task.placeholder;
      }

      return this.formatFallbackImage(src, fallbackAlt, Boolean(context.inTableCell), isGeneratedImageBlock);
    }

    // 15. Horizontal rules
    if (tagName === 'hr') {
      return '\n\n---\n\n';
    }

    // 16. Line breaks
    if (tagName === 'br') {
      return '\n';
    }

    // Default container traversal
    return this.serializeChildren(el, context);
  },

  // Resolve live DOM element via temporary data-gb-asset-ref marker or per-call clone map
  resolveLiveAssetNode: function (clonedEl, context = {}) {
    if (!clonedEl || typeof clonedEl.getAttribute !== 'function') return clonedEl;
    const refId = clonedEl.getAttribute('data-gb-asset-ref');
    if (refId && context.assetCollector?.refMap?.has(refId)) {
      return context.assetCollector.refMap.get(refId);
    }
    if (context._liveNodeMap?.has(clonedEl)) {
      return context._liveNodeMap.get(clonedEl);
    }
    return clonedEl;
  },

  isGoogleAuthImageUrl: function (rawUrl) {
    if (GemiBoost.Assets?.isGoogleImageUrl) {
      return GemiBoost.Assets.isGoogleImageUrl(rawUrl);
    }
    return /^https:\/\/(?:lh3\.google\.com|(?:[a-z0-9-]+\.)*googleusercontent\.com)\//i.test(String(rawUrl || ''));
  },

  // Render cookie-gated Google images as single-line links in pure-Markdown/Obsidian modes while leaving public images embedded
  formatFallbackImage: function (src, alt, isTableCell = false, isBlockContainer = false) {
    if (this.isGoogleAuthImageUrl(src)) {
      let line;
      if (GemiBoost.Assets?.formatFallbackImageMarkdown) {
        line = GemiBoost.Assets.formatFallbackImageMarkdown({
          alt,
          url: src,
          isTableCell,
          includeNotice: false
        });
      } else {
        const safeAlt = this.escapeMarkdownTextLabel(alt || 'Generated Image');
        const safeLabel = isTableCell ? safeAlt.replace(/\|/g, '\\|') : safeAlt;
        const cleanUrl = String(src || '').replace(/[\r\n]+/g, '').replace(
          isTableCell ? /[ ()<>|]/g : /[ ()<>]/g,
          (ch) => ({ ' ': '%20', '(': '%28', ')': '%29', '<': '%3C', '>': '%3E', '|': '%7C' }[ch] || ch)
        );
        line = isTableCell ? `[${safeLabel}](${cleanUrl})` : `> [${safeLabel}](${cleanUrl})`;
      }
      return isTableCell ? line : `\n\n${line}\n\n`;
    }

    const escapedAlt = this.escapeMarkdownTextLabel(alt);
    const safeSrc = isTableCell ? String(src || '').replace(/\|/g, '%7C') : String(src || '');
    const mdImg = `![${escapedAlt}](${safeSrc})`;
    return isBlockContainer && !isTableCell ? `\n\n${mdImg}\n\n` : mdImg;
  },

  escapeMarkdownTextLabel: function (text) {
    return String(text || '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\[/g, '\\[')
      .replace(/\]/g, '\\]');
  },

  // Strip polluted URL strings, leading stray punctuation, or placeholder labels from image alt attributes
  cleanImageAlt: function (rawAlt, fallback = 'Generated Image', escapeBrackets = true) {
    const trimmed = String(rawAlt || '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[,，;；:：\s]+/, '')
      .trim();
    if (!trimmed) return fallback;
    if (/^https?:\/\//i.test(trimmed)) return fallback;
    if (GemiBoost.Utils?.isPlaceholderImageLabel?.(trimmed)) return fallback;
    return (escapeBrackets ? this.escapeMarkdownTextLabel(trimmed) : trimmed) || fallback;
  },

  // Check icon/chip/source ancestors only within message boundaries so page-level classes cannot leak in
  hasScopedIconAncestor: function (imgEl) {
    const iconAncestorSelector =
      'spark-thinking-steps, .spark-thinking-container, .thinking-header, [class*="chip"], [class*="badge"], [class*="source"], [class*="citation"]';
    const boundarySelector = 'model-response, user-query, message-content, .markdown';
    const bodyEl = typeof document !== 'undefined' ? document.body : null;
    let cur = imgEl?.parentElement || null;
    while (cur && cur !== bodyEl) {
      if (cur.matches?.(boundarySelector)) {
        break;
      }
      if (cur.matches?.(iconAncestorSelector)) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  },

  // Detect if an <img> element is a small UI, branding, service, or file-type icon
  isUIIcon: function (imgEl, context = {}) {
    if (!imgEl) return false;

    const isInGeneratedImage = Boolean(
      imgEl.closest?.('generated-image, single-image, full-width-image')
    );

    // 1. Explicit UI icon context (thinking process or scoped chip/badge/source/citation ancestors)
    if (
      context.isInsideThinking ||
      (!isInGeneratedImage && this.hasScopedIconAncestor(imgEl))
    ) {
      return true;
    }

    const src = (imgEl.getAttribute('src') || '').toLowerCase();
    const alt = (imgEl.getAttribute('alt') || '').toLowerCase();
    const className = (typeof imgEl.className === 'string' ? imgEl.className : '').toLowerCase();

    // 2. High-confidence Google system icon and CDN fingerprints
    if (
      src.includes('gstatic.com/images/branding/productlogos/') ||
      src.includes('gstatic.com/images/icons/') ||
      src.includes('/images/branding/') ||
      src.includes('drive-thirdparty.googleusercontent.com') ||
      src.includes('/type/application/') ||
      src.includes('/favicon') ||
      src.includes('favicon.') ||
      src.includes('productlogos')
    ) {
      return true;
    }

    // 3. Alt text indicating an icon or Google service (skip for generated image containers and endpoints)
    const isGeneratedMediaEndpoint = /^https:\/\/lh3\.googleusercontent\.com\/(?:gg|gg-dl|rd-gg|rd-gg-dl)\//i.test(src);
    if (
      !isInGeneratedImage &&
      !isGeneratedMediaEndpoint &&
      (
        alt.includes('icon') ||
        alt.includes('logo') ||
        alt.includes('google drive') ||
        alt.includes('google docs') ||
        alt.includes('google sheets') ||
        alt.includes('google search')
      )
    ) {
      return true;
    }

    // 4. Class name markers
    if (
      className.includes('icon') ||
      className.includes('logo') ||
      className.includes('favicon')
    ) {
      return true;
    }

    // 5. Size attribute checks (width/height <= 36)
    const widthAttr = parseInt(imgEl.getAttribute('width') || '0', 10);
    const heightAttr = parseInt(imgEl.getAttribute('height') || '0', 10);
    if ((widthAttr > 0 && widthAttr <= 36) || (heightAttr > 0 && heightAttr <= 36)) {
      return true;
    }

    // 6. Live element rendered client dimension check (if available)
    const liveEl = this.resolveLiveAssetNode(imgEl, context);
    const liveClientW = liveEl?.clientWidth || imgEl.clientWidth || 0;
    if (liveClientW >= 100) {
      return false;
    }
    if (liveClientW > 0 && liveClientW <= 36) {
      return true;
    }

    return false;
  },

  // Map recognized UI icon to a semantic Unicode Emoji
  getUIIconEmoji: function (imgEl, context = {}) {
    const src = (imgEl.getAttribute('src') || '').toLowerCase();
    const alt = (imgEl.getAttribute('alt') || '').toLowerCase();
    const fullHint = `${alt} ${src}`;

    // A. Tables / Spreadsheets (Excel, Sheets, CSV)
    if (/excel|sheet|spreadsheet|csv|xlsx|table|vnd\.openxmlformats-officedocument\.spreadsheetml/i.test(fullHint)) {
      return '📊';
    }

    // B. Documents / Text / Word / PDF / Markdown
    if (/pdf/i.test(fullHint)) {
      return '📑';
    }
    if (/doc|word|text|txt|markdown|\.md|document/i.test(fullHint)) {
      return '📄';
    }

    // C. Presentations / Slides
    if (/slide|presentation|powerpoint|ppt/i.test(fullHint)) {
      return '📑';
    }

    // D. Cloud Storage / Drive / Folders
    if (/drive|folder|directory|cloud/i.test(fullHint)) {
      return '📁';
    }

    // E. Search / Web / Browsing / Sources / Favicons
    if (/search|web|google|globe|browse|query|favicon|source|citation/i.test(fullHint)) {
      return '🔍';
    }

    // F. Skills / Tools / Agent / Code / Execution
    if (/skill|tool|agent|code|terminal|subagent|python|bash|developer/i.test(fullHint)) {
      return '🔧';
    }

    // G. Communication / Mail / Chat
    if (/mail|gmail|message|chat/i.test(fullHint)) {
      return '✉️';
    }

    // H. Media (Video, Audio, Image)
    if (/video|youtube|movie|play/i.test(fullHint)) {
      return '▶️';
    }
    if (/audio|music|sound|voice/i.test(fullHint)) {
      return '🎵';
    }
    if (/image|photo|pic|gallery/i.test(fullHint)) {
      return '🖼️';
    }

    // I. Calendar / Dates / Tasks
    if (/calendar|event|date|time/i.test(fullHint)) {
      return '📅';
    }

    // J. Fallback from parent/sibling text (e.g. file card with extension)
    const parentText = (imgEl.parentElement?.textContent || '').toLowerCase();
    if (/\.xlsx?($|\s)/i.test(parentText) || /\.csv($|\s)/i.test(parentText)) return '📊';
    if (/\.pdf($|\s)/i.test(parentText)) return '📑';
    if (/\.(md|txt|docx?)($|\s)/i.test(parentText)) return '📄';
    if (/\.(py|js|ts|json|html|css|cpp|java)($|\s)/i.test(parentText)) return '💻';
    if (/\.(zip|tar|gz|rar|7z)($|\s)/i.test(parentText)) return '📦';

    if (context.isInsideThinking) {
      return '🔹';
    }

    // Universal fallback for small icons
    return '📎';
  },

  // Helper to serialize all child nodes of an element
  serializeChildren: function (element, context = {}) {
    let result = '';
    const childNodes = Array.from(element.childNodes);

    for (const child of childNodes) {
      result += this.serializeNode(child, context);
    }

    return result;
  },

  // Read trimmed LaTeX source from data-tex or data-math attribute
  getMathAttrTex: function (element) {
    if (!element || typeof element.getAttribute !== 'function') return '';
    const dataTex = (element.getAttribute('data-tex') || '').trim();
    if (dataTex) return dataTex;
    const dataMath = (element.getAttribute('data-math') || '').trim();
    return dataMath;
  },

  // Climb bounded wrapper ancestors (e.g. .math-inline[data-math] > .katex) to recover math source
  findAncestorMathAttr: function (element) {
    const stopTags = new Set([
      'p', 'ul', 'ol', 'li', 'table', 'td', 'th', 'blockquote',
      'pre', 'code-block', 'message-content', 'model-response'
    ]);
    let ancestor = element ? element.parentElement : null;
    let hops = 0;

    while (ancestor && hops < 4) {
      const ancestorTag = ancestor.tagName ? ancestor.tagName.toLowerCase() : '';
      if (stopTags.has(ancestorTag)) break;
      if (ancestor.querySelector?.('p, ul, ol, table, pre, code-block')) break;
      if (ancestor.querySelectorAll && ancestor.querySelectorAll('.katex:not(.katex *)').length > 1) break;

      const ancestorTex = this.getMathAttrTex(ancestor);
      if (ancestorTex) return ancestorTex;

      ancestor = ancestor.parentElement;
      hops++;
    }

    return '';
  },

  // Extract LaTeX source string from KaTeX, MathJax, or ancestor [data-math] wrapper
  extractTex: function (element) {
    const annotationSel = GemiBoost.Config?.SELECTORS?.MATH_TEX_ANNOTATION || 'annotation[encoding="application/x-tex"]';
    const annotation = element.querySelector?.(annotationSel);
    if (annotation && annotation.textContent) {
      return annotation.textContent.trim();
    }

    const ownTexAttr = this.getMathAttrTex(element);
    if (ownTexAttr) return ownTexAttr;

    const ancestorTexAttr = this.findAncestorMathAttr(element);
    if (ancestorTexAttr) return ancestorTexAttr;

    return element.textContent ? element.textContent.trim() : '';
  },

  // Format code blocks with language annotations
  serializeCodeBlock: function (element) {
    let language = '';

    // Extract language identifier from decoration header or class
    const langSpan = element.querySelector(GemiBoost.Config.SELECTORS.CODE_LANG);
    if (langSpan && langSpan.textContent) {
      language = langSpan.textContent.trim().toLowerCase();
    }

    if (!language) {
      const classMatch = element.className.match(/language-([a-zA-Z0-9_-]+)/);
      if (classMatch) {
        language = classMatch[1].toLowerCase();
      }
    }

    // Locate the element containing actual code text
    const codeEl = element.querySelector('code') || element.querySelector('pre') || element;
    let codeText = codeEl.textContent ? codeEl.textContent.replace(/\r\n/g, '\n') : '';

    // Strip leading decoration if it leaked into textContent
    if (langSpan && langSpan.textContent && codeText.startsWith(langSpan.textContent)) {
      codeText = codeText.substring(langSpan.textContent.length).replace(/^\s+/, '');
    }

    // Determine backtick fence length to safely encapsulate any nested backticks
    let fence = '```';
    while (codeText.includes(fence)) {
      fence += '`';
    }

    return `\n\n${fence}${language}\n${codeText.trimEnd()}\n${fence}\n\n`;
  },

  // Convert HTML table element to GitHub Flavored Markdown (GFM)
  serializeTable: function (tableElement, context = {}) {
    const rows = Array.from(tableElement.querySelectorAll('tr'));
    if (rows.length === 0) return '';

    const matrix = [];
    let maxCols = 0;

    rows.forEach((row) => {
      const cellContext = { ...context, inTableCell: true };
      const cells = Array.from(row.querySelectorAll('th, td')).map((cell) => {
        const text = this.serializeChildren(cell, cellContext).trim();
        return text.replace(/\|/g, '\\|').replace(/\n+/g, '<br>');
      });
      if (cells.length > maxCols) {
        maxCols = cells.length;
      }
      matrix.push(cells);
    });

    if (maxCols === 0) return '';

    // Normalize row lengths
    matrix.forEach((row) => {
      while (row.length < maxCols) {
        row.push('');
      }
    });

    const headerRow = matrix[0];
    const dataRows = matrix.slice(1);

    const headerMd = `| ${headerRow.join(' | ')} |`;
    const separatorMd = `| ${headerRow.map(() => '---').join(' | ')} |`;
    const dataMd = dataRows.map((r) => `| ${r.join(' | ')} |`).join('\n');

    if (dataRows.length > 0) {
      return `\n\n${headerMd}\n${separatorMd}\n${dataMd}\n\n`;
    }
    return `\n\n${headerMd}\n${separatorMd}\n\n`;
  },

  // Clean up extra spacing, tabs, and excess newlines
  postprocessMarkdown: function (markdown) {
    if (!markdown) return '';

    return markdown
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n') // Collapse excessive blank lines
      .trim();
  },

  // Dynamically shift AI headings down to H3+ and isolate code blocks
  demoteAIHeadings: function (markdownText) {
    if (!markdownText) return '';

    const lines = markdownText.split('\n');
    let inCodeBlock = false;
    let codeFenceChar = '';
    let codeFenceLen = 0;

    // Pass 1: Find minimum heading level (L_min) outside code blocks
    let minLevel = 7;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (fenceMatch) {
        const matchFence = fenceMatch[1];
        const matchChar = matchFence[0];
        const matchLen = matchFence.length;

        if (!inCodeBlock) {
          inCodeBlock = true;
          codeFenceChar = matchChar;
          codeFenceLen = matchLen;
          continue;
        } else if (matchChar === codeFenceChar && matchLen >= codeFenceLen) {
          inCodeBlock = false;
          codeFenceChar = '';
          codeFenceLen = 0;
          continue;
        }
      }

      if (inCodeBlock) continue;

      const headingMatch = line.match(/^((?: {0,3}>[ \t]*)*)(#{1,6})[ \t]+(.*)$/);
      if (headingMatch) {
        const level = headingMatch[2].length;
        if (level < minLevel) {
          minLevel = level;
        }
      }
    }

    // Determine shift amount:
    // If L_min = 1 (used #), shift +2 (# -> ###, ## -> ####, etc.)
    // If L_min = 2 (used ##), shift +1 (## -> ###, ### -> ####, etc.)
    // If L_min >= 3 (used ### or lower, or no headings), shift +0 (keep as-is)
    let shift = 0;
    if (minLevel === 1) {
      shift = 2;
    } else if (minLevel === 2) {
      shift = 1;
    }

    if (shift === 0) {
      return markdownText;
    }

    // Pass 2: Apply shift and bold fallback (> 6) outside code blocks
    inCodeBlock = false;
    codeFenceChar = '';
    codeFenceLen = 0;
    const resultLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (fenceMatch) {
        const matchFence = fenceMatch[1];
        const matchChar = matchFence[0];
        const matchLen = matchFence.length;

        if (!inCodeBlock) {
          inCodeBlock = true;
          codeFenceChar = matchChar;
          codeFenceLen = matchLen;
          resultLines.push(line);
          continue;
        } else if (matchChar === codeFenceChar && matchLen >= codeFenceLen) {
          inCodeBlock = false;
          codeFenceChar = '';
          codeFenceLen = 0;
          resultLines.push(line);
          continue;
        }
      }

      if (inCodeBlock) {
        resultLines.push(line);
        continue;
      }

      const headingMatch = line.match(/^((?: {0,3}>[ \t]*)*)(#{1,6})[ \t]+(.*)$/);
      if (headingMatch) {
        const quotePrefix = headingMatch[1];
        const origLevel = headingMatch[2].length;
        const titleText = headingMatch[3].trim();
        const newLevel = origLevel + shift;

        if (newLevel <= 6) {
          resultLines.push(`${quotePrefix}${'#'.repeat(newLevel)} ${titleText}`);
        } else {
          // Bold fallback for headings exceeding level 6 to prevent flattening
          resultLines.push(`${quotePrefix}**${titleText}**`);
        }
      } else {
        resultLines.push(line);
      }
    }

    return resultLines.join('\n');
  }
};
