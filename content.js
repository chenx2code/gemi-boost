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
  _justSavedSyncCache: false,

  // Initialize extension on page load
  init: function () {
    console.log('GemiBoost: Initializing content script...');
    if (GemiBoost.Notification) {
      GemiBoost.Notification.init();
    }
    if (GemiBoost.Extractor && GemiBoost.Extractor.setOnImageFilenamesUpdated) {
      GemiBoost.Extractor.setOnImageFilenamesUpdated(() => {
        const scheduledUrl = this.currentUrl;
        if (this._metadataUpdateTimer) {
          clearTimeout(this._metadataUpdateTimer);
        }
        this._metadataUpdateTimer = setTimeout(() => {
          this._metadataUpdateTimer = null;
          if (this.currentUrl === scheduledUrl) {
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
      this.createUI();
      this.mountButton();
      this.observeDOM();

      // Quick retry mounting toggle button as soon as Angular renders toolbar
      this._scheduleMountButtonRetries(0);

      const chatId = GemiBoost.Utils.getChatId();
      const accountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
      if (chatId) {
        GemiBoost.Storage.loadChatCache(chatId, (cached) => {
          const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
          if (GemiBoost.Utils.getChatId() !== chatId || curScope !== accountScope) return;
          if (cached && cached.items && cached.items.length > 0) {
            this.cachedChatData = cached;
            this.updateCatalog();
          }
        }, accountScope);
      }
      setTimeout(() => this.updateCatalog(), 1000);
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
    if (!GemiBoost.Exporter || !GemiBoost.Exporter.exportToObsidian) return;

    if (!GemiBoost.Storage || !GemiBoost.Storage.loadExportSettings) {
      GemiBoost.Exporter.exportToObsidian();
      return;
    }

    GemiBoost.Storage.loadExportSettings((settings) => {
      if (settings && settings.obsidianPromptFolder && GemiBoost.UI && GemiBoost.UI.showObsidianModal) {
        const title = GemiBoost.Extractor ? GemiBoost.Extractor.extractChatTitle() : '';
        const defaultFolder = (settings.obsidianFolderHistory && settings.obsidianFolderHistory[0]) || settings.obsidianFolder || 'Gemini';
        const historyFolders = settings.obsidianFolderHistory || [];

        GemiBoost.UI.showObsidianModal({
          title,
          defaultFolder,
          historyFolders,
          onConfirm: ({ folder, title: chosenTitle, setAsDefault }) => {
            if (setAsDefault) {
              // Persist as new default folder and turn off prompt mode
              const updatedSettings = {
                ...settings,
                obsidianFolder: folder,
                obsidianPromptFolder: false
              };
              let history = Array.isArray(settings.obsidianFolderHistory) ? settings.obsidianFolderHistory.slice() : ['Gemini'];
              history = [folder, ...history.filter((f) => f.toLowerCase() !== folder.toLowerCase())].slice(0, 5);
              updatedSettings.obsidianFolderHistory = history;

              if (GemiBoost.Storage.saveExportSettings) {
                GemiBoost.Storage.saveExportSettings(updatedSettings, () => {
                  GemiBoost.Exporter.exportToObsidian({ folder, title: chosenTitle });
                });
              } else {
                GemiBoost.Exporter.exportToObsidian({ folder, title: chosenTitle });
              }
            } else {
              if (GemiBoost.Storage.addObsidianFolderHistory) {
                GemiBoost.Storage.addObsidianFolderHistory(folder);
              }
              GemiBoost.Exporter.exportToObsidian({ folder, title: chosenTitle });
            }
          }
        });
      } else {
        GemiBoost.Exporter.exportToObsidian();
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
    if (GemiBoost.Sync && GemiBoost.Sync.isCurrentlySyncing()) {
      GemiBoost.Sync.abortSync();
      this.updateCatalog();
      return;
    }

    const startFullSync = () => {
      const syncChatId = GemiBoost.Utils.getChatId();
      const syncAccountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
      this.cachedChatData = null;
      this.lastSignature = '';
      this.lastQueryCount = 0;
      this._lastStableItems = null;
      this._lastDomTurnCount = 0;
      this._pendingEdit = null;
      this._justSavedSyncCache = false;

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
            const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
            if (
              this.isCatalogOpen &&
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
          const curAccountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
          if (curChatId !== syncChatId || curAccountScope !== syncAccountScope) return;

          const isComplete = meta?.isComplete !== false;
          const hasEditing = Array.isArray(fullItems) && fullItems.some((it) => it.isEditing);
          if (isComplete && curChatId && fullItems && fullItems.length > 0 && !hasEditing && GemiBoost.Storage) {
            GemiBoost.Storage.saveChatCache(curChatId, fullItems, true, curAccountScope);
            this._justSavedSyncCache = true;
          }
          if (isComplete && !hasEditing) {
            this.cachedChatData = {
              version: GemiBoost.Config ? GemiBoost.Config.CACHE_VERSION : 7,
              items: fullItems,
              isFullySynced: true,
              updatedAt: Date.now()
            };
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
      if (GemiBoost.Sync && GemiBoost.Sync.checkAlreadySynced) {
        const check = GemiBoost.Sync.checkAlreadySynced(cachedData);
        if (check.canSkip) {
          const domItems = GemiBoost.Extractor ? GemiBoost.Extractor.extractFromDOM() : [];
          const chatId = GemiBoost.Utils.getChatId();
          const accountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
          const finalTurnCount = domItems.filter((it) => it.isTurnRoot !== false).length;
          const hasEditing = domItems.some((it) => it.isEditing);

          if (check.markSynced && chatId && domItems.length > 0 && !hasEditing) {
            this.cachedChatData = {
              version: GemiBoost.Config ? GemiBoost.Config.CACHE_VERSION : 7,
              items: domItems,
              isFullySynced: true,
              updatedAt: Date.now()
            };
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

    if (this.cachedChatData) {
      evaluateSync(this.cachedChatData);
      return;
    }

    const chatId = GemiBoost.Utils.getChatId();
    const accountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
    if (chatId && GemiBoost.Storage && GemiBoost.Storage.loadChatCache) {
      GemiBoost.Storage.loadChatCache(chatId, (cached) => {
        const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
        if (GemiBoost.Utils.getChatId() !== chatId || curScope !== accountScope) return;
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
    const chatId = GemiBoost.Utils?.getChatId?.();
    const accountScope = GemiBoost.Utils?.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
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

    const rawBaseline = this.cachedChatData?.items?.length ? this.cachedChatData.items : null;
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
    const skipSyncSave = !!this._justSavedSyncCache;
    this._justSavedSyncCache = false;
    const list = document.getElementById(GemiBoost.Config.DOM_IDS.LIST);
    if (!list) return;

    const chatId = GemiBoost.Utils?.getChatId?.();
    const accountScope = GemiBoost.Utils?.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
    const userQuerySelector = GemiBoost.Config.SELECTORS.USER_QUERY;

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
        (this.cachedChatData?.items?.length ? this.cachedChatData.items : null) ||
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
    const mergeResult = GemiBoost.Storage.mergeWithCache(domItems, this.cachedChatData, options);

    let savedInThisPass = skipSyncSave;
    if (mergeResult.isCorrupted) {
      this.cachedChatData = null;
    } else if (mergeResult.hasChanges && this.cachedChatData) {
      this.cachedChatData.items = mergeResult.updatedList;
      if (chatId) {
        GemiBoost.Storage.saveChatCache(chatId, mergeResult.updatedList, true, accountScope);
        savedInThisPass = true;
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
      if (this.lastQueryCount === 0 && this.lastSignature === 'empty') return;
      this.lastQueryCount = 0;
      this.lastSignature = 'empty';
      GemiBoost.UI.renderList([], null);
      return;
    }

    const signature = finalItems
      .map((it) => `${it.queryIndex}:${it.type}:${it.isTurnRoot !== false ? 1 : 0}:${it.subIndex ?? ''}:${it.display}:${it.rawText || ''}`)
      .join('|');
    this._lastStableItems = finalItems;
    this._lastDomTurnCount = livePrompts.length;

    if (this.isCatalogOpen && GemiBoost.UI && GemiBoost.UI.setupScrollSpy) {
      const rebound = GemiBoost.UI.setupScrollSpy();
      if (rebound && GemiBoost.UI.updateActiveItem) {
        GemiBoost.UI.updateActiveItem();
      }
    }

    if (signature === this.lastSignature && finalItems.length === this.lastQueryCount) {
      return;
    }

    this.lastSignature = signature;
    this.lastQueryCount = finalItems.length;

    // Persist cache updates only once per pass if this chat was already fully synced
    if (!savedInThisPass && chatId && this.cachedChatData?.isFullySynced && !GemiBoost.Sync.isCurrentlySyncing()) {
      GemiBoost.Storage.saveChatCache(chatId, finalItems, true, accountScope);
    }

    GemiBoost.UI.renderList(finalItems, (item) => {
      GemiBoost.UI.navigateToItem(item, () => this.updateCatalog());
    });
  },

  // Observe URL route changes and DOM updates in Gemini SPA
  observeDOM: function () {
    const debouncedUpdate = GemiBoost.Utils.debounce(() => {
      if (GemiBoost.Sync && GemiBoost.Sync.isCurrentlySyncing()) {
        this.mountButton();
        return;
      }
      this.updateCatalog();
      this.mountButton();
    }, GemiBoost.Config.TIMING.DEBOUNCE_DOM_OBSERVER_MS);

    const debouncedCheckNotification = GemiBoost.Utils.debounce(() => {
      if (GemiBoost.Notification) {
        GemiBoost.Notification.checkGenerationState();
      }
    }, 150);

    const observer = new MutationObserver((mutations) => {
      let routeChanged = false;
      // 1. Detect SPA route navigation
      if (this.currentUrl !== location.href) {
        this.currentUrl = location.href;
        routeChanged = true;

        if (this._metadataUpdateTimer) {
          clearTimeout(this._metadataUpdateTimer);
          this._metadataUpdateTimer = null;
        }
        if (this._mountRetryTimer) {
          clearTimeout(this._mountRetryTimer);
          this._mountRetryTimer = null;
        }

        // Reset notification state so navigation doesn't trigger false alerts
        if (GemiBoost.Notification) {
          GemiBoost.Notification.resetState();
        }

        // Immediately abort any background sync from previous chat and detach stale scroll spy listener
        GemiBoost.Sync.abortSync();
        if (GemiBoost.UI && GemiBoost.UI.teardownScrollSpy) {
          GemiBoost.UI.teardownScrollSpy();
        }

        this.lastSignature = '';
        this.lastQueryCount = 0;
        this.cachedChatData = null;
        this._lastStableItems = null;
        this._lastDomTurnCount = 0;
        this._pendingEdit = null;
        this._justSavedSyncCache = false;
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

        const newChatId = GemiBoost.Utils.getChatId();
        const newAccountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
        if (newChatId) {
          GemiBoost.Storage.loadChatCache(newChatId, (cached) => {
            const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
            if (GemiBoost.Utils.getChatId() !== newChatId || curScope !== newAccountScope) return;
            if (cached && cached.items && cached.items.length > 0) {
              this.cachedChatData = cached;
              this.updateCatalog();
            }
          }, newAccountScope);
        }
        this.mountButton();
        this._scheduleMountButtonRetries(0);
      }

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
      let shouldUpdate = routeChanged;
      let shouldCheckNotification = false;
      for (const mutation of mutations) {
        if (mutation.addedNodes.length > 0 || mutation.removedNodes.length > 0) {
          shouldUpdate = true;
          shouldCheckNotification = true;
          break;
        }
        if (mutation.type === 'attributes') {
          shouldCheckNotification = true;
          if (mutation.attributeName === 'contenteditable' || mutation.attributeName === 'hidden') {
            shouldUpdate = true;
          }
        }
      }
      if (shouldUpdate) {
        debouncedUpdate();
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
