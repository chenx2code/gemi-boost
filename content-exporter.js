// content-exporter.js
// Handles full conversation export orchestration, Markdown assembly, and browser download

window.GemiBoost = window.GemiBoost || {};

GemiBoost.Exporter = {
  isExporting: false,
  isWaitingPermission: false,
  _exportEpoch: 0,

  // Check if an active export (not background waiting-for-permission) is running
  isCurrentlyExporting: function () {
    return this.isExporting && !this.isWaitingPermission;
  },

  // Cancel any open permission guide modal or waiting corner toast
  cancelPendingPermissionWait: function () {
    this.isWaitingPermission = false;
    if (GemiBoost.UI && typeof GemiBoost.UI.cancelImagePermissionGuide === 'function') {
      GemiBoost.UI.cancelImagePermissionGuide('cancelled');
    }
    if (GemiBoost.UI && typeof GemiBoost.UI.setExportButtonState === 'function') {
      GemiBoost.UI.setExportButtonState('idle');
    }
  },

  // Main entry point for exporting conversation to Markdown
  exportToMarkdown: async function () {
    const isGuideWaiting = this.isWaitingPermission || Boolean(GemiBoost.UI?.isImagePermissionGuideWaiting?.());
    if (this.isExporting && !isGuideWaiting) return;
    if (isGuideWaiting) {
      this.cancelPendingPermissionWait();
    }

    const chatId = GemiBoost.Utils.getChatId();
    const accountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
    const startEpoch = GemiBoost.App ? GemiBoost.App._routeEpoch : 0;
    if (!chatId) {
      console.warn('[GemiBoost] Not on an active chat page.');
      return;
    }

    const isRouteChanged = () => {
      const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
      return (
        GemiBoost.Utils.getChatId() !== chatId ||
        curScope !== accountScope ||
        (GemiBoost.App && GemiBoost.App._routeEpoch !== startEpoch)
      );
    };

    const runEpoch = ++this._exportEpoch;
    const exportStart = performance.now();
    this.isExporting = true;
    this.isWaitingPermission = false;
    if (GemiBoost.UI) {
      GemiBoost.UI.hideImagePermissionNotice?.();
      const preparingTip = GemiBoost.I18n?.t('exportPreparing', null, 'Preparing Markdown download...') || 'Preparing Markdown download...';
      GemiBoost.UI.setExportButtonState('exporting', preparingTip);
    }

    try {
      // 1. Ensure conversation is fully loaded from top to bottom (or wait seamlessly if sync active)
      const syncStart = performance.now();
      const isReady = await this.ensureFullHistoryLoaded('markdown');
      const syncMs = Math.round(performance.now() - syncStart);
      if (!isReady) {
        if (GemiBoost.UI) {
          GemiBoost.UI.setExportButtonState('idle');
        }
        return;
      }

      if (GemiBoost.UI) {
        const assemblingTip = GemiBoost.I18n?.t('exportAssembling', null, 'Formatting conversation...') || 'Formatting conversation...';
        GemiBoost.UI.setExportButtonState('exporting', assemblingTip);
      }

      // Load user export preferences (from popup switches)
      const settings = await this.loadExportSettings();
      await this.prepareAccountForExport(settings);
      if (isRouteChanged()) {
        if (GemiBoost.UI) {
          GemiBoost.UI.setExportButtonState('idle');
        }
        return;
      }

      const shouldBundle = settings.bundleAssets !== false && Boolean(GemiBoost.Assets && GemiBoost.Zip);
      const assetCollector = shouldBundle
        ? GemiBoost.Assets.createCollector()
        : null;

      // 2. Extract conversation turns from live DOM (delegated to Extractor)
      const conversationData = this.extractConversationData(settings, assetCollector);
      if (!conversationData || conversationData.turns.length === 0) {
        console.warn('[GemiBoost] No conversation turns found to export.');
        if (GemiBoost.UI) {
          GemiBoost.UI.setExportButtonState('idle');
        }
        return;
      }

      // 3. Assemble Markdown document
      let markdown = this.assembleMarkdown(conversationData, settings);
      const mdFilename = this.generateFilename(conversationData.title);
      let downloadedFilename = mdFilename;
      let timings = { captureUrlsMs: 0, canvasMs: 0, fetchAssetsMs: 0 };
      let zipBuildMs = 0;
      let assetCount = 0;
      let totalBytes = 0;

      // 4. Pre-flight host permission check when Google images are queued for ZIP bundling
      if (assetCollector && this.hasGoogleImagesInTasks(assetCollector, markdown)) {
        const hasPerm = await this.checkAssetPermissions();
        if (this._exportEpoch !== runEpoch || isRouteChanged()) {
          if (this._exportEpoch === runEpoch && GemiBoost.UI) {
            GemiBoost.UI.setExportButtonState('idle');
          }
          return;
        }
        if (!hasPerm) {
          const permOutcome = await this.requestImagePermissionViaGuide({
            isRouteChanged,
            onMinimizeToToast: () => {
              if (this._exportEpoch !== runEpoch) return;
              this.isWaitingPermission = true;
              if (GemiBoost.UI) {
                GemiBoost.UI.setExportButtonState('idle');
              }
            }
          });
          this.isWaitingPermission = false;
          if (permOutcome === 'cancelled' || this._exportEpoch !== runEpoch || isRouteChanged()) {
            if (this._exportEpoch === runEpoch && GemiBoost.UI) {
              GemiBoost.UI.setExportButtonState('idle');
            }
            return;
          }
          if (GemiBoost.UI) {
            const resumingTip =
              GemiBoost.I18n?.t('exportPreparing', null, 'Preparing Markdown download...') ||
              'Preparing Markdown download...';
            GemiBoost.UI.setExportButtonState('exporting', resumingTip);
          }
        }
      }

      // 5. Resolve non-text assets into a ZIP archive if enabled and any assets succeed
      if (assetCollector && assetCollector.tasks.length > 0) {
        const bundleRes = await GemiBoost.Assets.resolveAll(assetCollector, {
          chatId,
          accountScope,
          routeEpoch: startEpoch,
          markdown,
          mdFilename,
          onProgress: (done, total, downloadedBytes = 0) => {
            if (GemiBoost.UI && !isRouteChanged()) {
              const mbText = `${((Number(downloadedBytes) || 0) / (1024 * 1024)).toFixed(1)} MB`;
              const progressTip =
                GemiBoost.I18n?.t(
                  'exportDownloadingAssets',
                  [String(done), String(total), mbText],
                  'Downloading assets ($1/$2 · $3)...'
                ) || `Downloading assets (${done}/${total} · ${mbText})...`;
              GemiBoost.UI.setExportButtonState('exporting', progressTip);
            }
          }
        });

        if (bundleRes.aborted || this._exportEpoch !== runEpoch || isRouteChanged()) {
          if (this._exportEpoch === runEpoch && GemiBoost.UI) {
            GemiBoost.UI.setExportButtonState('idle');
          }
          return;
        }

        markdown = bundleRes.markdown;
        timings = bundleRes.timings || timings;

        if (bundleRes.permissionSkippedCount > 0 && GemiBoost.UI?.showImagePermissionNotice) {
          GemiBoost.UI.showImagePermissionNotice(bundleRes.permissionSkippedCount);
        }

        if (bundleRes.zipEntries.length > 0) {
          assetCount = bundleRes.zipEntries.length;
          const zipFilename = mdFilename.replace(/\.md$/i, '') + '.zip';
          const zipStart = performance.now();
          const zipBlob = GemiBoost.Zip.build([
            { path: mdFilename, data: markdown },
            ...bundleRes.zipEntries
          ]);
          zipBuildMs = Math.round(performance.now() - zipStart);
          totalBytes = zipBlob.size;
          this.triggerBlobDownload(zipBlob, zipFilename, 60000);
          downloadedFilename = zipFilename;
        } else {
          totalBytes = new Blob([markdown]).size;
          this.triggerDownload(markdown, mdFilename);
        }
      } else {
        totalBytes = new Blob([markdown]).size;
        this.triggerDownload(markdown, mdFilename);
      }

      console.info('[GemiBoost] Export timing (ms):', {
        syncMs,
        captureUrlsMs: timings.captureUrlsMs,
        canvasMs: timings.canvasMs,
        fetchAssetsMs: timings.fetchAssetsMs,
        zipBuildMs,
        totalMs: Math.round(performance.now() - exportStart),
        assetCount,
        totalBytes
      });

      if (GemiBoost.UI) {
        const successTip = GemiBoost.I18n?.t(
          'exportSuccessDetail',
          [String(conversationData.turns.length), downloadedFilename],
          'Downloaded $1 turns to $2'
        ) || `Downloaded ${conversationData.turns.length} turns to ${downloadedFilename}`;
        GemiBoost.UI.setExportButtonState('success', successTip);
        if (GemiBoost.UI.scheduleButtonReset) {
          GemiBoost.UI.scheduleButtonReset('export', GemiBoost.Config.TIMING.EXPORT_FEEDBACK_MS || 1200);
        } else {
          setTimeout(() => {
            GemiBoost.UI.setExportButtonState('idle');
          }, GemiBoost.Config.TIMING.EXPORT_FEEDBACK_MS || 1200);
        }
      }
    } catch (err) {
      console.error('[GemiBoost] Error during Markdown export:', err);
      if (GemiBoost.UI) {
        GemiBoost.UI.setExportButtonState('idle');
      }
    } finally {
      if (this._exportEpoch === runEpoch) {
        this.isExporting = false;
        this.isWaitingPermission = false;
        GemiBoost.Extractor?.clearPageAccountInfo?.();
      }
    }
  },

  // Check whether any queued image task in the exported Markdown targets a Google-hosted image
  hasGoogleImagesInTasks: function (assetCollector, markdown) {
    if (!assetCollector || !Array.isArray(assetCollector.tasks) || typeof markdown !== 'string') {
      return false;
    }
    const isGoogleImg = GemiBoost.Assets?.isGoogleImageUrl;
    if (typeof isGoogleImg !== 'function') {
      return false;
    }
    return assetCollector.tasks.some(
      (task) => task && task.kind === 'image' && isGoogleImg(task.rawUrl) && markdown.includes(task.placeholder)
    );
  },

  // Query background service worker for optional host permission status
  checkAssetPermissions: function () {
    return new Promise((resolve) => {
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime?.id || typeof chrome.runtime.sendMessage !== 'function') {
          resolve(false);
          return;
        }
        chrome.runtime.sendMessage({ type: 'CHECK_ASSET_PERMISSIONS' }, (reply) => {
          if (chrome.runtime?.lastError) {
            resolve(false);
            return;
          }
          resolve(Boolean(reply && reply.granted));
        });
      } catch (e) {
        resolve(false);
      }
    });
  },

  // Show in-page MD3 guide modal and abort cleanly if the chat route changes while waiting
  requestImagePermissionViaGuide: function ({ isRouteChanged, onMinimizeToToast } = {}) {
    if (!GemiBoost.UI || typeof GemiBoost.UI.showImagePermissionGuide !== 'function') {
      return Promise.resolve('denied');
    }

    let routePoll = null;
    if (typeof isRouteChanged === 'function') {
      routePoll = setInterval(() => {
        if (isRouteChanged()) {
          clearInterval(routePoll);
          routePoll = null;
          GemiBoost.UI.cancelImagePermissionGuide?.('cancelled');
        }
      }, 150);
    }

    return GemiBoost.UI.showImagePermissionGuide({ onMinimizeToToast }).finally(() => {
      if (routePoll) {
        clearInterval(routePoll);
        routePoll = null;
      }
    });
  },

  // Check and trigger sync if older turns might not be loaded into DOM (returns Promise<boolean>)
  ensureFullHistoryLoaded: function (target = 'markdown') {
    return new Promise((resolve) => {
      GemiBoost.App?._syncRouteIfChanged?.();
      if (GemiBoost.App?.isDomStaleFromPreviousRoute?.()) {
        return resolve(false);
      }

      const scroller = GemiBoost.Utils.getChatScrollContainer();
      if (!scroller) {
        return resolve(true);
      }

      // Helper to update only the triggering button's state to prevent cross-contamination
      const updateSyncUI = (count) => {
        if (!GemiBoost.UI) return;
        const msg = count
          ? (GemiBoost.I18n?.t('exportSyncProgress', [String(count)], 'Loading earlier history ($1 loaded)...') || `Loading earlier history (${count} loaded)...`)
          : (target === 'obsidian'
              ? (GemiBoost.I18n?.t('obsidianSyncing', null, 'Syncing earlier history for Obsidian...') || 'Syncing earlier history for Obsidian...')
              : (GemiBoost.I18n?.t('exportSyncing', null, 'Syncing earlier history before download...') || 'Syncing earlier history before download...'));
        if (target === 'obsidian') {
          if (GemiBoost.UI.setObsidianButtonState) {
            GemiBoost.UI.setObsidianButtonState('syncing', msg);
          }
        } else {
          if (GemiBoost.UI.setExportButtonState) {
            GemiBoost.UI.setExportButtonState('syncing', msg);
          }
        }
      };

      const chatId = GemiBoost.Utils.getChatId();
      const accountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
      if (!chatId) {
        return resolve(false);
      }

      const waitForRunningSync = () => {
        if (!GemiBoost.Sync || !GemiBoost.Sync.isCurrentlySyncing()) {
          return false;
        }
        const syncChatId = GemiBoost.Sync.activeChatId;
        const syncScope = GemiBoost.Sync.activeAccountScope;
        if ((syncChatId && syncChatId !== chatId) || (syncScope && syncScope !== accountScope)) {
          resolve(false);
          return true;
        }
        updateSyncUI();
        GemiBoost.Sync.waitForActiveSync().then((outcome) => {
          if (outcome && outcome.status === 'aborted') {
            return resolve(false);
          }
          const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
          if (GemiBoost.Utils.getChatId() !== chatId || curScope !== accountScope) {
            return resolve(false);
          }
          resolve(true);
        });
        return true;
      };

      // If another sync is already in progress, wait for it seamlessly rather than getting stuck
      if (waitForRunningSync()) {
        return;
      }

      const setAppCache = (items) => {
        if (!GemiBoost.App) return;
        const payload = {
          version: GemiBoost.Config ? GemiBoost.Config.CACHE_VERSION : 7,
          isFullySynced: true,
          items,
          updatedAt: Date.now()
        };
        if (typeof GemiBoost.App._setCachedChatData === 'function') {
          GemiBoost.App._setCachedChatData(chatId, accountScope, payload);
        } else {
          GemiBoost.App.cachedChatData = { ...payload, chatId, accountScope };
        }
      };

      const getMatchedAppCache = () => {
        if (typeof GemiBoost.App?._getMatchedCachedChatData === 'function') {
          return GemiBoost.App._getMatchedCachedChatData(chatId, accountScope);
        }
        const c = GemiBoost.App?.cachedChatData;
        return c && c.chatId === chatId && c.accountScope === accountScope ? c : null;
      };

      const markChatSynced = () => {
        if (GemiBoost.App?.isDomStaleFromPreviousRoute?.()) return;
        if (!chatId || !GemiBoost.Extractor || !GemiBoost.Storage) return;
        const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
        if (GemiBoost.Utils.getChatId() !== chatId || curScope !== accountScope) return;
        const domItems = GemiBoost.Extractor.extractFromDOM();
        if (domItems && domItems.length > 0 && !domItems.some((it) => it.isEditing)) {
          GemiBoost.Storage.saveChatCache(chatId, domItems, true, accountScope);
          setAppCache(domItems);
        }
      };

      const checkWithCache = (cached) => {
        // Re-check in case a sync started while loadChatCache() was pending asynchronously
        if (waitForRunningSync()) {
          return;
        }

        if (GemiBoost.Sync && GemiBoost.Sync.checkAlreadySynced) {
          const check = GemiBoost.Sync.checkAlreadySynced(cached);
          if (check.canSkip) {
            if (check.markSynced && (!cached || !cached.isFullySynced)) {
              markChatSynced();
            }
            return resolve(true);
          }
        } else if (scroller.scrollHeight <= scroller.clientHeight + 50) {
          return resolve(true);
        }

        const scrollAnchor = GemiBoost.Utils && GemiBoost.Utils.captureScrollAnchor
          ? GemiBoost.Utils.captureScrollAnchor(scroller)
          : { scrollTop: scroller.scrollTop || 0, anchorEl: null, offsetFromTop: 0 };

        updateSyncUI();

        GemiBoost.Sync.triggerSync({
          silentUI: true,
          restoreScrollAnchor: scrollAnchor,
          onBatchLoaded: (count) => {
            const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
            if (GemiBoost.Utils.getChatId() === chatId && curScope === accountScope) {
              updateSyncUI(count);
            }
          },
          onComplete: (fullItems, meta = {}) => {
            const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
            if (GemiBoost.Utils.getChatId() !== chatId || curScope !== accountScope) {
              return resolve(false);
            }
            const isComplete = meta?.isComplete !== false;
            if (
              isComplete &&
              chatId &&
              fullItems &&
              fullItems.length > 0 &&
              !fullItems.some((it) => it.isEditing) &&
              GemiBoost.Storage
            ) {
              GemiBoost.Storage.saveChatCache(chatId, fullItems, true, accountScope);
              setAppCache(fullItems);
            }
            if (GemiBoost.App?.isCatalogOpen && GemiBoost.App.updateCatalog) {
              GemiBoost.App.updateCatalog();
            }
            resolve(true);
          },
          onAborted: () => {
            const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
            if (
              GemiBoost.App?.isCatalogOpen &&
              GemiBoost.Utils.getChatId() === chatId &&
              curScope === accountScope &&
              GemiBoost.App.updateCatalog
            ) {
              GemiBoost.App.updateCatalog();
            }
            resolve(false);
          }
        });
      };

      if (GemiBoost.Storage && GemiBoost.Storage.loadChatCache && chatId) {
        GemiBoost.Storage.loadChatCache(chatId, (cached) => {
          const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
          if (GemiBoost.Utils.getChatId() !== chatId || curScope !== accountScope) {
            return resolve(false);
          }
          if (GemiBoost.App?.isDomStaleFromPreviousRoute?.()) {
            return resolve(false);
          }
          checkWithCache(cached || getMatchedAppCache() || null);
        }, accountScope);
      } else {
        checkWithCache(getMatchedAppCache() || null);
      }
    });
  },

  // Fetch active account metadata on demand only when includeAccount is enabled
  prepareAccountForExport: async function (settings) {
    if (settings && settings.includeAccount && GemiBoost.Extractor?.ensurePageAccount) {
      await GemiBoost.Extractor.ensurePageAccount();
    }
  },

  // Load export settings from storage (async Promise)
  loadExportSettings: function () {
    return new Promise((resolve) => {
      if (GemiBoost.Storage && GemiBoost.Storage.loadExportSettings) {
        GemiBoost.Storage.loadExportSettings((settings) => {
          resolve(settings);
        });
      } else {
        resolve({
          includeLink: false,
          includeAccount: false,
          includePromptNumber: true,
          bundleAssets: true
        });
      }
    });
  },

  // Extract all (user-query, model-response) pairs in chronological order (delegates to Extractor)
  extractConversationData: function (settings = {}, assetCollector = null) {
    return GemiBoost.Extractor.extractConversationData(settings, assetCollector);
  },

  // Extract user Google account email from DOM if available (delegates to Extractor)
  extractUserAccount: function () {
    return GemiBoost.Extractor.extractUserAccount();
  },

  // Extract structured user turn (delegates to Extractor)
  extractUserTurn: function (promptEl) {
    return GemiBoost.Extractor.extractUserTurn(promptEl);
  },

  // Backward-compatible string extractor (delegates to Extractor)
  extractUserMessage: function (promptEl) {
    return GemiBoost.Extractor.extractUserMessage(promptEl);
  },

  // Locate the model-response element that corresponds to a user-query (delegates to Extractor)
  findAssociatedModelResponse: function (promptEl, index, allModelResponses) {
    return GemiBoost.Extractor.findAssociatedModelResponse(promptEl, index, allModelResponses);
  },

  // Extract the conversation title from DOM or document.title (delegates to Extractor)
  extractChatTitle: function () {
    return GemiBoost.Extractor.extractChatTitle();
  },

  // Format user turn according to heading hierarchy and truncation rules
  formatUserTurn: function (turnIndex, userTurnData, _isChinese, options = {}) {
    const text = userTurnData && userTurnData.text ? userTurnData.text.trim() : '';
    const attachments = (userTurnData && userTurnData.attachments) || [];

    const shouldIncludeNumber = options.includePromptNumber !== undefined
      ? !!options.includePromptNumber
      : (GemiBoost.Config?.SETTINGS?.DEFAULTS?.includePromptNumber ?? true);
    const includeNumber = shouldIncludeNumber && !!turnIndex;

    const promptLabel = includeNumber
      ? (GemiBoost.I18n?.t('promptLabelNumbered', [String(turnIndex)], 'User Prompt #$1') || `User Prompt #${turnIndex}`)
      : (GemiBoost.I18n?.t('promptLabel', null, 'User Prompt') || 'User Prompt');
    let heading = '';
    let quoteBlock = '';
    const attachmentQuotes = [];

    if (text) {
      const isMultiline = text.includes('\n');
      if (!isMultiline) {
        if (text.length <= 200) {
          // Short prompt (single line & <= 200 chars): direct H2
          heading = text;
        } else {
          // Overlong prompt (single line > 200 chars): truncate to 200 with ...
          heading = text.substring(0, 200) + '...';
          quoteBlock =
            `> **[${promptLabel}]**\n` +
            text
              .split('\n')
              .map((l) => (l.trim() ? `> ${l}` : '>'))
              .join('\n');
        }
      } else {
        // Multiline prompt: first line as H2, full text in quote block
        const lines = text.split('\n');
        let firstLine = lines[0].trim();
        if (firstLine.length > 200) {
          heading = firstLine.substring(0, 200) + '...';
        } else {
          // Clean up trailing colons on heading line to match standard outline style
          heading = firstLine.replace(/[:：]$/, '...');
        }
        quoteBlock =
          `> **[${promptLabel}]**\n` +
          lines.map((l) => (l.trim() ? `> ${l}` : '>')).join('\n');
      }

      // Attachments follow heading as blockquotes
      attachments.forEach((att) => {
        attachmentQuotes.push(`> ${att}`);
      });
    } else {
      if (attachments.length > 0) {
        // No text, only attachments: first attachment promotes to H2
        heading = attachments[0];
        for (let i = 1; i < attachments.length; i++) {
          attachmentQuotes.push(`> ${attachments[i]}`);
        }
      } else {
        heading = GemiBoost.I18n?.t('untitledPrompt', null, 'Untitled Prompt') || 'Untitled Prompt';
      }
    }

    const prefix = includeNumber ? `${turnIndex}. ` : '';
    const finalHeading = `## ${prefix}${heading}`;

    const parts = [finalHeading];
    if (attachmentQuotes.length > 0) {
      parts.push(attachmentQuotes.join('\n\n'));
    }
    if (quoteBlock) {
      parts.push(quoteBlock);
    }

    return parts.join('\n\n');
  },

  // Assemble full Markdown document with metadata and all turns
  assembleMarkdown: function (conversationData, settings = {}) {
    const { title, url, account, turns } = conversationData;

    const parts = [];

    // 1. Single Root Heading (H1)
    parts.push(`# ${title}\n`);

    // 2. Document Metadata (based on user settings)
    const metaLines = [];
    if (settings.includeAccount && account) {
      const accountLabel = GemiBoost.I18n?.t('accountInfo', null, 'Account') || 'Account';
      metaLines.push(`> **${accountLabel}:** ${account}`);
    }
    if (settings.includeLink && url) {
      const linkLabel = GemiBoost.I18n?.t('originalChatLink', null, 'Original Chat Link') || 'Original Chat Link';
      metaLines.push(`> **${linkLabel}:** [${url}](${url})`);
    }

    if (metaLines.length > 0) {
      parts.push(metaLines.join('\n'));
      parts.push('\n---\n');
    }

    // 3. Conversation Turns
    turns.forEach((turn) => {
      // User turn (H2)
      const userMarkdown = this.formatUserTurn(turn.turnIndex, turn.user, false, settings);
      parts.push(userMarkdown);

      // AI response (demoted to H3+)
      if (turn.model) {
        const demotedModel = GemiBoost.Markdown.demoteAIHeadings(turn.model);
        parts.push(demotedModel);
      } else {
        parts.push(GemiBoost.I18n?.t('emptyResponse', null, '*(No response)*') || '*(No response)*');
      }

      // Turn separator line
      parts.push('\n---\n');
    });

    return parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  },

  // Sanitize filename according to cross-platform and length constraints
  sanitizeFilename: function (title) {
    const defaultTitle =
      GemiBoost.I18n?.t('defaultConversationTitle', null, 'Untitled Conversation') || 'Untitled Conversation';

    let cleanTitle = (title || '').trim();
    if (!cleanTitle || cleanTitle.toLowerCase() === 'gemini' || cleanTitle === 'Gemini_Conversation') {
      cleanTitle = defaultTitle;
    }

    // 1. Cross-platform safe filtering: \ / : * ? " < > | and ASCII control characters (0-31, 127) -> _
    cleanTitle = cleanTitle.replace(new RegExp('[\\\\/:*?"<>|\\x00-\\x1f\\x7f]', 'g'), '_');

    // 2. Collapse consecutive underscores
    cleanTitle = cleanTitle.replace(/_+/g, '_');

    // 3. Border handling: strip leading and trailing dots and whitespace
    cleanTitle = cleanTitle.replace(/^[\s.]+|[\s.]+$/g, '');

    // 4. Max 100 characters truncation
    if (cleanTitle.length > 100) {
      cleanTitle = cleanTitle.substring(0, 100);
      cleanTitle = cleanTitle.replace(/^[\s.]+|[\s.]+$/g, '');
    }

    if (!cleanTitle) {
      cleanTitle = defaultTitle;
    }

    return `${cleanTitle}.md`;
  },

  // Backward-compatible alias for sanitizeFilename
  generateFilename: function (title) {
    return this.sanitizeFilename(title);
  },

  // Sanitize Obsidian folder path per segment while preserving nested slashes and spaces
  sanitizeFolderPath: function (rawFolder) {
    if (typeof rawFolder !== 'string') return '';
    const normalized = rawFolder.replace(/\\/g, '/');
    const segments = normalized
      .split('/')
      .map((seg) =>
        seg
          .replace(new RegExp('[:*?"<>|\\x00-\\x1f\\x7f]', 'g'), '_')
          .replace(/^[\s.]+|[\s.]+$/g, '')
      )
      .filter((seg) => seg && seg !== '.' && seg !== '..');
    return segments.join('/');
  },

  // Build obsidian:// URI with RFC 3986 %20 space encoding (avoids URLSearchParams '+' form encoding)
  buildObsidianUri: function (action, paramEntries = []) {
    const query = paramEntries
      .filter((entry) => Array.isArray(entry) && entry.length === 2 && entry[1] !== undefined && entry[1] !== null && entry[1] !== '')
      .map(([key, val]) => `${encodeURIComponent(String(key))}=${encodeURIComponent(String(val))}`)
      .join('&');
    return query ? `obsidian://${action}?${query}` : `obsidian://${action}`;
  },

  // Trigger client-side download for any Blob with configurable URL revocation delay
  triggerBlobDownload: function (blob, filename, revokeDelayMs = 60000) {
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';

    document.body.appendChild(a);
    a.click();

    setTimeout(() => {
      if (a.parentNode) {
        a.parentNode.removeChild(a);
      }
    }, 1000);

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, revokeDelayMs);
  },

  // Trigger client-side file download via dynamic Blob URL
  triggerDownload: function (content, filename) {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    this.triggerBlobDownload(blob, filename, 1000);
  },

  // Main entry point for exporting conversation directly to Obsidian
  exportToObsidian: async function (options = {}) {
    const isGuideWaiting = this.isWaitingPermission || Boolean(GemiBoost.UI?.isImagePermissionGuideWaiting?.());
    if (this.isExporting && !isGuideWaiting) return;
    if (isGuideWaiting) {
      this.cancelPendingPermissionWait();
    }

    const chatId = GemiBoost.Utils.getChatId();
    const accountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
    if (!chatId) {
      console.warn('[GemiBoost] Not on an active chat page.');
      return;
    }

    const runEpoch = ++this._exportEpoch;
    this.isExporting = true;
    this.isWaitingPermission = false;
    const uiStrings = GemiBoost.UI && GemiBoost.UI.getStrings ? GemiBoost.UI.getStrings() : null;
    const loadingMsg = uiStrings
      ? uiStrings.obsidianLoading
      : (GemiBoost.I18n?.t('obsidianLoading', null, 'Exporting to Obsidian...') || 'Exporting to Obsidian...');
    if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
      GemiBoost.UI.setObsidianButtonState('loading', loadingMsg);
    }

    try {
      // 1. Ensure conversation is fully loaded from top to bottom (or wait seamlessly if sync active)
      const isReady = await this.ensureFullHistoryLoaded('obsidian');
      if (!isReady) {
        if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }

      if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
        GemiBoost.UI.setObsidianButtonState('loading', loadingMsg);
      }

      // Load user export preferences (from popup switches and settings)
      const settings = await this.loadExportSettings();
      await this.prepareAccountForExport(settings);
      const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
      if (GemiBoost.Utils.getChatId() !== chatId || curScope !== accountScope) {
        if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }

      // 2. Extract conversation turns from live DOM (never collect ZIP assets for Obsidian URI export)
      const conversationData = this.extractConversationData(settings, null);
      if (!conversationData || conversationData.turns.length === 0) {
        console.warn('[GemiBoost] No conversation turns found to export to Obsidian.');
        if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }

      // 3. Assemble Markdown document
      const markdown = this.assembleMarkdown(conversationData, settings);

      // 4. Sanitize title and compute note path inside Obsidian
      const rawTitle = options.title !== undefined && options.title.trim() ? options.title : conversationData.title;
      const cleanTitle = this.sanitizeFilename(rawTitle).replace(/\.md$/i, '');
      const rawFolder = options.folder !== undefined ? String(options.folder) : (typeof settings.obsidianFolder === 'string' ? settings.obsidianFolder : 'Gemini');
      const folder = this.sanitizeFolderPath(rawFolder);
      const notePath = folder ? `${folder}/${cleanTitle}` : cleanTitle;

      // 5. Copy Markdown to clipboard (Official Obsidian 1.7.2+ clipboard-transit pattern)
      await this.writeToClipboard(markdown);

      // 6. Build official Obsidian URI scheme parameters with RFC 3986 encoding (%20 for spaces)
      const paramEntries = [
        ['file', notePath],
        ['clipboard', 'true']
      ];

      const targetVault = options.vault !== undefined ? options.vault : settings.obsidianVault;
      if (targetVault && targetVault.trim()) {
        paramEntries.push(['vault', targetVault.trim()]);
      }
      if (settings.obsidianSilent !== false) {
        paramEntries.push(['silent', 'true']);
      }

      const obsidianUri = this.buildObsidianUri('new', paramEntries);

      // 7. Trigger native URI dispatch
      this.triggerObsidianUri(obsidianUri);

      if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
        const successMsg =
          GemiBoost.I18n?.t('obsidianSuccessWithPath', [notePath], 'Exported to Obsidian ($1)') ||
          `Exported to Obsidian (${notePath})`;
        GemiBoost.UI.setObsidianButtonState('success', successMsg);
        if (GemiBoost.UI.scheduleButtonReset) {
          GemiBoost.UI.scheduleButtonReset('obsidian', GemiBoost.Config.TIMING.EXPORT_FEEDBACK_MS || 1200);
        } else {
          setTimeout(() => {
            GemiBoost.UI.setObsidianButtonState('idle');
          }, GemiBoost.Config.TIMING.EXPORT_FEEDBACK_MS || 1200);
        }
      }
    } catch (err) {
      console.error('[GemiBoost] Error during Obsidian export:', err);
      if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
        GemiBoost.UI.setObsidianButtonState('idle');
      }
    } finally {
      if (this._exportEpoch === runEpoch) {
        this.isExporting = false;
        this.isWaitingPermission = false;
        GemiBoost.Extractor?.clearPageAccountInfo?.();
      }
    }
  },

  // Safely write text to system clipboard with fallback
  writeToClipboard: async function (text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch (err) {
        console.warn('[GemiBoost] navigator.clipboard.writeText failed, falling back to textarea execCommand:', err);
      }
    }

    // Fallback using document.execCommand('copy')
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.setAttribute('readonly', '');
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const successful = document.execCommand('copy');
    document.body.removeChild(textarea);

    if (!successful) {
      throw new Error('Failed to copy Markdown content to clipboard.');
    }
  },

  // Trigger Obsidian URI dispatch via hidden link click
  triggerObsidianUri: function (uri) {
    const a = document.createElement('a');
    a.href = uri;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) {
        document.body.removeChild(a);
      }
    }, 150);
  }
};
