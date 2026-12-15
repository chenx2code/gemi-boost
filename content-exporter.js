// content-exporter.js
// Handles full conversation export orchestration, Markdown assembly, and browser download

window.GemiBoost = window.GemiBoost || {};

GemiBoost.Exporter = {
  isExporting: false,
  isWaitingPermission: false,
  _exportEpoch: 0,
  _activeAbortController: null,
  _activeTarget: null,

  // Check if an active export (not background waiting-for-permission) is running
  isCurrentlyExporting: function () {
    return this.isExporting && !this.isWaitingPermission;
  },

  // Check whether chat identity, Google account scope, or SPA route epoch changed
  _isRouteChanged: function (chatId, accountScope, startEpoch) {
    const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
    return (
      GemiBoost.Utils.getChatId() !== chatId ||
      curScope !== accountScope ||
      (GemiBoost.App && GemiBoost.App._routeEpoch !== startEpoch)
    );
  },

  // Reset the specified action button back to idle state
  _resetTargetButton: function (target) {
    if (!GemiBoost.UI) return;
    if (target === 'obsidian') {
      GemiBoost.UI.setObsidianButtonState?.('idle');
    } else if (target === 'markdown') {
      GemiBoost.UI.setExportButtonState?.('idle');
    }
  },

  // Cancel any open permission guide modal or waiting corner toast
  cancelPendingPermissionWait: function () {
    const activeTarget = this._activeTarget;
    this.isWaitingPermission = false;
    if (GemiBoost.UI && typeof GemiBoost.UI.cancelImagePermissionGuide === 'function') {
      GemiBoost.UI.cancelImagePermissionGuide('cancelled');
    }
    this._resetTargetButton(activeTarget || 'markdown');
  },

  // Immediately abort any active export (sync, asset download, or ZIP packaging)
  cancelActiveExport: function () {
    if (this.isWaitingPermission || GemiBoost.UI?.isImagePermissionGuideWaiting?.()) {
      this.cancelPendingPermissionWait();
    }
    if (!this.isExporting) {
      GemiBoost.UI?.hideExportProgressCard?.();
      GemiBoost.UI?.setToggleExportingState?.(false);
      return;
    }

    const activeTarget = this._activeTarget;
    const ctrl = this._activeAbortController;
    this._exportEpoch++;
    this._activeAbortController = null;
    this._activeTarget = null;
    this.isExporting = false;
    this.isWaitingPermission = false;

    if (ctrl) {
      try { ctrl.abort(); } catch (e) {}
    }
    if (GemiBoost.Sync?.isCurrentlySyncing?.()) {
      GemiBoost.Sync.abortSync();
    }
    GemiBoost.UI?.hideExportProgressCard?.();
    GemiBoost.UI?.setToggleExportingState?.(false);
    this._resetTargetButton(activeTarget || 'markdown');
    GemiBoost.Extractor?.clearPageAccountInfo?.();
  },

  // Main entry point for exporting conversation to Markdown
  exportToMarkdown: async function () {
    const isGuideWaiting = this.isWaitingPermission || Boolean(GemiBoost.UI?.isImagePermissionGuideWaiting?.());
    if (this.isExporting && !isGuideWaiting) {
      if (this._activeTarget === 'markdown') {
        this.cancelActiveExport();
      }
      return;
    }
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

    const isRouteChanged = () => this._isRouteChanged(chatId, accountScope, startEpoch);

    const runEpoch = ++this._exportEpoch;
    const abortCtrl = new AbortController();
    const isAborted = () => this._exportEpoch !== runEpoch || abortCtrl.signal.aborted || isRouteChanged();
    const exportStart = performance.now();
    this.isExporting = true;
    this.isWaitingPermission = false;
    this._activeAbortController = abortCtrl;
    this._activeTarget = 'markdown';
    if (GemiBoost.UI) {
      GemiBoost.UI.hideImagePermissionNotice?.();
      GemiBoost.UI.setToggleExportingState?.(true);
      const preparingTip = GemiBoost.I18n?.t('exportPreparing', null, 'Preparing Markdown download...') || 'Preparing Markdown download...';
      GemiBoost.UI.setExportButtonState('exporting', preparingTip);
    }

    try {
      // 1. Ensure conversation is fully loaded from top to bottom (or wait seamlessly if sync active)
      const syncStart = performance.now();
      const isReady = await this.ensureFullHistoryLoaded('markdown', { isCancelled: isAborted });
      const syncMs = Math.round(performance.now() - syncStart);
      if (!isReady || isAborted()) {
        if (this._exportEpoch === runEpoch && GemiBoost.UI) {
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
      if (isAborted()) {
        if (this._exportEpoch === runEpoch && GemiBoost.UI) {
          GemiBoost.UI.setExportButtonState('idle');
        }
        return;
      }
      await this.prepareAccountForExport(settings);
      if (isAborted()) {
        if (this._exportEpoch === runEpoch && GemiBoost.UI) {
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
      if (!conversationData || conversationData.turns.length === 0 || isAborted()) {
        if (!conversationData || conversationData.turns.length === 0) {
          console.warn('[GemiBoost] No conversation turns found to export.');
        }
        if (this._exportEpoch === runEpoch && GemiBoost.UI) {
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
        if (isAborted()) {
          if (this._exportEpoch === runEpoch && GemiBoost.UI) {
            GemiBoost.UI.setExportButtonState('idle');
          }
          return;
        }
        if (!hasPerm) {
          const permOutcome = await this.requestImagePermissionViaGuide({
            isRouteChanged,
            onMinimizeToToast: () => {
              if (this._exportEpoch !== runEpoch || abortCtrl.signal.aborted) return;
              this.isWaitingPermission = true;
              if (GemiBoost.UI) {
                GemiBoost.UI.hideExportProgressCard?.();
                GemiBoost.UI.setToggleExportingState?.(false);
                GemiBoost.UI.setExportButtonState('idle');
              }
            }
          });
          this.isWaitingPermission = false;
          if (permOutcome === 'cancelled' || isAborted()) {
            if (this._exportEpoch === runEpoch && GemiBoost.UI) {
              GemiBoost.UI.setExportButtonState('idle');
            }
            return;
          }
          if (GemiBoost.UI) {
            GemiBoost.UI.setToggleExportingState?.(true);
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
          signal: abortCtrl.signal,
          shouldAbort: isAborted,
          onProgress: (done, total, downloadedBytes = 0) => {
            if (isAborted()) return;
            if (GemiBoost.UI) {
              const mbText = `${((Number(downloadedBytes) || 0) / (1024 * 1024)).toFixed(1)} MB`;
              const progressTip =
                GemiBoost.I18n?.t(
                  'exportDownloadingAssets',
                  [String(done), String(total), mbText],
                  'Downloading assets ($1/$2 · $3)...'
                ) || `Downloading assets (${done}/${total} · ${mbText})...`;
              GemiBoost.UI.setExportButtonState('exporting', progressTip);
              GemiBoost.UI.updateExportProgress?.({
                text: progressTip,
                done,
                total,
                indeterminate: false
              });
            }
          }
        });

        if (bundleRes.aborted || isAborted()) {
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
          if (isAborted()) return;
          if (GemiBoost.UI?.updateExportProgress) {
            const packingTip =
              GemiBoost.I18n?.t('exportPackingZip', null, 'Building ZIP archive…') || 'Building ZIP archive…';
            GemiBoost.UI.updateExportProgress({ text: packingTip, indeterminate: true });
          }
          assetCount = bundleRes.zipEntries.length;
          const rawBase = mdFilename.replace(/\.md$/i, '');
          const zipRootDir =
            (GemiBoost.Zip?.sanitizeSegment && GemiBoost.Zip.sanitizeSegment(rawBase, 80)) ||
            'Conversation';
          const zipFilename = `${zipRootDir}.zip`;
          const zipStart = performance.now();
          const zipBlob = GemiBoost.Zip.build([
            { path: `${zipRootDir}/${mdFilename}`, data: markdown },
            ...bundleRes.zipEntries.map((entry) => ({
              ...entry,
              path: `${zipRootDir}/${entry.path}`
            }))
          ]);
          zipBuildMs = Math.round(performance.now() - zipStart);
          if (isAborted()) {
            if (this._exportEpoch === runEpoch && GemiBoost.UI) {
              GemiBoost.UI.setExportButtonState('idle');
            }
            return;
          }
          totalBytes = zipBlob.size;
          this.triggerBlobDownload(zipBlob, zipFilename, 60000);
          downloadedFilename = zipFilename;
        } else {
          if (isAborted()) return;
          totalBytes = new Blob([markdown]).size;
          this.triggerDownload(markdown, mdFilename);
        }
      } else {
        if (isAborted()) return;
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

      if (GemiBoost.UI && this._exportEpoch === runEpoch) {
        GemiBoost.UI.hideExportProgressCard?.();
        GemiBoost.UI.setToggleExportingState?.(false);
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
      if (this._exportEpoch === runEpoch) {
        console.error('[GemiBoost] Error during Markdown export:', err);
        if (GemiBoost.UI) {
          GemiBoost.UI.setExportButtonState('idle');
        }
      }
    } finally {
      if (this._exportEpoch === runEpoch) {
        this.isExporting = false;
        this.isWaitingPermission = false;
        if (this._activeAbortController === abortCtrl) {
          this._activeAbortController = null;
        }
        if (this._activeTarget === 'markdown') {
          this._activeTarget = null;
        }
        GemiBoost.UI?.hideExportProgressCard?.();
        GemiBoost.UI?.setToggleExportingState?.(false);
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
  ensureFullHistoryLoaded: function (target = 'markdown', options = {}) {
    const { isCancelled = null } = options;
    const checkCancelled = () => typeof isCancelled === 'function' && isCancelled();

    return new Promise((resolve) => {
      if (checkCancelled()) return resolve(false);
      GemiBoost.App?._syncRouteIfChanged?.();
      if (GemiBoost.App?.isDomStaleFromPreviousRoute?.() || checkCancelled()) {
        return resolve(false);
      }

      const scroller = GemiBoost.Utils.getChatScrollContainer();
      if (!scroller) {
        return resolve(true);
      }

      // Helper to update only the triggering button's state to prevent cross-contamination
      const updateSyncUI = (count) => {
        if (!GemiBoost.UI || checkCancelled()) return;
        const msg = count
          ? (GemiBoost.I18n?.t('exportSyncProgress', [String(count)], 'Loading earlier history ($1 loaded)...') || `Loading earlier history (${count} loaded)...`)
          : (target === 'obsidian'
              ? (GemiBoost.I18n?.t('obsidianSyncing', null, 'Syncing earlier history for Obsidian...') || 'Syncing earlier history for Obsidian...')
              : (GemiBoost.I18n?.t('exportSyncing', null, 'Syncing earlier history before download...') || 'Syncing earlier history before download...'));
        if (target === 'obsidian') {
          if (GemiBoost.UI.setObsidianButtonState) {
            GemiBoost.UI.setObsidianButtonState('syncing', msg);
          }
          if (GemiBoost.UI.updateExportProgress) {
            GemiBoost.UI.updateExportProgress({ text: msg, indeterminate: true, target: 'obsidian' });
          }
        } else {
          if (GemiBoost.UI.setExportButtonState) {
            GemiBoost.UI.setExportButtonState('syncing', msg);
          }
          if (GemiBoost.UI.updateExportProgress) {
            GemiBoost.UI.updateExportProgress({ text: msg, indeterminate: true });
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
          if (checkCancelled() || (outcome && outcome.status === 'aborted')) {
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
        if (checkCancelled()) {
          return resolve(false);
        }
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
            if (checkCancelled()) return;
            const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
            if (GemiBoost.Utils.getChatId() === chatId && curScope === accountScope) {
              updateSyncUI(count);
            }
          },
          onComplete: (fullItems, meta = {}) => {
            if (checkCancelled()) {
              return resolve(false);
            }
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
          if (checkCancelled()) {
            return resolve(false);
          }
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
  extractUserTurn: function (promptEl, options) {
    return GemiBoost.Extractor.extractUserTurn(promptEl, options);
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
    const items = Array.isArray(userTurnData?.attachmentItems)
      ? userTurnData.attachmentItems
      : attachments.map((label) => ({ label, placeholder: '', kind: 'text', isAsset: false }));
    const renderAttachmentBlock = (item) => (item && item.placeholder ? item.placeholder : `> ${item.label}`);

    const shouldIncludeNumber = options.includePromptNumber !== undefined
      ? !!options.includePromptNumber
      : (GemiBoost.Config?.SETTINGS?.DEFAULTS?.includePromptNumber ?? true);
    const includeNumber = shouldIncludeNumber && !!turnIndex;

    const promptLabel = includeNumber
      ? (GemiBoost.I18n?.t('promptLabelNumbered', [String(turnIndex)], 'User Prompt #$1') || `User Prompt #${turnIndex}`)
      : (GemiBoost.I18n?.t('promptLabel', null, 'User Prompt') || 'User Prompt');
    let heading = '';
    let quoteBlock = '';
    const attachmentBlocks = [];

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

      // Render attachment placeholders unwrapped so blockquotes and media blocks format cleanly
      items.forEach((item) => {
        attachmentBlocks.push(renderAttachmentBlock(item));
      });
    } else {
      if (items.length > 0) {
        // No text, only attachments: keep readable text in H2 and embed placeholder block below if bundled
        heading = items[0].label;
        if (items[0].placeholder) {
          attachmentBlocks.push(items[0].placeholder);
        }
        for (let i = 1; i < items.length; i++) {
          attachmentBlocks.push(renderAttachmentBlock(items[i]));
        }
      } else {
        heading = GemiBoost.I18n?.t('untitledPrompt', null, 'Untitled Prompt') || 'Untitled Prompt';
      }
    }

    const prefix = includeNumber ? `${turnIndex}. ` : '';
    const finalHeading = `## ${prefix}${heading}`;

    const parts = [finalHeading];
    if (attachmentBlocks.length > 0) {
      parts.push(attachmentBlocks.join('\n\n'));
    }
    if (quoteBlock) {
      parts.push(quoteBlock);
    }

    return parts.join('\n\n');
  },

  // Format a Date into local YYYY-MM-DD for YAML Frontmatter
  _formatLocalDate: function (dateInput) {
    const d = dateInput instanceof Date && !Number.isNaN(dateInput.getTime()) ? dateInput : new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  },

  // Assemble full Markdown document with metadata and all turns
  assembleMarkdown: function (conversationData, settings = {}) {
    const { title, url, account, turns } = conversationData;

    const parts = [];

    if (settings.forObsidian) {
      // YAML Frontmatter for Obsidian Properties (JSON.stringify prevents breaking on quotes/backslashes/newlines)
      const fmLines = [
        '---',
        `title: ${JSON.stringify(String(title || ''))}`
      ];
      if (settings.includeLink && url) {
        fmLines.push(`source: ${JSON.stringify(String(url))}`);
      }
      if (settings.includeAccount && account) {
        fmLines.push(`account: ${JSON.stringify(String(account))}`);
      }
      if (settings.chatId) {
        fmLines.push(`chat_id: ${JSON.stringify(String(settings.chatId))}`);
      }
      fmLines.push(`exported_at: ${JSON.stringify(this._formatLocalDate(conversationData.exportedAt))}`);
      fmLines.push('tags:');
      fmLines.push('  - gemini');
      fmLines.push('---');
      parts.push(fmLines.join('\n'));
    } else {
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

  // Compute collision-safe Obsidian note base name capped at 85 chars so " (N)" suffixes never truncate in normalizeAssetDir
  getObsidianNoteBase: function (rawTitle) {
    const baseFromSanitize = this.sanitizeFilename(rawTitle).replace(/\.md$/i, '');
    const truncated = baseFromSanitize.slice(0, 85).replace(/^[\s.]+|[\s.]+$/g, '');
    let clean = GemiBoost.Zip?.sanitizeSegment
      ? GemiBoost.Zip.sanitizeSegment(truncated, 85)
      : truncated;
    if (!clean) {
      clean = GemiBoost.I18n?.t('defaultConversationTitle', null, 'Untitled Conversation') || 'Untitled Conversation';
    }
    return clean;
  },

  // Extract chat_id (or fallback chat ID from source URL) strictly from leading YAML Frontmatter
  parseFrontmatterChatId: function (headText) {
    if (typeof headText !== 'string' || !headText) return '';
    const fmMatch = headText.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!fmMatch) return '';
    const fmBody = fmMatch[1];

    const parseYamlScalar = (raw) => {
      const trimmed = raw.trim();
      if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
        try {
          return String(JSON.parse(trimmed)).trim();
        } catch (e) {}
      }
      return trimmed.replace(/^['"]|['"]$/g, '').trim();
    };

    const chatIdMatch = fmBody.match(/^chat_id:[ \t]*(.+)$/m);
    if (chatIdMatch) {
      return parseYamlScalar(chatIdMatch[1]);
    }
    const sourceMatch = fmBody.match(/^source:[ \t]*(.+)$/m);
    if (sourceMatch && GemiBoost.Utils?.getChatId) {
      const src = parseYamlScalar(sourceMatch[1]);
      return GemiBoost.Utils.getChatId(src) || '';
    }
    return '';
  },

  // Read-only probe for modal preview: never creates folders or writes files
  probeObsidianNoteConflict: async function (dirHandle, folder, rawTitle, chatId) {
    if (!dirHandle) return { status: 'none' };
    const cleanFolder = this.sanitizeFolderPath(folder);
    const safeNoteBase = this.getObsidianNoteBase(rawTitle);

    let targetDir = dirHandle;
    const segments = String(cleanFolder || '').split('/').filter(Boolean);
    for (const seg of segments) {
      try {
        targetDir = await targetDir.getDirectoryHandle(seg, { create: false });
      } catch (err) {
        if (err && err.name === 'NotFoundError') {
          return { status: 'none', safeNoteBase };
        }
        throw err;
      }
    }

    let hasBaseCollision = false;
    let sameChatBase = null;
    let firstFreeBase = null;

    for (let attempt = 1; attempt <= 999; attempt++) {
      const candidate = attempt === 1 ? safeNoteBase : `${safeNoteBase} (${attempt})`;
      let fileHandle = null;
      try {
        fileHandle = await targetDir.getFileHandle(`${candidate}.md`, { create: false });
      } catch (err) {
        if (err && err.name === 'NotFoundError') {
          firstFreeBase = candidate;
          break;
        }
        throw err;
      }

      if (attempt === 1) hasBaseCollision = true;
      const file = await fileHandle.getFile();
      const headText = await file.slice(0, 2048).text();
      const existingChatId = this.parseFrontmatterChatId(headText);
      if (chatId && existingChatId && existingChatId === chatId) {
        sameChatBase = candidate;
        break;
      }
    }

    if (sameChatBase) {
      return {
        status: 'same_chat',
        matchedFilename: `${sameChatBase}.md`,
        safeNoteBase
      };
    }
    if (hasBaseCollision) {
      return {
        status: 'name_collision',
        existingFilename: `${safeNoteBase}.md`,
        copyFilename: `${firstFreeBase || `${safeNoteBase} (${Date.now()})`}.md`,
        safeNoteBase
      };
    }
    return { status: 'none', safeNoteBase };
  },

  // Probe vault folder before resolving assets so finalNoteBase matches both <Note>.md and assets/<Note>/
  resolveUniqueObsidianNoteBase: async function (dirHandle, folder, safeNoteBase, chatId, duplicatePolicy = 'overwrite') {
    let targetDir = dirHandle;
    const segments = String(folder || '').split('/').filter(Boolean);
    for (const seg of segments) {
      try {
        targetDir = await targetDir.getDirectoryHandle(seg, { create: false });
      } catch (err) {
        if (err && err.name === 'NotFoundError') {
          return { finalNoteBase: safeNoteBase, isUpdate: false };
        }
        throw err;
      }
    }

    for (let attempt = 1; attempt <= 999; attempt++) {
      const candidate = attempt === 1 ? safeNoteBase : `${safeNoteBase} (${attempt})`;
      let fileHandle = null;
      try {
        fileHandle = await targetDir.getFileHandle(`${candidate}.md`, { create: false });
      } catch (err) {
        if (err && err.name === 'NotFoundError') {
          return { finalNoteBase: candidate, isUpdate: false };
        }
        throw err;
      }

      const file = await fileHandle.getFile();
      const headText = await file.slice(0, 2048).text();
      const existingChatId = this.parseFrontmatterChatId(headText);
      if (chatId && existingChatId && existingChatId === chatId) {
        if (duplicatePolicy !== 'copy') {
          return { finalNoteBase: candidate, isUpdate: true };
        }
      }
    }
    return { finalNoteBase: `${safeNoteBase} (${Date.now()})`, isUpdate: false };
  },

  // Write assets first and the Markdown note last so Obsidian never indexes dangling links mid-write
  writeObsidianBundleToVault: async function (dirHandle, folder, finalNoteBase, markdown, zipEntries) {
    const ensureSubdir = async (root, relPath) => {
      let cur = root;
      const parts = String(relPath || '').split('/').filter(Boolean);
      for (const seg of parts) {
        cur = await cur.getDirectoryHandle(seg, { create: true });
      }
      return cur;
    };

    const targetDir = await ensureSubdir(dirHandle, folder);

    if (Array.isArray(zipEntries) && zipEntries.length > 0) {
      for (const entry of zipEntries) {
        const cleanPath = String(entry.path || '').replace(/^\/+/, '');
        const slashIdx = cleanPath.lastIndexOf('/');
        const relDir = slashIdx > 0 ? cleanPath.slice(0, slashIdx) : '';
        const fileName = slashIdx >= 0 ? cleanPath.slice(slashIdx + 1) : cleanPath;
        if (!fileName) continue;
        const parentDir = relDir ? await ensureSubdir(targetDir, relDir) : targetDir;
        const assetHandle = await parentDir.getFileHandle(fileName, { create: true });
        const writable = await assetHandle.createWritable();
        try {
          await writable.write(entry.data);
          await writable.close();
        } catch (writeErr) {
          try { await writable.abort(); } catch (e) {}
          throw writeErr;
        }
      }
    }

    const noteHandle = await targetDir.getFileHandle(`${finalNoteBase}.md`, { create: true });
    const noteWritable = await noteHandle.createWritable();
    try {
      await noteWritable.write(markdown);
      await noteWritable.close();
    } catch (writeErr) {
      try { await noteWritable.abort(); } catch (e) {}
      throw writeErr;
    }
  },

  // Main entry point for exporting conversation directly to Obsidian
  exportToObsidian: async function (options = {}) {
    const isGuideWaiting = this.isWaitingPermission || Boolean(GemiBoost.UI?.isImagePermissionGuideWaiting?.());
    if (this.isExporting && !isGuideWaiting) {
      if (this._activeTarget === 'obsidian') {
        this.cancelActiveExport();
      }
      return;
    }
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

    const isRouteChanged = () => this._isRouteChanged(chatId, accountScope, startEpoch);

    const runEpoch = ++this._exportEpoch;
    const abortCtrl = new AbortController();
    const isAborted = () => this._exportEpoch !== runEpoch || abortCtrl.signal.aborted || isRouteChanged();
    this.isExporting = true;
    this.isWaitingPermission = false;
    this._activeAbortController = abortCtrl;
    this._activeTarget = 'obsidian';
    const uiStrings = GemiBoost.UI && GemiBoost.UI.getStrings ? GemiBoost.UI.getStrings() : null;
    const loadingMsg = uiStrings
      ? uiStrings.obsidianLoading
      : (GemiBoost.I18n?.t('obsidianLoading', null, 'Exporting to Obsidian...') || 'Exporting to Obsidian...');
    if (GemiBoost.UI) {
      GemiBoost.UI.hideImagePermissionNotice?.();
      GemiBoost.UI.setToggleExportingState?.(true);
      if (GemiBoost.UI.setObsidianButtonState) {
        GemiBoost.UI.setObsidianButtonState('loading', loadingMsg);
      }
      GemiBoost.UI.updateExportProgress?.({ text: loadingMsg, indeterminate: true, target: 'obsidian' });
    }

    try {
      // 1. Ensure conversation is fully loaded from top to bottom (or wait seamlessly if sync active)
      const isReady = await this.ensureFullHistoryLoaded('obsidian', { isCancelled: isAborted });
      if (!isReady || isAborted()) {
        if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }

      if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
        GemiBoost.UI.setObsidianButtonState('loading', loadingMsg);
      }

      // Load user export preferences (from popup switches and settings)
      const settings = await this.loadExportSettings();
      if (isAborted()) {
        if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }
      await this.prepareAccountForExport(settings);
      if (isAborted()) {
        if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }

      const useBundleAssets = options.forceZipOnce
        ? true
        : (options.bundleAssets !== undefined ? !!options.bundleAssets : !!settings.obsidianBundleAssets);
      let useZipFallback = options.forceZipOnce || options.unsupportedDirectWrite
        ? true
        : (options.zipFallback !== undefined ? !!options.zipFallback : !!settings.obsidianZipFallback);
      // Use Direct Vault Write for both plain-text and bundled exports when a valid handle is available and ZIP fallback is inactive
      let vaultHandle = !useZipFallback ? (options.vaultHandle || null) : null;
      if (useBundleAssets && !vaultHandle) {
        useZipFallback = true;
      }
      const clearInvalidVaultBindingIfNeeded = async (errName) => {
        if (errName !== 'NotFoundError' && errName !== 'NotAllowedError') return;
        const isIncognito = typeof chrome !== 'undefined' && Boolean(chrome.extension?.inIncognitoContext);
        try {
          await GemiBoost.Storage?.ObsidianVault?.clearHandle?.();
        } catch (e) {}
        if (!isIncognito && GemiBoost.Storage?.saveExportSettings && settings) {
          await new Promise((resolve) => {
            GemiBoost.Storage.saveExportSettings({ ...settings, obsidianVaultDirName: '' }, resolve);
          });
        }
      };
      const shouldCollectAssets = useBundleAssets && Boolean(GemiBoost.Assets && GemiBoost.Zip);
      const assetCollector = shouldCollectAssets ? GemiBoost.Assets.createCollector() : null;

      // 2. Extract conversation turns from live DOM
      const conversationData = this.extractConversationData(settings, assetCollector);
      if (!conversationData || conversationData.turns.length === 0 || isAborted()) {
        if (!conversationData || conversationData.turns.length === 0) {
          console.warn('[GemiBoost] No conversation turns found to export to Obsidian.');
        }
        if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }

      // 3. Inject effective title before assembling YAML Frontmatter and resolve collision-safe note base
      const rawTitle = options.title !== undefined && String(options.title).trim()
        ? String(options.title).trim()
        : conversationData.title;
      const effectiveConversationData = {
        ...conversationData,
        title: rawTitle
      };
      const rawFolder = options.folder !== undefined
        ? String(options.folder)
        : (typeof settings.obsidianFolder === 'string' ? settings.obsidianFolder : 'Gemini');
      const folder = this.sanitizeFolderPath(rawFolder);
      const safeNoteBase = this.getObsidianNoteBase(rawTitle);

      const duplicatePolicy =
        options.duplicatePolicy === 'copy'
          ? 'copy'
          : options.duplicatePolicy === 'overwrite'
            ? 'overwrite'
            : (settings.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite');

      let finalNoteBase = safeNoteBase;
      let isUpdate = false;
      if (vaultHandle) {
        try {
          const resolved = await this.resolveUniqueObsidianNoteBase(
            vaultHandle,
            folder,
            safeNoteBase,
            chatId,
            duplicatePolicy
          );
          finalNoteBase = resolved.finalNoteBase;
          isUpdate = !!resolved.isUpdate;
        } catch (fsErr) {
          if (isAborted()) {
            if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
              GemiBoost.UI.setObsidianButtonState('idle');
            }
            return;
          }
          const name = fsErr && fsErr.name;
          if (!useBundleAssets) {
            // Never trigger ZIP fallback in plain-text mode: clear invalid binding if needed and fall back to 6C URI export
            await clearInvalidVaultBindingIfNeeded(name);
            vaultHandle = null;
            finalNoteBase = safeNoteBase;
            isUpdate = false;
          } else {
            if (name === 'NotFoundError') {
              await this._handleVaultWriteFailure(settings, { title: rawTitle, folder }, { reason: 'not_found', clearBinding: true });
            } else if (name === 'NotAllowedError') {
              await this._handleVaultWriteFailure(settings, { title: rawTitle, folder }, { reason: 'not_allowed', clearBinding: true });
            } else if (name === 'SecurityError') {
              await this._handleVaultWriteFailure(settings, { title: rawTitle, folder }, { reason: 'security', clearBinding: false });
            } else {
              console.error('[GemiBoost] Obsidian vault write error:', fsErr);
              await this._handleVaultWriteFailure(settings, { title: rawTitle, folder }, { reason: 'unknown', clearBinding: false });
            }
            if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
              GemiBoost.UI.setObsidianButtonState('idle');
            }
            return;
          }
        }
        if (isAborted()) {
          if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
            GemiBoost.UI.setObsidianButtonState('idle');
          }
          return;
        }
      }

      const mdFilename = `${finalNoteBase}.md`;
      let markdown = this.assembleMarkdown(effectiveConversationData, {
        ...settings,
        forObsidian: true,
        chatId
      });
      let zipEntries = [];

      // 4. Pre-flight host permission check when Google images are queued for bundling
      if (assetCollector && this.hasGoogleImagesInTasks(assetCollector, markdown)) {
        const hasPerm = await this.checkAssetPermissions();
        if (isAborted()) {
          if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
            GemiBoost.UI.setObsidianButtonState('idle');
          }
          return;
        }
        if (!hasPerm) {
          const permOutcome = await this.requestImagePermissionViaGuide({
            isRouteChanged,
            onMinimizeToToast: () => {
              if (this._exportEpoch !== runEpoch || abortCtrl.signal.aborted) return;
              this.isWaitingPermission = true;
              if (GemiBoost.UI) {
                GemiBoost.UI.hideExportProgressCard?.();
                GemiBoost.UI.setToggleExportingState?.(false);
                GemiBoost.UI.setObsidianButtonState?.('idle');
              }
            }
          });
          this.isWaitingPermission = false;
          if (permOutcome === 'cancelled' || isAborted()) {
            if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
              GemiBoost.UI.setObsidianButtonState('idle');
            }
            return;
          }
          if (GemiBoost.UI) {
            GemiBoost.UI.setToggleExportingState?.(true);
            GemiBoost.UI.setObsidianButtonState?.('loading', loadingMsg);
            GemiBoost.UI.updateExportProgress?.({ text: loadingMsg, indeterminate: true, target: 'obsidian' });
          }
        }
      }

      // 5. Resolve non-text assets using Obsidian embeds and pre-resolved assets/<finalNoteBase> directory
      if (assetCollector && assetCollector.tasks.length > 0) {
        const bundleRes = await GemiBoost.Assets.resolveAll(assetCollector, {
          chatId,
          accountScope,
          routeEpoch: startEpoch,
          markdown,
          mdFilename,
          assetDir: `assets/${finalNoteBase}`,
          profile: 'obsidian',
          signal: abortCtrl.signal,
          shouldAbort: isAborted,
          onProgress: (done, total, downloadedBytes = 0) => {
            if (isAborted()) return;
            if (GemiBoost.UI) {
              const mbText = `${((Number(downloadedBytes) || 0) / (1024 * 1024)).toFixed(1)} MB`;
              const progressTip =
                GemiBoost.I18n?.t(
                  'exportDownloadingAssets',
                  [String(done), String(total), mbText],
                  'Downloading assets ($1/$2 · $3)...'
                ) || `Downloading assets (${done}/${total} · ${mbText})...`;
              GemiBoost.UI.setObsidianButtonState?.('loading', progressTip);
              GemiBoost.UI.updateExportProgress?.({
                text: progressTip,
                done,
                total,
                indeterminate: false,
                target: 'obsidian'
              });
            }
          }
        });

        if (bundleRes.aborted || isAborted()) {
          if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
            GemiBoost.UI.setObsidianButtonState('idle');
          }
          return;
        }

        markdown = bundleRes.markdown;
        zipEntries = Array.isArray(bundleRes.zipEntries) ? bundleRes.zipEntries : [];

        if (bundleRes.permissionSkippedCount > 0 && GemiBoost.UI?.showImagePermissionNotice) {
          GemiBoost.UI.showImagePermissionNotice(bundleRes.permissionSkippedCount);
        }
      }

      if (isAborted()) {
        if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }

      const notePath = folder ? `${folder}/${finalNoteBase}` : finalNoteBase;

      // 6A. Direct Vault Write mode
      if (vaultHandle) {
        try {
          await this.writeObsidianBundleToVault(vaultHandle, folder, finalNoteBase, markdown, zipEntries);

          if (GemiBoost.UI && this._exportEpoch === runEpoch) {
            GemiBoost.UI.hideExportProgressCard?.();
            GemiBoost.UI.setToggleExportingState?.(false);
            const pathLabel = folder ? `${vaultHandle.name}/${folder}` : vaultHandle.name;
            const openUri = this.buildObsidianUri('open', [
              ['vault', vaultHandle.name],
              ['file', notePath]
            ]);
            GemiBoost.UI.showObsidianSavedToast?.({
              pathLabel,
              isUpdate,
              onOpen: () => this.triggerObsidianUri(openUri)
            });
            if (GemiBoost.UI.setObsidianButtonState) {
              const successMsg =
                GemiBoost.I18n?.t('obsidianSuccessWithPath', [notePath], 'Exported to Obsidian ($1)') ||
                `Exported to Obsidian (${notePath})`;
              GemiBoost.UI.setObsidianButtonState('success', successMsg);
              GemiBoost.UI.scheduleButtonReset?.('obsidian', GemiBoost.Config.TIMING.EXPORT_FEEDBACK_MS || 1200);
            }
          }
          return;
        } catch (writeErr) {
          if (isAborted()) {
            if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
              GemiBoost.UI.setObsidianButtonState('idle');
            }
            return;
          }
          const name = writeErr && writeErr.name;
          if (!useBundleAssets) {
            // Never trigger ZIP fallback in plain-text mode: clear invalid binding if needed and fall through to 6C URI export
            await clearInvalidVaultBindingIfNeeded(name);
            vaultHandle = null;
          } else {
            if (name === 'NotFoundError') {
              await this._handleVaultWriteFailure(settings, { title: rawTitle, folder }, { reason: 'not_found', clearBinding: true });
            } else if (name === 'NotAllowedError') {
              await this._handleVaultWriteFailure(settings, { title: rawTitle, folder }, { reason: 'not_allowed', clearBinding: true });
            } else if (name === 'SecurityError') {
              await this._handleVaultWriteFailure(settings, { title: rawTitle, folder }, { reason: 'security', clearBinding: false });
            } else {
              console.error('[GemiBoost] Obsidian vault write error:', writeErr);
              await this._handleVaultWriteFailure(settings, { title: rawTitle, folder }, { reason: 'unknown', clearBinding: false });
            }
            if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
              GemiBoost.UI.setObsidianButtonState('idle');
            }
            return;
          }
        }
      }

      // 6B. Obsidian ZIP fallback mode (flat structure without outer wrapper folder) when attachments exist
      if (useBundleAssets && useZipFallback && zipEntries.length > 0) {
        if (GemiBoost.UI?.updateExportProgress) {
          const packingTip =
            GemiBoost.I18n?.t('exportPackingZip', null, 'Building ZIP archive…') || 'Building ZIP archive…';
          GemiBoost.UI.updateExportProgress({ text: packingTip, indeterminate: true, target: 'obsidian' });
        }
        const zipFilename = `${finalNoteBase}.zip`;
        const zipBlob = GemiBoost.Zip.build([
          { path: mdFilename, data: markdown },
          ...zipEntries
        ]);
        if (isAborted()) {
          if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
            GemiBoost.UI.setObsidianButtonState('idle');
          }
          return;
        }
        this.triggerBlobDownload(zipBlob, zipFilename, 60000);

        if (GemiBoost.UI && this._exportEpoch === runEpoch) {
          GemiBoost.UI.hideExportProgressCard?.();
          GemiBoost.UI.setToggleExportingState?.(false);
          if (options.unsupportedDirectWrite) {
            GemiBoost.UI.showObsidianUnsupportedZipToast?.();
          }
          if (GemiBoost.UI.setObsidianButtonState) {
            const successMsg =
              GemiBoost.I18n?.t('obsidianSuccessWithPath', [zipFilename], 'Exported to Obsidian ($1)') ||
              `Exported to Obsidian (${zipFilename})`;
            GemiBoost.UI.setObsidianButtonState('success', successMsg);
            GemiBoost.UI.scheduleButtonReset?.('obsidian', GemiBoost.Config.TIMING.EXPORT_FEEDBACK_MS || 1200);
          }
        }
        return;
      }

      // 6C. Plain-text Obsidian URI mode (also used when attachment mode has 0 downloadable assets)
      await this.writeToClipboard(markdown);
      if (isAborted()) {
        if (this._exportEpoch === runEpoch && GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
        return;
      }

      const paramEntries = [
        ['file', notePath],
        ['clipboard', 'true']
      ];

      if (!useBundleAssets) {
        const targetVault = options.vault !== undefined ? options.vault : settings.obsidianVault;
        if (targetVault && targetVault.trim()) {
          paramEntries.push(['vault', targetVault.trim()]);
        }
      }
      if (settings.obsidianSilent !== false) {
        paramEntries.push(['silent', 'true']);
      }

      const obsidianUri = this.buildObsidianUri('new', paramEntries);

      if (isAborted()) return;
      this.triggerObsidianUri(obsidianUri);

      if (GemiBoost.UI && this._exportEpoch === runEpoch) {
        GemiBoost.UI.hideExportProgressCard?.();
        GemiBoost.UI.setToggleExportingState?.(false);
        if (GemiBoost.UI.setObsidianButtonState) {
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
      }
    } catch (err) {
      if (this._exportEpoch === runEpoch) {
        console.error('[GemiBoost] Error during Obsidian export:', err);
        if (GemiBoost.UI && GemiBoost.UI.setObsidianButtonState) {
          GemiBoost.UI.setObsidianButtonState('idle');
        }
      }
    } finally {
      if (this._exportEpoch === runEpoch) {
        this.isExporting = false;
        this.isWaitingPermission = false;
        if (this._activeAbortController === abortCtrl) {
          this._activeAbortController = null;
        }
        if (this._activeTarget === 'obsidian') {
          this._activeTarget = null;
        }
        GemiBoost.UI?.hideExportProgressCard?.();
        GemiBoost.UI?.setToggleExportingState?.(false);
        GemiBoost.Extractor?.clearPageAccountInfo?.();
      }
    }
  },

  // Handle vault write failure: clear handle/dir name only when binding is genuinely invalid, then offer ZIP fallback
  _handleVaultWriteFailure: async function (
    settings,
    exportContext = {},
    { reason = 'unknown', clearBinding = false } = {}
  ) {
    const isIncognito = typeof chrome !== 'undefined' && Boolean(chrome.extension?.inIncognitoContext);
    if (clearBinding) {
      try {
        await GemiBoost.Storage?.ObsidianVault?.clearHandle?.();
      } catch (e) {}
      if (!isIncognito && GemiBoost.Storage?.saveExportSettings && settings) {
        await new Promise((resolve) => {
          GemiBoost.Storage.saveExportSettings({ ...settings, obsidianVaultDirName: '' }, resolve);
        });
      }
    }

    GemiBoost.UI?.showObsidianFallbackToast?.({
      reason,
      onZipOnce: () => {
        this.exportToObsidian({
          title: exportContext.title,
          folder: exportContext.folder,
          bundleAssets: true,
          zipFallback: true,
          forceZipOnce: true
        });
      },
      onAlwaysZip: async () => {
        const latestSettings = (await this.loadExportSettings?.()) || settings || {};
        const nextSettings = { ...latestSettings, obsidianBundleAssets: true, obsidianZipFallback: true };
        if (clearBinding && !isIncognito) {
          nextSettings.obsidianVaultDirName = '';
        }
        if (GemiBoost.Storage?.saveExportSettings) {
          GemiBoost.Storage.saveExportSettings(nextSettings, () => {
            this.exportToObsidian({
              title: exportContext.title,
              folder: exportContext.folder,
              bundleAssets: true,
              zipFallback: true
            });
          });
        } else {
          this.exportToObsidian({
            title: exportContext.title,
            folder: exportContext.folder,
            bundleAssets: true,
            zipFallback: true
          });
        }
      }
    });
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
