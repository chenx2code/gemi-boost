// content.js
// Main entry point and coordinator for GemiBoost

window.GemiBoost = window.GemiBoost || {};

GemiBoost.App = {
  isCatalogOpen: false,
  currentUrl: location.href,
  cachedChatData: null,
  lastQueryCount: 0,
  lastSignature: '',
  initAttempts: 0,
  _metadataUpdateTimer: null,
  _mountRetryTimer: null,
  _lastStableItems: null,
  _lastDomTurnCount: 0,
  _pendingEdit: null,
  _routeEpoch: 0,
  _lastConfirmedDomSnapshot: null,
  _staleRouteSnapshot: null,
  _debouncedUpdate: null,
  _routeListenersBound: false,

  // Initialize extension on page load
  init: function () {
    console.log('GemiBoost: Initializing content script...');
    if (GemiBoost.Notification) {
      GemiBoost.Notification.init();
    }
    if (GemiBoost.QuoteJump && typeof GemiBoost.QuoteJump.init === 'function') {
      GemiBoost.QuoteJump.init();
    }
    if (GemiBoost.Extractor && GemiBoost.Extractor.setOnImageFilenamesUpdated) {
      GemiBoost.Extractor.setOnImageFilenamesUpdated(() => {
        const scheduledUrl = this.currentUrl;
        const scheduledEpoch = this._routeEpoch;
        if (this._metadataUpdateTimer) {
          clearTimeout(this._metadataUpdateTimer);
        }
        this._metadataUpdateTimer = setTimeout(() => {
          this._metadataUpdateTimer = null;
          if (this.currentUrl === scheduledUrl && this._routeEpoch === scheduledEpoch) {
            this.updateCatalog();
          }
        }, 80);
      });
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('focusin', (e) => {
        const promptEl = this._findPromptForFocusTarget(e.target);
        if (promptEl && GemiBoost.Extractor?.isTurnEditing?.(promptEl)) {
          this.capturePendingEdit(promptEl);
        }
      }, { passive: true });
    }
    this.tryInjectUI();
  },

  // Resolve active Google account storage scope with a deterministic fallback
  _getAccountScope: function (urlOrPath) {
    return GemiBoost.Utils?.getAccountScope ? GemiBoost.Utils.getAccountScope(urlOrPath) : 'default';
  },

  // Build deterministic catalog render signature for diffing TOC item lists
  _buildCatalogSignature: function (items) {
    return (items || [])
      .map((it) => `${it.queryIndex}:${it.type}:${it.isTurnRoot !== false ? 1 : 0}:${it.subIndex ?? ''}:${it.display}:${it.rawText || ''}`)
      .join('|');
  },

  // Attach chatId and accountScope ownership metadata whenever storing in-memory cache
  _setCachedChatData: function (chatId, accountScope, data) {
    if (!chatId || !data || !Array.isArray(data.items)) {
      this.cachedChatData = null;
      return;
    }
    const resolvedScope = accountScope || this._getAccountScope();
    this.cachedChatData = {
      ...data,
      chatId,
      accountScope: resolvedScope
    };
  },

  // Return in-memory cache only when its ownership matches the requested chatId and accountScope
  _getMatchedCachedChatData: function (chatId, accountScope) {
    if (!chatId || !this.cachedChatData) return null;
    const resolvedScope = accountScope || this._getAccountScope();
    if (this.cachedChatData.chatId !== chatId || this.cachedChatData.accountScope !== resolvedScope) {
      return null;
    }
    return this.cachedChatData;
  },

  // Extract a short text fingerprint for a model-response node to detect in-place Angular DOM reuse
  _getModelResponseSnippet: function (el) {
    if (!el || typeof el.textContent !== 'string') return '';
    return el.textContent.replace(/\s+/g, ' ').trim().slice(0, 120);
  },

  // Clear the active stale-DOM fence and drop _lastConfirmedDomSnapshot if it refers to the same cleared snapshot
  _clearStaleRouteSnapshot: function (snap) {
    this._staleRouteSnapshot = null;
    if (this._lastConfirmedDomSnapshot === snap) {
      this._lastConfirmedDomSnapshot = null;
    }
  },

  // Record a fingerprint of the live DOM while confirmed on (chatId, accountScope).
  // Captured before any future route change so a new chat's DOM is never mislabeled as stale.
  _captureConfirmedDomSnapshot: function (chatId, accountScope, livePrompts) {
    if (!chatId) {
      this._lastConfirmedDomSnapshot = null;
      return;
    }
    const prompts = Array.isArray(livePrompts) ? livePrompts : GemiBoost.Utils.getUserQueryElements();
    if (prompts.length === 0) {
      this._lastConfirmedDomSnapshot = null;
      return;
    }

    const resolvedScope = accountScope || this._getAccountScope();
    const promptTexts = new WeakMap();
    prompts.forEach((el) => {
      promptTexts.set(el, GemiBoost.Utils.getCleanPromptText(el));
    });

    const modelSel = GemiBoost.Config?.SELECTORS?.MODEL_RESPONSE || 'model-response';
    const liveModels = Array.from(document.querySelectorAll(modelSel));
    const modelTexts = new WeakMap();
    liveModels.forEach((el) => {
      modelTexts.set(el, this._getModelResponseSnippet(el));
    });

    this._lastConfirmedDomSnapshot = {
      fromChatId: chatId,
      fromAccountScope: resolvedScope,
      promptTexts,
      modelTexts,
      hadModels: liveModels.length > 0,
      scroller: GemiBoost.Utils.getChatScrollContainer()
    };
  },

  // Promote the previous chat's confirmed DOM snapshot into a stale-DOM fence across SPA route transitions
  _updateStaleRouteSnapshot: function (prevChatId, prevScope, newChatId, newScope) {
    if (prevChatId === newChatId && prevScope === newScope) return;

    // Re-check any existing fence against the live DOM before attributing ownership during rapid route switches
    if (this._staleRouteSnapshot) {
      this.isDomStaleFromPreviousRoute();
    }

    // Preserve the original DOM owner across rapid chained switches (A -> B -> C or A -> B -> A)
    const domOwnerChatId = this._staleRouteSnapshot ? this._staleRouteSnapshot.fromChatId : prevChatId;
    const domOwnerScope = this._staleRouteSnapshot ? this._staleRouteSnapshot.fromAccountScope : prevScope;

    // Rapid bounce-back (A -> B -> A) before B ever mounted: current DOM still belongs to A
    if (newChatId && newChatId === domOwnerChatId && newScope === domOwnerScope) {
      this._staleRouteSnapshot = null;
      return;
    }

    // Starting a new chat from home (/app -> /app/<newId>): DOM is not replaced, not stale
    if (!domOwnerChatId) {
      this._staleRouteSnapshot = null;
      return;
    }

    // Keep existing snapshot intact if A's DOM is still mounted during A -> B -> C
    if (this._staleRouteSnapshot) return;

    // Promote only a confirmed snapshot that genuinely belonged to domOwnerChatId.
    // Never blind-snapshot the current DOM after location.href has already changed,
    // because Angular may have already swapped in the new chat's DOM (e.g. popstate / cached route).
    const confirmed = this._lastConfirmedDomSnapshot;
    if (
      confirmed &&
      confirmed.fromChatId === domOwnerChatId &&
      confirmed.fromAccountScope === domOwnerScope
    ) {
      this._staleRouteSnapshot = confirmed;
    } else {
      this._staleRouteSnapshot = null;
    }
  },

  // Return true while the live DOM still contains unmounted nodes from the previous conversation
  isDomStaleFromPreviousRoute: function () {
    const snap = this._staleRouteSnapshot;
    if (!snap) return false;

    const livePrompts = GemiBoost.Utils.getUserQueryElements();
    // 1. Old conversation DOM has been cleared by Angular
    if (livePrompts.length === 0) {
      this._clearStaleRouteSnapshot(snap);
      return false;
    }

    // 2. Scroller element itself was detached and replaced
    const curScroller = GemiBoost.Utils.getChatScrollContainer();
    if (snap.scroller && curScroller && curScroller !== snap.scroller && !snap.scroller.isConnected) {
      this._clearStaleRouteSnapshot(snap);
      return false;
    }

    let stalePromptCount = 0;
    for (const el of livePrompts) {
      const savedText = snap.promptTexts.get(el);
      if (savedText !== undefined && GemiBoost.Utils.getCleanPromptText(el) === savedText) {
        stalePromptCount++;
      }
    }

    // 3. No old prompt nodes remain in live DOM
    if (stalePromptCount === 0) {
      this._clearStaleRouteSnapshot(snap);
      return false;
    }

    // 4. Break potential deadlock if Angular recycles <user-query> and <model-response> in-place
    //    via track $index and both chats happen to share identical prompt text
    if (snap.hadModels) {
      const modelSel = GemiBoost.Config?.SELECTORS?.MODEL_RESPONSE || 'model-response';
      const liveModels = Array.from(document.querySelectorAll(modelSel));
      if (liveModels.length > 0) {
        const hasStaleModel = liveModels.some((el) => {
          const savedModelText = snap.modelTexts.get(el);
          return savedModelText !== undefined && this._getModelResponseSnippet(el) === savedModelText;
        });
        if (!hasStaleModel) {
          this._clearStaleRouteSnapshot(snap);
          return false;
        }
      }
    }

    return true;
  },

  // Synchronize extension state whenever location.href changes in Gemini SPA.
  // Returns true if a route change was detected and handled.
  _syncRouteIfChanged: function () {
    if (this.currentUrl === location.href) return false;

    const prevUrl = this.currentUrl;
    const prevChatId = GemiBoost.Utils.getChatId(prevUrl);
    const prevScope = this._getAccountScope(prevUrl);

    this.currentUrl = location.href;
    const newChatId = GemiBoost.Utils.getChatId();
    const newAccountScope = this._getAccountScope();
    const routeEpoch = ++this._routeEpoch;

    // Cancel any pending debounced update or timers from the previous route
    if (this._debouncedUpdate && typeof this._debouncedUpdate.cancel === 'function') {
      this._debouncedUpdate.cancel();
    }
    if (this._metadataUpdateTimer) {
      clearTimeout(this._metadataUpdateTimer);
      this._metadataUpdateTimer = null;
    }
    if (this._mountRetryTimer) {
      clearTimeout(this._mountRetryTimer);
      this._mountRetryTimer = null;
    }

    // Fence off previous chat's confirmed DOM nodes before resetting state
    this._updateStaleRouteSnapshot(prevChatId, prevScope, newChatId, newAccountScope);

    // Reset notification state so navigation doesn't trigger false alerts
    if (GemiBoost.Notification) {
      GemiBoost.Notification.resetState();
    }
    if (GemiBoost.QuoteJump && typeof GemiBoost.QuoteJump.resetState === 'function') {
      GemiBoost.QuoteJump.resetState();
    }

    // Immediately abort any background sync or export from previous chat and detach stale scroll spy listener
    GemiBoost.Sync.abortSync();
    if (GemiBoost.Exporter && typeof GemiBoost.Exporter.cancelActiveExport === 'function') {
      GemiBoost.Exporter.cancelActiveExport();
    }
    if (GemiBoost.UI) {
      if (GemiBoost.UI.teardownScrollSpy) {
        GemiBoost.UI.teardownScrollSpy();
      }
    }

    this.lastSignature = '';
    this.lastQueryCount = 0;
    this.cachedChatData = null;
    this._lastStableItems = null;
    this._lastDomTurnCount = 0;
    this._pendingEdit = null;
    GemiBoost.Extractor?.clearPageAccountInfo?.();

    if (this.isCatalogOpen) {
      const container = document.getElementById(GemiBoost.Config.DOM_IDS.CONTAINER);
      if (container) {
        container.style.transition = 'none';
        this.toggleCatalog(false);
        void container.offsetHeight;
        container.style.transition = '';
      } else {
        this.toggleCatalog(false);
      }
    }

    const btn = document.getElementById(GemiBoost.Config.DOM_IDS.TOGGLE_BTN);
    if (btn) btn.remove();

    if (newChatId) {
      GemiBoost.Storage.loadChatCache(newChatId, (cached) => {
        const curScope = this._getAccountScope();
        if (
          this._routeEpoch !== routeEpoch ||
          GemiBoost.Utils.getChatId() !== newChatId ||
          curScope !== newAccountScope
        ) {
          return;
        }
        if (cached && cached.items && cached.items.length > 0) {
          this._setCachedChatData(newChatId, newAccountScope, cached);
          this.updateCatalog();
        }
      }, newAccountScope);
    }

    this.mountButton();
    this._scheduleMountButtonRetries(0);
    return true;
  },

  // Retry mounting toggle button while Angular finishes rendering the top toolbar
  _scheduleMountButtonRetries: function (attempts = 0) {
    if (this._mountRetryTimer) {
      clearTimeout(this._mountRetryTimer);
      this._mountRetryTimer = null;
    }
    if (!GemiBoost.Utils?.isChatPage?.()) return;
    if (attempts >= GemiBoost.Config.TIMING.MOUNT_BUTTON_MAX_ATTEMPTS || document.getElementById(GemiBoost.Config.DOM_IDS.TOGGLE_BTN)) {
      return;
    }
    this.mountButton();
    if (!document.getElementById(GemiBoost.Config.DOM_IDS.TOGGLE_BTN)) {
      this._mountRetryTimer = setTimeout(() => {
        this._mountRetryTimer = null;
        this._scheduleMountButtonRetries(attempts + 1);
      }, GemiBoost.Config.TIMING.MOUNT_BUTTON_RETRY_MS);
    }
  },

  // Attempt to mount the UI container and toggle button
  tryInjectUI: function () {
    const mainContainer = document.querySelector(GemiBoost.Config.SELECTORS.MAIN_CONTAINER);

    if (mainContainer) {
      this.currentUrl = location.href;
      this.createUI();
      this.mountButton();
      this.observeDOM();

      // Quick retry mounting toggle button as soon as Angular renders toolbar
      this._scheduleMountButtonRetries(0);

      const initEpoch = this._routeEpoch;
      const chatId = GemiBoost.Utils.getChatId();
      const accountScope = this._getAccountScope();
      if (chatId) {
        if (GemiBoost.Utils.getUserQueryElements().length > 0) {
          this._captureConfirmedDomSnapshot(chatId, accountScope);
        }
        GemiBoost.Storage.loadChatCache(chatId, (cached) => {
          const curScope = this._getAccountScope();
          if (this._routeEpoch !== initEpoch || GemiBoost.Utils.getChatId() !== chatId || curScope !== accountScope) return;
          if (cached && cached.items && cached.items.length > 0) {
            this._setCachedChatData(chatId, accountScope, cached);
            this.updateCatalog();
          }
        }, accountScope);
      }
      setTimeout(() => {
        if (this._routeEpoch === initEpoch) {
          this.updateCatalog();
        }
      }, 1000);
    } else {
      this.initAttempts++;
      if (this.initAttempts < 20) {
        setTimeout(() => this.tryInjectUI(), 500);
      } else {
        console.warn('GemiBoost: Could not find <bard-sidenav-container>. Injection failed.');
      }
    }
  },

  // Create drawer UI and bind header actions
  createUI: function () {
    GemiBoost.UI.ensureDrawerUI({
      onClose: () => this.toggleCatalog(false),
      onSync: () => this.handleSync(),
      onExport: () => this.handleExport(),
      onObsidian: () => this.handleObsidianExport()
    });
  },

  // Trigger conversation export to Markdown
  handleExport: function () {
    if (GemiBoost.Exporter) {
      GemiBoost.Exporter.exportToMarkdown();
    }
  },

  // Trigger conversation export directly to Obsidian
  handleObsidianExport: function () {
    if (GemiBoost.Exporter?.isCurrentlyExporting?.()) {
      if (GemiBoost.Exporter._activeTarget === 'obsidian') {
        GemiBoost.Exporter.cancelActiveExport();
      }
      return;
    }
    if (GemiBoost.Exporter?.isWaitingPermission || GemiBoost.UI?.isImagePermissionGuideWaiting?.()) {
      GemiBoost.Exporter?.cancelPendingPermissionWait?.();
    }

    this._syncRouteIfChanged();
    if (this.isDomStaleFromPreviousRoute()) return;
    if (!GemiBoost.Exporter || !GemiBoost.Exporter.exportToObsidian) return;

    if (!GemiBoost.Storage || !GemiBoost.Storage.loadExportSettings) {
      GemiBoost.Exporter.exportToObsidian();
      return;
    }

    const requestEpoch = this._routeEpoch;
    const requestChatId = GemiBoost.Utils.getChatId();
    const requestScope = this._getAccountScope();

    const isSameRouteContext = () => {
      this._syncRouteIfChanged();
      return (
        this._routeEpoch === requestEpoch &&
        GemiBoost.Utils.getChatId() === requestChatId &&
        this._getAccountScope() === requestScope &&
        !this.isDomStaleFromPreviousRoute()
      );
    };

    GemiBoost.Storage.loadExportSettings(async (settings) => {
      if (!isSameRouteContext()) return;

      const vaultStore = GemiBoost.Storage?.ObsidianVault;
      const isDirectSupported = Boolean(vaultStore && vaultStore.isSupported());
      const isIncognito = typeof chrome !== 'undefined' && Boolean(chrome.extension?.inIncognitoContext);

      let activeSettings = settings || {};
      let dirHandle = null;
      let permState = 'none';

      const shouldProbeVault =
        isDirectSupported &&
        vaultStore &&
        (!activeSettings.obsidianZipFallback || activeSettings.obsidianPromptFolder);

      if (shouldProbeVault) {
        if (!activeSettings.obsidianVaultDirName) {
          await vaultStore.clearHandle();
          dirHandle = null;
          permState = 'none';
        } else {
          dirHandle = await vaultStore.getHandle();
          if (!dirHandle) {
            if (!isIncognito && GemiBoost.Storage.saveExportSettings) {
              activeSettings = { ...activeSettings, obsidianVaultDirName: '' };
              await new Promise((resolve) => {
                GemiBoost.Storage.saveExportSettings(activeSettings, resolve);
              });
            }
            permState = 'none';
          } else {
            permState = await vaultStore.getPermissionState(dirHandle);
          }
        }
      }

      if (!isSameRouteContext()) return;

      const saveSettingsAsync = (nextObj) =>
        new Promise((resolve) => {
          if (GemiBoost.Storage?.saveExportSettings) {
            GemiBoost.Storage.saveExportSettings(nextObj, resolve);
          } else {
            resolve();
          }
        });

      const loadFreshSettingsAsync = () =>
        new Promise((resolve) => {
          if (GemiBoost.Storage?.loadExportSettings) {
            GemiBoost.Storage.loadExportSettings((fresh) => resolve(fresh || activeSettings));
          } else {
            resolve(activeSettings);
          }
        });

      const pickVaultDirectory = async () => {
        if (!vaultStore || !vaultStore.isSupported()) {
          return { handle: null, reason: 'unknown' };
        }
        try {
          const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
          return { handle, reason: null };
        } catch (err) {
          const name = err && err.name;
          let reason = 'unknown';
          if (name === 'SecurityError') reason = 'security';
          else if (name === 'NotAllowedError') reason = 'not_allowed';
          else if (name === 'AbortError') reason = 'abort';
          return { handle: null, reason };
        }
      };

      const requestVaultPermission = async (handle) => {
        if (!vaultStore || !handle) return false;
        return vaultStore.verifyPermission(handle, true);
      };

      const persistAndExport = async ({
        title: chosenTitle,
        folder: chosenFolder,
        vaultName: chosenVault,
        bundleAssets,
        zipFallback,
        duplicatePolicy: chosenPolicy,
        dontAskAgain,
        dirHandle: confirmedHandle
      }) => {
        if (!isSameRouteContext()) return;
        const freshSettings = await loadFreshSettingsAsync();
        if (!isSameRouteContext()) return;

        const cleanFolder = (chosenFolder || freshSettings.obsidianFolder || 'Gemini').trim() || 'Gemini';
        let history = Array.isArray(freshSettings.obsidianFolderHistory)
          ? freshSettings.obsidianFolderHistory.slice()
          : ['Gemini'];
        history = [cleanFolder, ...history.filter((f) => f.toLowerCase() !== cleanFolder.toLowerCase())].slice(0, 5);

        let nextVaultDirName = typeof freshSettings.obsidianVaultDirName === 'string'
          ? freshSettings.obsidianVaultDirName
          : '';

        if (!zipFallback && confirmedHandle && vaultStore) {
          const saved = await vaultStore.saveHandle(confirmedHandle);
          if (saved) {
            nextVaultDirName = confirmedHandle.name || nextVaultDirName;
          }
        } else if (bundleAssets && !zipFallback && !confirmedHandle) {
          if (vaultStore) {
            await vaultStore.clearHandle();
          }
          nextVaultDirName = '';
        }

        const existingSavedPolicy = freshSettings.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite';
        const effectivePolicy =
          chosenPolicy === 'copy' || chosenPolicy === 'overwrite'
            ? chosenPolicy
            : existingSavedPolicy;
        const nextSavedPolicy = dontAskAgain ? effectivePolicy : existingSavedPolicy;

        const updatedSettings = {
          ...freshSettings,
          obsidianBundleAssets: !!bundleAssets,
          obsidianZipFallback: !!zipFallback,
          obsidianFolder: cleanFolder,
          obsidianFolderHistory: history,
          obsidianVault: chosenVault !== undefined ? String(chosenVault) : (freshSettings.obsidianVault || ''),
          obsidianVaultDirName: nextVaultDirName,
          obsidianDuplicatePolicy: nextSavedPolicy,
          obsidianPromptFolder: dontAskAgain ? false : freshSettings.obsidianPromptFolder
        };

        await saveSettingsAsync(updatedSettings);
        if (!isSameRouteContext()) return;

        GemiBoost.Exporter.exportToObsidian({
          title: chosenTitle,
          folder: cleanFolder,
          vault: updatedSettings.obsidianVault,
          bundleAssets: !!bundleAssets,
          zipFallback: !!zipFallback,
          duplicatePolicy: effectivePolicy,
          vaultHandle: !zipFallback && confirmedHandle ? confirmedHandle : null
        });
      };

      const handleSwitchToZipOnce = ({ title: liveTitle, folder: liveFolder }) => {
        if (!isSameRouteContext()) return;
        GemiBoost.Exporter.exportToObsidian({
          title: liveTitle,
          folder: liveFolder,
          bundleAssets: true,
          zipFallback: true,
          forceZipOnce: true
        });
      };

      const handleSwitchToAlwaysZip = async ({ title: liveTitle, folder: liveFolder }) => {
        if (!isSameRouteContext()) return;
        const freshSettings = await loadFreshSettingsAsync();
        if (!isSameRouteContext()) return;
        const cleanFolder = (liveFolder || freshSettings.obsidianFolder || 'Gemini').trim() || 'Gemini';
        let history = Array.isArray(freshSettings.obsidianFolderHistory)
          ? freshSettings.obsidianFolderHistory.slice()
          : ['Gemini'];
        history = [cleanFolder, ...history.filter((f) => f.toLowerCase() !== cleanFolder.toLowerCase())].slice(0, 5);

        await saveSettingsAsync({
          ...freshSettings,
          obsidianBundleAssets: true,
          obsidianZipFallback: true,
          obsidianFolder: cleanFolder,
          obsidianFolderHistory: history
        });
        if (!isSameRouteContext()) return;

        GemiBoost.Exporter.exportToObsidian({
          title: liveTitle,
          folder: cleanFolder,
          bundleAssets: true,
          zipFallback: true
        });
      };

      const title = GemiBoost.Extractor ? GemiBoost.Extractor.extractChatTitle() : '';
      const savedPolicy = activeSettings.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite';

      // 1. Prompt mode enabled -> open full modal
      if (activeSettings.obsidianPromptFolder && GemiBoost.UI && GemiBoost.UI.showObsidianModal) {
        const defaultFolder =
          activeSettings.obsidianFolder ||
          (activeSettings.obsidianFolderHistory && activeSettings.obsidianFolderHistory[0]) ||
          'Gemini';
        const historyFolders = activeSettings.obsidianFolderHistory || [];

        if (activeSettings.obsidianBundleAssets && !activeSettings.obsidianZipFallback && !isDirectSupported) {
          GemiBoost.UI.showObsidianFallbackToast?.({
            reason: 'unsupported',
            onZipOnce: () => handleSwitchToZipOnce({ title, folder: defaultFolder }),
            onAlwaysZip: () => handleSwitchToAlwaysZip({ title, folder: defaultFolder })
          });
          return;
        }

        GemiBoost.UI.showObsidianModal({
          mode: 'full',
          title,
          chatId: requestChatId,
          defaultFolder,
          historyFolders,
          vaultName: activeSettings.obsidianVault || '',
          bundleAssets: !!activeSettings.obsidianBundleAssets,
          zipFallback: !!activeSettings.obsidianZipFallback,
          duplicatePolicy: savedPolicy,
          initialHandle: permState === 'denied' ? null : dirHandle,
          initialPermState: permState === 'denied' ? 'none' : permState,
          onProbeConflict: async ({ dirHandle: probeHandle, folder: probeFolder, title: probeTitle }) => {
            if (!GemiBoost.Exporter?.probeObsidianNoteConflict) return { status: 'none' };
            return GemiBoost.Exporter.probeObsidianNoteConflict(probeHandle, probeFolder, probeTitle, requestChatId);
          },
          onPickVault: pickVaultDirectory,
          onRequestPermission: requestVaultPermission,
          onSwitchToZipOnce: handleSwitchToZipOnce,
          onSwitchToAlwaysZip: handleSwitchToAlwaysZip,
          onConfirm: persistAndExport
        });
        return;
      }

      // 2. Prompt mode disabled -> decision matrix
      if (!activeSettings.obsidianBundleAssets) {
        if (isDirectSupported && !activeSettings.obsidianZipFallback && dirHandle && permState === 'granted') {
          GemiBoost.Exporter.exportToObsidian({
            bundleAssets: false,
            zipFallback: false,
            duplicatePolicy: savedPolicy,
            vaultHandle: dirHandle
          });
        } else {
          GemiBoost.Exporter.exportToObsidian({ bundleAssets: false });
        }
        return;
      }

      if (activeSettings.obsidianZipFallback) {
        GemiBoost.Exporter.exportToObsidian({ bundleAssets: true, zipFallback: true });
        return;
      }

      if (!isDirectSupported) {
        const fallbackFolder = activeSettings.obsidianFolder || 'Gemini';
        GemiBoost.UI?.showObsidianFallbackToast?.({
          reason: 'unsupported',
          onZipOnce: () => handleSwitchToZipOnce({ title, folder: fallbackFolder }),
          onAlwaysZip: () => handleSwitchToAlwaysZip({ title, folder: fallbackFolder })
        });
        return;
      }

      if (dirHandle && permState === 'granted') {
        GemiBoost.Exporter.exportToObsidian({
          bundleAssets: true,
          zipFallback: false,
          duplicatePolicy: savedPolicy,
          vaultHandle: dirHandle
        });
        return;
      }

      // 3. Forced 3-layer fallback modal when attachment export is enabled without granted handle
      if (GemiBoost.UI && GemiBoost.UI.showObsidianModal) {
        GemiBoost.UI.showObsidianModal({
          mode: 'fallback',
          title,
          defaultFolder: activeSettings.obsidianFolder || 'Gemini',
          bundleAssets: true,
          zipFallback: false,
          duplicatePolicy: savedPolicy,
          initialHandle: permState === 'denied' ? null : dirHandle,
          initialPermState: permState === 'denied' ? 'none' : permState,
          onPickVault: pickVaultDirectory,
          onRequestPermission: requestVaultPermission,
          onSwitchToZipOnce: handleSwitchToZipOnce,
          onSwitchToAlwaysZip: handleSwitchToAlwaysZip,
          onConfirm: persistAndExport
        });
      }
    });
  },

  // Mount or reposition toggle button in top bar
  mountButton: function () {
    GemiBoost.UI.mountToggleButton({
      onClick: () => this.toggleCatalog(!this.isCatalogOpen)
    });
  },

  // Trigger or cancel full history sync (with instant fast-path when DOM is already complete)
  handleSync: function () {
    if (GemiBoost.Exporter?.isCurrentlyExporting?.()) {
      return;
    }
    if (GemiBoost.Exporter?.isWaitingPermission || GemiBoost.UI?.isImagePermissionGuideWaiting?.()) {
      GemiBoost.Exporter?.cancelPendingPermissionWait?.();
    }
    this._syncRouteIfChanged();
    if (GemiBoost.Sync && GemiBoost.Sync.isCurrentlySyncing()) {
      GemiBoost.Sync.abortSync();
      this.updateCatalog();
      return;
    }
    if (this.isDomStaleFromPreviousRoute()) {
      return;
    }

    const startFullSync = () => {
      const syncChatId = GemiBoost.Utils.getChatId();
      const syncAccountScope = this._getAccountScope();
      const syncEpoch = this._routeEpoch;
      this.cachedChatData = null;
      this.lastSignature = '';
      this.lastQueryCount = 0;
      this._lastStableItems = null;
      this._lastDomTurnCount = 0;
      this._pendingEdit = null;

      let batchUiTimer = null;
      const throttleMs = GemiBoost.Config?.TIMING?.SYNC_BATCH_UI_THROTTLE_MS || 800;
      const clearBatchUiTimer = () => {
        if (batchUiTimer !== null) {
          clearTimeout(batchUiTimer);
          batchUiTimer = null;
        }
      };

      GemiBoost.Sync.triggerSync({
        onBatchLoaded: (currCount) => {
          // Lightweight real-time badge update (O(1) DOM touch) for immediate progress feedback
          if (this.isCatalogOpen && typeof currCount === 'number' && currCount > 0) {
            const badge = document.getElementById('gemiboost-toc-badge');
            if (badge) {
              const badgeText =
                GemiBoost.I18n?.t('tocBadgeCount', [String(currCount)], String(currCount)) || String(currCount);
              badge.textContent = badgeText;
              badge.classList.remove('is-hidden');
            }
          }

          // Throttle full DOM extraction & TOC list re-render to keep main thread responsive
          if (!this.isCatalogOpen || batchUiTimer !== null) return;
          batchUiTimer = setTimeout(() => {
            batchUiTimer = null;
            const curScope = this._getAccountScope();
            if (
              this.isCatalogOpen &&
              this._routeEpoch === syncEpoch &&
              GemiBoost.Utils.getChatId() === syncChatId &&
              curScope === syncAccountScope &&
              (!GemiBoost.Sync || GemiBoost.Sync.isCurrentlySyncing())
            ) {
              this.updateCatalog();
            }
          }, throttleMs);
        },
        onComplete: (fullItems, meta = {}) => {
          clearBatchUiTimer();
          const curChatId = GemiBoost.Utils.getChatId();
          const curAccountScope = this._getAccountScope();
          if (
            this._routeEpoch !== syncEpoch ||
            curChatId !== syncChatId ||
            curAccountScope !== syncAccountScope
          ) {
            return;
          }

          const isComplete = meta?.isComplete !== false;
          const hasEditing = Array.isArray(fullItems) && fullItems.some((it) => it.isEditing);
          if (isComplete && curChatId && fullItems && fullItems.length > 0 && !hasEditing && GemiBoost.Storage) {
            GemiBoost.Storage.saveChatCache(curChatId, fullItems, true, curAccountScope);
          }
          if (isComplete && !hasEditing) {
            this._setCachedChatData(curChatId, curAccountScope, {
              version: GemiBoost.Config ? GemiBoost.Config.CACHE_VERSION : 7,
              items: fullItems,
              isFullySynced: true,
              updatedAt: Date.now()
            });
          }
          this.updateCatalog();
        },
        onAborted: () => {
          clearBatchUiTimer();
          this.updateCatalog();
        }
      });
    };

    const evaluateSync = (cachedData) => {
      if (this.isDomStaleFromPreviousRoute()) return;

      if (GemiBoost.Sync && GemiBoost.Sync.checkAlreadySynced) {
        const check = GemiBoost.Sync.checkAlreadySynced(cachedData);
        if (check.canSkip) {
          const domItems = GemiBoost.Extractor ? GemiBoost.Extractor.extractFromDOM() : [];
          const chatId = GemiBoost.Utils.getChatId();
          const accountScope = this._getAccountScope();
          const finalTurnCount = domItems.filter((it) => it.isTurnRoot !== false).length;
          const hasEditing = domItems.some((it) => it.isEditing);

          if (check.markSynced && chatId && domItems.length > 0 && !hasEditing) {
            this._setCachedChatData(chatId, accountScope, {
              version: GemiBoost.Config ? GemiBoost.Config.CACHE_VERSION : 7,
              items: domItems,
              isFullySynced: true,
              updatedAt: Date.now()
            });
            if (GemiBoost.Storage) {
              GemiBoost.Storage.saveChatCache(chatId, domItems, true, accountScope);
            }
          }

          // Re-render only after cachedChatData reflects fresh domItems
          this.lastSignature = '';
          this.lastQueryCount = 0;
          this.updateCatalog();

          if (GemiBoost.UI && GemiBoost.UI.setSyncButtonState) {
            const completedTip = GemiBoost.I18n?.t(
              'syncCompleted',
              [String(finalTurnCount)],
              'Synced all $1 prompts'
            ) || `Synced all ${finalTurnCount} prompts`;
            GemiBoost.UI.setSyncButtonState('synced', completedTip);
            if (GemiBoost.UI.scheduleButtonReset) {
              GemiBoost.UI.scheduleButtonReset('sync', GemiBoost.Config.TIMING.SYNC_ICON_FEEDBACK_MS);
            }
          }
          return;
        }
      }
      startFullSync();
    };

    const chatId = GemiBoost.Utils.getChatId();
    const accountScope = this._getAccountScope();
    const syncEpoch = this._routeEpoch;
    const matchedCache = this._getMatchedCachedChatData(chatId, accountScope);
    if (matchedCache) {
      evaluateSync(matchedCache);
      return;
    }

    if (chatId && GemiBoost.Storage && GemiBoost.Storage.loadChatCache) {
      GemiBoost.Storage.loadChatCache(chatId, (cached) => {
        const curScope = this._getAccountScope();
        if (
          this._routeEpoch !== syncEpoch ||
          GemiBoost.Utils.getChatId() !== chatId ||
          curScope !== accountScope
        ) {
          return;
        }
        evaluateSync(cached || null);
      }, accountScope);
    } else {
      evaluateSync(null);
    }
  },

  // Open or close TOC sidebar
  toggleCatalog: function (show) {
    this.isCatalogOpen = show;
    GemiBoost.UI.setDrawerVisible(show);

    if (show) {
      this.updateCatalog();
    } else {
      this.mountButton();
    }
  },

  // Resolve the user-query element for a focused node (including guarded sibling-editor wrappers)
  _findPromptForFocusTarget: function (target) {
    const selectors = GemiBoost.Config?.SELECTORS || {};
    const userQuerySelector = selectors.USER_QUERY;
    if (!target || !userQuerySelector) return null;

    const direct = target.closest?.(userQuerySelector);
    if (direct) return direct;

    const modelResponseSelector = selectors.MODEL_RESPONSE || 'model-response';
    if (target.closest?.(modelResponseSelector)) return null;

    const stopContainers = 'infinite-scroller, bard-sidenav-container, main, body, html';
    let ancestor = target.parentElement;
    while (ancestor) {
      if (ancestor.matches?.(stopContainers) || ancestor.querySelector?.('infinite-scroller, bard-sidenav-container')) {
        break;
      }
      if (ancestor.querySelector?.(modelResponseSelector)) break;
      const queries = ancestor.querySelectorAll?.(userQuerySelector);
      if (!queries || queries.length > 1) break;
      if (queries.length === 1) {
        return queries[0];
      }
      ancestor = ancestor.parentElement;
    }

    return null;
  },

  // Compute viewport scroll boundary and generation flags for cache merge decisions
  _getScrollContext: function () {
    const scroller = GemiBoost.Utils?.getChatScrollContainer?.();
    const hasTopSpinner = Boolean(scroller && GemiBoost.Sync?.hasTopLoadingIndicator?.(scroller));
    const isAtTop =
      !scroller ||
      scroller.scrollHeight <= scroller.clientHeight + 50 ||
      ((scroller.scrollTop || 0) <= 50 && !hasTopSpinner);
    const isAtBottom =
      !scroller ||
      (scroller.scrollHeight - (scroller.scrollTop || 0) - scroller.clientHeight <= 150);
    const stopSelector = GemiBoost.Config?.SELECTORS?.STOP_BUTTON;
    const isGenerating = Boolean(stopSelector && document.querySelector(stopSelector));
    return { isAtTop, isAtBottom, isGenerating };
  },

  // Align non-editing DOM text anchors against cached turn roots to resolve editCacheTurnIdx
  _resolveCacheIndexFromAnchors: function (anchors, baseTurns, editDomTurnIdx, preferredIdx, isAtTop) {
    if (!anchors || anchors.length === 0 || !baseTurns || baseTurns.length === 0) return null;
    const primary = anchors[anchors.length - 1];
    let bestCacheIdx = null;
    let bestScore = -1;

    for (let c = 0; c < baseTurns.length; c++) {
      if (baseTurns[c].rawText !== primary.text) continue;
      const candidateEditIdx = c + (editDomTurnIdx - primary.domIdx);
      if (candidateEditIdx < 0 || candidateEditIdx >= baseTurns.length) continue;

      const offset = c - primary.domIdx;
      let score = 0;
      for (const anchor of anchors) {
        const ci = anchor.domIdx + offset;
        if (ci >= 0 && ci < baseTurns.length && baseTurns[ci].rawText === anchor.text) {
          score++;
        }
      }

      const isTiePreferred =
        score === bestScore &&
        ((preferredIdx !== null && candidateEditIdx === preferredIdx) ||
          (preferredIdx === null && !isAtTop && candidateEditIdx > bestCacheIdx));
      if (score > bestScore || isTiePreferred) {
        bestScore = score;
        bestCacheIdx = candidateEditIdx;
      }
    }

    return bestCacheIdx;
  },

  // Snapshot the active inline-editing turn and its cache/DOM position before text mutations settle
  capturePendingEdit: function (editingPromptEl) {
    this._syncRouteIfChanged();
    if (this.isDomStaleFromPreviousRoute()) return;

    const chatId = GemiBoost.Utils?.getChatId?.();
    const accountScope = this._getAccountScope();
    if (!chatId || !editingPromptEl) return;

    const userQuerySelector = GemiBoost.Config?.SELECTORS?.USER_QUERY;
    if (!userQuerySelector) return;

    const livePrompts = GemiBoost.Utils.getUserQueryElements();
    const editDomTurnIdx = livePrompts.indexOf(editingPromptEl);
    if (editDomTurnIdx === -1) return;

    // Avoid overwriting an already-captured edit context for the same chat and DOM turn
    if (
      this._pendingEdit &&
      this._pendingEdit.chatId === chatId &&
      this._pendingEdit.accountScope === accountScope &&
      this._pendingEdit.editDomTurnIdx === editDomTurnIdx
    ) {
      return;
    }

    const matchedCache = this._getMatchedCachedChatData(chatId, accountScope);
    const rawBaseline = matchedCache?.items?.length ? matchedCache.items : null;
    const baselineItems = rawBaseline || this._lastStableItems || [];
    const baseTurns = baselineItems.filter((it) => it.isTurnRoot !== false);

    let editCacheTurnIdx = null;
    if (baseTurns.length > 0) {
      const rawIdxAttr = editingPromptEl.dataset?.gbQueryIndex;
      const parsedAttr = (rawIdxAttr !== undefined && rawIdxAttr !== '') ? Number(rawIdxAttr) : NaN;
      const hasValidParsed = Number.isInteger(parsedAttr) && parsedAttr >= 0 && parsedAttr < baseTurns.length;
      const { isAtTop } = this._getScrollContext();

      const getText = (el) => (GemiBoost.Utils?.getCleanPromptText ? GemiBoost.Utils.getCleanPromptText(el) : '');
      const isEditingFn = (el) => Boolean(GemiBoost.Extractor?.isTurnEditing?.(el));

      const collectAnchors = (start, end) => {
        const anchors = [];
        for (let pi = start; pi < end; pi++) {
          const el = livePrompts[pi];
          if (!isEditingFn(el)) {
            const text = getText(el);
            if (text) anchors.push({ domIdx: pi, text });
          }
        }
        return anchors;
      };

      if (editDomTurnIdx > 0) {
        const precedingAnchors = collectAnchors(0, editDomTurnIdx);
        if (precedingAnchors.length > 0) {
          const lastPre = precedingAnchors[precedingAnchors.length - 1];
          const expectedPreCacheIdx = parsedAttr - (editDomTurnIdx - lastPre.domIdx);
          const parsedMatchesPre =
            hasValidParsed &&
            expectedPreCacheIdx >= 0 &&
            expectedPreCacheIdx < baseTurns.length &&
            baseTurns[expectedPreCacheIdx].rawText === lastPre.text;

          const alignedIdx = this._resolveCacheIndexFromAnchors(
            precedingAnchors,
            baseTurns,
            editDomTurnIdx,
            parsedMatchesPre ? parsedAttr : null,
            isAtTop
          );
          if (alignedIdx !== null) {
            editCacheTurnIdx = alignedIdx;
          } else if (hasValidParsed) {
            editCacheTurnIdx = parsedAttr;
          }
        } else if (hasValidParsed) {
          editCacheTurnIdx = parsedAttr;
        }
      } else {
        // editDomTurnIdx === 0: trust positive stamped index or top-of-chat, otherwise check trailing anchors
        if (hasValidParsed && (parsedAttr > 0 || isAtTop)) {
          editCacheTurnIdx = parsedAttr;
        } else {
          const trailingAnchors = collectAnchors(1, livePrompts.length);
          const alignedIdx = this._resolveCacheIndexFromAnchors(
            trailingAnchors,
            baseTurns,
            0,
            null,
            isAtTop
          );
          if (alignedIdx !== null) {
            editCacheTurnIdx = alignedIdx;
          } else if (hasValidParsed) {
            editCacheTurnIdx = parsedAttr;
          } else if (isAtTop) {
            editCacheTurnIdx = 0;
          }
        }
      }
    }

    const hadTrailingTurnsInDom = editDomTurnIdx < Math.max(livePrompts.length, this._lastDomTurnCount || 0) - 1;
    this._pendingEdit = {
      chatId,
      accountScope,
      editDomTurnIdx,
      editCacheTurnIdx,
      hadTrailingTurnsInDom
    };
  },

  // Update TOC list by extracting DOM, merging with cache, and re-rendering
  updateCatalog: function () {
    this._syncRouteIfChanged();
    const list = document.getElementById(GemiBoost.Config.DOM_IDS.LIST);
    if (!list) return;

    const chatId = GemiBoost.Utils?.getChatId?.();
    const accountScope = this._getAccountScope();
    const activeCache = this._getMatchedCachedChatData(chatId, accountScope);
    const userQuerySelector = GemiBoost.Config.SELECTORS.USER_QUERY;

    // Route-transition fence: previous chat's DOM is still mounted.
    // Render the new chat's cached TOC read-only without reading stale DOM or writing storage.
    if (this.isDomStaleFromPreviousRoute()) {
      if (activeCache?.items?.length) {
        const cachedOnly = activeCache.items.map((it) => ({ ...it, isOffDOM: true }));
        const signature = this._buildCatalogSignature(cachedOnly);
        if (signature !== this.lastSignature || cachedOnly.length !== this.lastQueryCount) {
          this.lastSignature = signature;
          this.lastQueryCount = cachedOnly.length;
          GemiBoost.UI.renderList(cachedOnly, (item) => {
            if (this.isDomStaleFromPreviousRoute()) return;
            GemiBoost.UI.navigateToItem(item, () => this.updateCatalog());
          });
        }
      } else if (this.lastSignature !== 'empty' || this.lastQueryCount !== 0) {
        this.lastSignature = 'empty';
        this.lastQueryCount = 0;
        GemiBoost.UI.renderList([], null);
      }
      return;
    }

    // Detect active edit and capture context before extractFromDOM() overwrites canonical dataset.gbQueryIndex
    let hasPreEditing = false;
    if (userQuerySelector && GemiBoost.Extractor?.isTurnEditing) {
      const prePrompts = GemiBoost.Utils.getUserQueryElements();
      for (const promptEl of prePrompts) {
        if (GemiBoost.Extractor.isTurnEditing(promptEl)) {
          hasPreEditing = true;
          this.capturePendingEdit(promptEl);
          break;
        }
      }
    }

    // Freeze existing TOC, cache, and stamped dataset.gbQueryIndex while typing inside an inline prompt editor
    if (hasPreEditing && this.lastSignature) {
      return;
    }

    const domItems = GemiBoost.Extractor.extractFromDOM();
    const hasEditingTurn = domItems.some((it) => it.isEditing);

    if (hasEditingTurn) {
      if (
        (!this._pendingEdit || this._pendingEdit.chatId !== chatId || this._pendingEdit.accountScope !== accountScope) &&
        userQuerySelector
      ) {
        const liveEditingPrompts = GemiBoost.Utils.getUserQueryElements();
        const editingEl = liveEditingPrompts.find((el) => GemiBoost.Extractor?.isTurnEditing?.(el));
        if (editingEl) {
          this.capturePendingEdit(editingEl);
        }
      }

      // Freeze existing TOC and cache while the user types inside an inline prompt editor
      if (this.lastSignature) {
        return;
      }

      // First render while already mid-edit (e.g. drawer just opened): render stable fallback without caching
      const fallbackItems =
        (activeCache?.items?.length ? activeCache.items : null) ||
        this._lastStableItems ||
        domItems.filter((it) => !it.isEditing);
      GemiBoost.UI.renderList(fallbackItems, (item) => {
        GemiBoost.UI.navigateToItem(item, () => this.updateCatalog());
      });
      return;
    }

    const pendingEdit =
      this._pendingEdit && this._pendingEdit.chatId === chatId && this._pendingEdit.accountScope === accountScope
        ? this._pendingEdit
        : null;
    this._pendingEdit = null;

    const options = {
      ...this._getScrollContext(),
      pendingEdit
    };
    const mergeResult = GemiBoost.Storage.mergeWithCache(domItems, activeCache, options);

    if (mergeResult.isCorrupted) {
      this.cachedChatData = null;
    } else if (mergeResult.hasChanges && activeCache) {
      activeCache.items = mergeResult.updatedList;
      if (chatId) {
        GemiBoost.Storage.saveChatCache(chatId, mergeResult.updatedList, true, accountScope);
      }
    }

    const finalItems = mergeResult.items;

    // Synchronize canonical queryIndex back onto live DOM nodes monotonically to handle repeated/empty prompts
    const livePrompts = GemiBoost.Utils.getUserQueryElements();
    const turnRoots = finalItems.filter((it) => it.isTurnRoot !== false);
    if (livePrompts.length > 0 && turnRoots.length > 0) {
      let rootCursor = 0;
      const nonEmptyIndices = [];
      for (let pi = 0; pi < livePrompts.length; pi++) {
        const promptEl = livePrompts[pi];
        const text = GemiBoost.Utils ? GemiBoost.Utils.getCleanPromptText(promptEl) : '';
        if (text) {
          let matchIdx = -1;
          for (let ri = rootCursor; ri < turnRoots.length; ri++) {
            if (turnRoots[ri].rawText === text) {
              matchIdx = ri;
              break;
            }
          }
          if (matchIdx !== -1) {
            const match = turnRoots[matchIdx];
            if (typeof match.queryIndex === 'number') {
              promptEl.dataset.gbQueryIndex = String(match.queryIndex);
            }
            rootCursor = matchIdx + 1;
            nonEmptyIndices.push({ domPos: pi, rootPos: matchIdx });
          }
        }
      }
      // Stamp empty-text (attachment-only) live prompts adjacent to and between anchored turns
      if (nonEmptyIndices.length > 0) {
        const firstAnchor = nonEmptyIndices[0];
        for (let offset = 1; offset <= firstAnchor.domPos; offset++) {
          const domPos = firstAnchor.domPos - offset;
          const rootPos = firstAnchor.rootPos - offset;
          if (rootPos >= 0 && turnRoots[rootPos] && !turnRoots[rootPos].rawText && typeof turnRoots[rootPos].queryIndex === 'number') {
            livePrompts[domPos].dataset.gbQueryIndex = String(turnRoots[rootPos].queryIndex);
          }
        }
        for (let i = 1; i < nonEmptyIndices.length; i++) {
          const prev = nonEmptyIndices[i - 1];
          const curr = nonEmptyIndices[i];
          const domGap = curr.domPos - prev.domPos - 1;
          const rootGap = curr.rootPos - prev.rootPos - 1;
          if (domGap > 0 && domGap === rootGap) {
            let allEmptyRoots = true;
            for (let offset = 1; offset <= domGap; offset++) {
              const rt = turnRoots[prev.rootPos + offset];
              if (!rt || rt.rawText) {
                allEmptyRoots = false;
                break;
              }
            }
            if (allEmptyRoots) {
              for (let offset = 1; offset <= domGap; offset++) {
                const domPos = prev.domPos + offset;
                const rt = turnRoots[prev.rootPos + offset];
                if (typeof rt.queryIndex === 'number') {
                  livePrompts[domPos].dataset.gbQueryIndex = String(rt.queryIndex);
                }
              }
            }
          }
        }
        const lastAnchor = nonEmptyIndices[nonEmptyIndices.length - 1];
        for (let domPos = lastAnchor.domPos + 1; domPos < livePrompts.length; domPos++) {
          const rootPos = lastAnchor.rootPos + (domPos - lastAnchor.domPos);
          if (rootPos < turnRoots.length && turnRoots[rootPos] && !turnRoots[rootPos].rawText && typeof turnRoots[rootPos].queryIndex === 'number') {
            livePrompts[domPos].dataset.gbQueryIndex = String(turnRoots[rootPos].queryIndex);
          }
        }
      } else if (turnRoots.length === livePrompts.length) {
        livePrompts.forEach((promptEl, pi) => {
          if (typeof turnRoots[pi].queryIndex === 'number') {
            promptEl.dataset.gbQueryIndex = String(turnRoots[pi].queryIndex);
          }
        });
      }
    }

    if (finalItems.length === 0) {
      this._lastStableItems = [];
      this._lastDomTurnCount = 0;
      if (livePrompts.length === 0) {
        this._lastConfirmedDomSnapshot = null;
      }
      if (this.lastQueryCount === 0 && this.lastSignature === 'empty') return;
      this.lastQueryCount = 0;
      this.lastSignature = 'empty';
      GemiBoost.UI.renderList([], null);
      return;
    }

    const signature = this._buildCatalogSignature(finalItems);
    this._lastStableItems = finalItems;
    this._lastDomTurnCount = livePrompts.length;

    if (chatId && livePrompts.length > 0) {
      this._captureConfirmedDomSnapshot(chatId, accountScope, livePrompts);
    } else if (livePrompts.length === 0) {
      this._lastConfirmedDomSnapshot = null;
    }

    if (this.isCatalogOpen && GemiBoost.UI && GemiBoost.UI.setupScrollSpy) {
      GemiBoost.UI.setupScrollSpy();
      if (GemiBoost.UI.updateActiveItem) {
        GemiBoost.UI.updateActiveItem();
      }
    }

    if (signature === this.lastSignature && finalItems.length === this.lastQueryCount) {
      return;
    }

    this.lastSignature = signature;
    this.lastQueryCount = finalItems.length;

    GemiBoost.UI.renderList(finalItems, (item) => {
      GemiBoost.UI.navigateToItem(item, () => this.updateCatalog());
    });
  },

  // Observe URL route changes and DOM updates in Gemini SPA
  observeDOM: function () {
    this._debouncedUpdate = GemiBoost.Utils.debounce(() => {
      if (GemiBoost.Sync && GemiBoost.Sync.isCurrentlySyncing()) {
        this.mountButton();
        return;
      }
      this.updateCatalog();
      this.mountButton();
    }, GemiBoost.Config.TIMING.DEBOUNCE_DOM_OBSERVER_MS);

    if (!this._routeListenersBound && typeof window !== 'undefined') {
      this._routeListenersBound = true;
      const onRouteEvent = () => {
        if (this._syncRouteIfChanged() && this._debouncedUpdate) {
          this._debouncedUpdate();
        }
      };
      if (window.navigation && typeof window.navigation.addEventListener === 'function') {
        window.navigation.addEventListener('currententrychange', onRouteEvent);
      }
      window.addEventListener('popstate', onRouteEvent);
      window.addEventListener('pageshow', () => {
        GemiBoost.UI?.ensureStylesLoaded?.();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          GemiBoost.UI?.ensureStylesLoaded?.();
        }
      });
    }

    const debouncedCheckNotification = GemiBoost.Utils.debounce(() => {
      if (GemiBoost.Notification) {
        GemiBoost.Notification.checkGenerationState();
      }
    }, 150);

    const observer = new MutationObserver((mutations) => {
      // 1. Detect SPA route navigation
      const routeChanged = this._syncRouteIfChanged();

      // 2. Ensure drawer container is still in DOM (e.g. if Gemini rebuilt main container)
      if (!document.getElementById(GemiBoost.Config.DOM_IDS.CONTAINER)) {
        const mainContainer = document.querySelector(GemiBoost.Config.SELECTORS.MAIN_CONTAINER);
        if (mainContainer) {
          this.createUI();
          this.lastSignature = '';
          this.lastQueryCount = 0;
          this.updateCatalog();

          if (this.isCatalogOpen) {
            const container = document.getElementById(GemiBoost.Config.DOM_IDS.CONTAINER);
            if (container) {
              container.style.transition = 'none';
              container.classList.add('panel-visible');
              void container.offsetHeight;
              container.style.transition = '';
            }
            if (GemiBoost.UI && GemiBoost.UI.setupScrollSpy) {
              GemiBoost.UI.setupScrollSpy();
              GemiBoost.UI.updateActiveItem();
            }
          }
        }
      }

      // 3. Trigger debounced update if nodes were added or removed, and check generation state
      const immersivePanelSelector =
        GemiBoost.Config.SELECTORS.IMMERSIVE_PANEL ||
        'immersive-panel, code-immersive-panel, extended-response-panel';
      const hasImmersivePanelNode = (nodes) => {
        if (!nodes || nodes.length === 0) return false;
        for (const node of nodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches?.(immersivePanelSelector) || node.querySelector?.(immersivePanelSelector)) {
            return true;
          }
        }
        return false;
      };

      let shouldUpdate = routeChanged;
      let shouldCheckNotification = false;
      let shouldSyncCanvasLayout = false;
      for (const mutation of mutations) {
        if (mutation.addedNodes.length > 0 || mutation.removedNodes.length > 0) {
          shouldUpdate = true;
          shouldCheckNotification = true;
          if (
            !shouldSyncCanvasLayout &&
            (hasImmersivePanelNode(mutation.addedNodes) || hasImmersivePanelNode(mutation.removedNodes))
          ) {
            shouldSyncCanvasLayout = true;
          }
          if (shouldSyncCanvasLayout) break;
        }
        if (mutation.type === 'attributes') {
          shouldCheckNotification = true;
          if (mutation.attributeName === 'contenteditable' || mutation.attributeName === 'hidden') {
            shouldUpdate = true;
          }
        }
      }
      if (shouldSyncCanvasLayout && GemiBoost.UI && typeof GemiBoost.UI.syncLayoutState === 'function') {
        GemiBoost.UI.syncLayoutState();
      }
      if (shouldUpdate) {
        let handledImmediately = false;
        if (this._staleRouteSnapshot) {
          this.isDomStaleFromPreviousRoute();
        }

        const curChatId = GemiBoost.Utils.getChatId();
        const curScope = this._getAccountScope();
        const needsFirstSnapshotForRoute = Boolean(
          !this._staleRouteSnapshot &&
          curChatId &&
          (
            !this._lastConfirmedDomSnapshot ||
            this._lastConfirmedDomSnapshot.fromChatId !== curChatId ||
            this._lastConfirmedDomSnapshot.fromAccountScope !== curScope
          )
        );

        if (needsFirstSnapshotForRoute) {
          const livePrompts = GemiBoost.Utils.getUserQueryElements();
          if (livePrompts.length > 0) {
            this._captureConfirmedDomSnapshot(curChatId, curScope, livePrompts);
            if (!GemiBoost.Sync?.isCurrentlySyncing?.()) {
              this._debouncedUpdate?.cancel?.();
              this.updateCatalog();
              this.mountButton();
              handledImmediately = true;
            }
          }
        }

        if (!handledImmediately) {
          this._debouncedUpdate();
        }
      }
      if (shouldCheckNotification) {
        debouncedCheckNotification();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-label', 'data-testid', 'data-test-id', 'contenteditable', 'hidden']
    });
  }
};

// Global alias for backwards compatibility
window.Catalog = GemiBoost.App;

// Auto-initialize when document is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    GemiBoost.App.init();
  });
} else {
  GemiBoost.App.init();
}
