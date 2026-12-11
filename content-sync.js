// content-sync.js
// Handles full history loading and cancellation for long conversations

window.GemiBoost = window.GemiBoost || {};

GemiBoost.Sync = {
  isSyncing: false,
  abortController: null,
  activeChatId: null,
  activeAccountScope: null,
  activeSilentUI: false,
  _activeSyncPromise: null,
  _resolveActiveSync: null,

  // Check if history synchronization is currently active
  isCurrentlySyncing: function () {
    return this.isSyncing;
  },

  // Wait for an ongoing sync loop to complete or abort (returns { status, items })
  waitForActiveSync: function () {
    if (!this.isSyncing || !this._activeSyncPromise) {
      return Promise.resolve({ status: 'idle', items: null });
    }
    return this._activeSyncPromise;
  },

  // Check whether any loading indicator or spinner is visible near the top of the scroller
  hasTopLoadingIndicator: function (scroller) {
    if (!scroller || typeof scroller.querySelectorAll !== 'function') return false;
    const selector = GemiBoost.Config?.TIMING?.SYNC_SPINNER_SELECTOR || '[role="progressbar"], mat-progress-spinner, mat-spinner';
    const candidates = scroller.querySelectorAll(selector);
    if (!candidates || candidates.length === 0) return false;

    const isRootScroller =
      typeof document !== 'undefined' &&
      (scroller === document.documentElement || scroller === document.body);
    const scrollerTop = isRootScroller
      ? 0
      : (typeof scroller.getBoundingClientRect === 'function' ? scroller.getBoundingClientRect().top : 0);
    const firstQuery = GemiBoost.Utils.getUserQueryElements()[0] || null;
    const firstQueryTop = firstQuery && typeof firstQuery.getBoundingClientRect === 'function'
      ? firstQuery.getBoundingClientRect().top
      : scrollerTop + 220;

    for (const el of candidates) {
      if (typeof el.getBoundingClientRect !== 'function') return true;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 && rect.height <= 0) continue;
      if (rect.top <= Math.max(scrollerTop + 220, firstQueryTop + 10)) {
        return true;
      }
    }
    return false;
  },

  // Determine whether live DOM already holds all turns and full-history scroll sync can be skipped
  checkAlreadySynced: function (cachedData) {
    const chatId = GemiBoost.Utils.getChatId();
    const scroller = GemiBoost.Utils.getChatScrollContainer();
    if (!scroller || !chatId) {
      return { canSkip: false, reason: 'missing-context', domTurnCount: 0, markSynced: false };
    }

    const domQueries = GemiBoost.Utils.getUserQueryElements();
    const domTurnCount = domQueries.length;

    const rpc = GemiBoost.Extractor && GemiBoost.Extractor.getRpcActivity ? GemiBoost.Extractor.getRpcActivity() : null;
    if (rpc && rpc.inFlightCount > 0) {
      return { canSkip: false, reason: 'rpc-active', domTurnCount, markSynced: false };
    }

    if (this.hasTopLoadingIndicator(scroller)) {
      return { canSkip: false, reason: 'spinner-active', domTurnCount, markSynced: false };
    }

    const cachedTurnRoots = cachedData && cachedData.isFullySynced && Array.isArray(cachedData.items)
      ? cachedData.items.filter((it) => it.isTurnRoot !== false)
      : [];
    const cachedTurnCount = cachedTurnRoots.length;

    // 1. Short chat with no scroll overflow
    if (scroller.scrollHeight <= scroller.clientHeight + 50) {
      if (cachedTurnCount === 0 || domTurnCount >= cachedTurnCount) {
        return { canSkip: true, reason: 'no-overflow', domTurnCount, markSynced: domTurnCount > 0 };
      }
    }

    // 2. Overflowing chat backed by verified isFullySynced cache (matching Turn #1 identity + turn count)
    if (cachedTurnCount > 0 && domTurnCount >= cachedTurnCount) {
      const firstDomQuery = domQueries[0];
      const firstDomText = GemiBoost.Utils.getCleanPromptText(firstDomQuery);
      const firstCached = cachedTurnRoots[0];

      let topMatches = false;
      if (firstCached.rawText) {
        topMatches = firstDomText === firstCached.rawText;
      } else {
        // Pure-attachment Turn #1: verify DOM turn has no text and contains attachment nodes
        let hasMedia = false;
        const extractor = GemiBoost.Extractor;
        if (extractor && (typeof extractor.getValidImages === 'function' || typeof extractor.getFileAndQuoteElements === 'function')) {
          const hasImages = typeof extractor.getValidImages === 'function' && extractor.getValidImages(firstDomQuery).length > 0;
          const hasFiles = !hasImages &&
            typeof extractor.getFileAndQuoteElements === 'function' &&
            extractor.getFileAndQuoteElements(firstDomQuery).length > 0;
          hasMedia = hasImages || hasFiles;
        } else if (firstDomQuery.querySelector) {
          const selectors = [
            'img',
            GemiBoost.Config?.SELECTORS?.FILE_CONTAINER,
            GemiBoost.Config?.SELECTORS?.FILE_CARD,
            GemiBoost.Config?.SELECTORS?.QUOTE_CONTAINER
          ].filter(Boolean);
          hasMedia = Boolean(firstDomQuery.querySelector(selectors.join(', ')));
        }
        topMatches = !firstDomText && hasMedia;
      }

      if (topMatches) {
        return { canSkip: true, reason: 'cache-verified', domTurnCount, markSynced: true };
      }
    }

    return { canSkip: false, reason: 'needs-sync', domTurnCount, markSynced: false };
  },

  // Immediately abort any ongoing sync loop (e.g. on route change or cancel click)
  abortSync: function () {
    if (this.isSyncing && this.abortController) {
      this.abortController.abort();
    }
    this.isSyncing = false;
    this.abortController = null;
    this.activeChatId = null;
    this.activeAccountScope = null;

    if (this._resolveActiveSync) {
      this._resolveActiveSync({ status: 'aborted', items: null });
      this._resolveActiveSync = null;
      this._activeSyncPromise = null;
    }

    if (!this.activeSilentUI && GemiBoost.UI) {
      GemiBoost.UI.setSyncButtonState('idle');
      GemiBoost.UI.setToggleSyncingState?.(false);
    }
    this.activeSilentUI = false;
  },

  // Start the adaptive scroll-up sync loop to fetch all virtualized history
  triggerSync: async function (callbacks = {}) {
    const { onBatchLoaded, onComplete, onAborted, silentUI = false, restoreScrollAnchor = null } = callbacks;

    if (this.isSyncing) {
      // Toggle behavior: clicking while syncing cancels the ongoing loop
      this.abortSync();
      if (onAborted) onAborted();
      return;
    }

    const chatId = GemiBoost.Utils.getChatId();
    const accountScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
    const scroller = GemiBoost.Utils.getChatScrollContainer();
    if (!scroller || !chatId) {
      if (onAborted) onAborted();
      return;
    }

    this.isSyncing = true;
    this.activeChatId = chatId;
    this.activeAccountScope = accountScope;
    this.activeSilentUI = !!silentUI;
    this.abortController = new AbortController();
    const controller = this.abortController;
    const signal = controller.signal;
    this._activeSyncPromise = new Promise((resolve) => {
      this._resolveActiveSync = resolve;
    });
    const syncPromise = this._activeSyncPromise;

    let wakeWaiter = null;
    let unsubRpc = () => {};
    let obs = null;
    let syncFailed = false;
    let timedOut = false;

    try {
      // Reset persistent cache for this chat before force-sync
      GemiBoost.Storage.clearChatCache(chatId, undefined, accountScope);

      if (!silentUI && GemiBoost.UI) {
        const loadingTip = GemiBoost.I18n?.t('syncLoading', null, 'Syncing full history... (click to cancel)') || 'Syncing full history... (click to cancel)';
        GemiBoost.UI.setSyncButtonState('syncing', loadingTip);
        GemiBoost.UI.setToggleSyncingState?.(true);
      }

      const initialQueries = GemiBoost.Utils.getUserQueryElements();
      let prevCount = initialQueries.length;
      let prevFirstEl = initialQueries[0] || null;
      let prevFirstSig = GemiBoost.Utils.getFirstQuerySignature
        ? GemiBoost.Utils.getFirstQuerySignature(prevFirstEl)
        : GemiBoost.Utils.getFirstQueryText();
      let batchesLoaded = 0;
      let sawActiveLoadSignal = false;
      let lastActivityTime = Date.now();
      let isCheckingEarlierNotified = false;
      let quietProbeCount = 0;
      let nudgesSinceActivity = 0;

      // Wake up the sleep loop immediately upon DOM batch arrival, RPC completion, or abort
      const notifyWake = () => {
        if (wakeWaiter) {
          const fn = wakeWaiter;
          wakeWaiter = null;
          fn();
        }
      };

      const waitNextPulse = (delayMs) => {
        if (signal.aborted) return Promise.resolve();
        return new Promise((resolve) => {
          let settled = false;
          let timer = null;
          const finish = () => {
            if (settled) return;
            settled = true;
            if (timer !== null) clearTimeout(timer);
            if (wakeWaiter === finish) wakeWaiter = null;
            signal.removeEventListener('abort', finish);
            resolve();
          };
          wakeWaiter = finish;
          signal.addEventListener('abort', finish, { once: true });
          timer = setTimeout(finish, delayMs);
        });
      };

      unsubRpc = GemiBoost.Extractor && GemiBoost.Extractor.onRpcActivityChange
        ? GemiBoost.Extractor.onRpcActivityChange((rpcState) => {
            if (signal.aborted) return;
            if (rpcState.inFlightCount > 0) {
              sawActiveLoadSignal = true;
              lastActivityTime = Date.now();
              quietProbeCount = 0;
              nudgesSinceActivity = 0;
            } else {
              lastActivityTime = Date.now();
              notifyWake();
            }
          })
        : () => {};

      // Continuous MutationObserver to detect newly prepended user queries
      obs = new MutationObserver(() => {
        if (signal.aborted) {
          obs.disconnect();
          return;
        }

        const currQueries = GemiBoost.Utils.getUserQueryElements();
        const currCount = currQueries.length;
        const currFirstEl = currQueries[0] || null;
        const currFirstSig = GemiBoost.Utils.getFirstQuerySignature
          ? GemiBoost.Utils.getFirstQuerySignature(currFirstEl)
          : GemiBoost.Utils.getFirstQueryText();

        // Only genuine new user queries / changed first query count as history loading progress
        if (currCount > 0 && (currCount > prevCount || currFirstEl !== prevFirstEl || (currFirstSig && currFirstSig !== prevFirstSig))) {
          batchesLoaded++;
          quietProbeCount = 0;
          nudgesSinceActivity = 0;
          isCheckingEarlierNotified = false;
          prevCount = currCount;
          prevFirstEl = currFirstEl;
          prevFirstSig = currFirstSig;

          if (onBatchLoaded) onBatchLoaded(currCount);

          if (scroller.scrollTop > 0) {
            scroller.scrollTop = 0;
          }

          if (!silentUI && GemiBoost.UI) {
            const progressTip = GemiBoost.I18n?.t(
              'syncProgress',
              [String(currCount)],
              'Syncing history... ($1 loaded, click to stop)'
            ) || `Syncing history... (${currCount} loaded, click to stop)`;
            GemiBoost.UI.setSyncButtonState('syncing', progressTip);
          }

          // Update activity timestamp after synchronous UI/callback work completes
          lastActivityTime = Date.now();
          notifyWake();
        }
      });

      obs.observe(scroller, { childList: true, subtree: true });

      const timing = GemiBoost.Config.TIMING;
      const maxDurationMs = timing.SYNC_MAX_DURATION_MS || 180000;
      const basePulseMs = timing.SYNC_PULSE_INTERVAL_MS || 120;
      const maxPulseMs = timing.SYNC_PULSE_MAX_INTERVAL_MS || 350;
      const quietInitialMs = timing.SYNC_QUIET_INITIAL_TIMEOUT_MS || 1200;
      const quietAfterBatchMs = timing.SYNC_QUIET_AFTER_BATCH_MS || 1800;
      const quietPer50TurnsMs = timing.SYNC_QUIET_PER_50_TURNS_MS || 450;
      const quietMaxMs = timing.SYNC_QUIET_MAX_TIMEOUT_MS || 3500;
      const minQuietProbes = timing.SYNC_MIN_QUIET_PROBES || 4;
      const maxNudgesPerQuiet = timing.SYNC_MAX_NUDGES_PER_QUIET || 2;
      const startTime = Date.now();
      let reachedQuietEnd = false;

      // Race rAF against a short timeout and AbortSignal so background tabs never hang the sync loop
      const waitFrame = () => {
        if (signal.aborted) return Promise.resolve();
        return new Promise((resolve) => {
          let settled = false;
          let rafId = null;
          let timerId = null;
          const finish = () => {
            if (settled) return;
            settled = true;
            if (rafId !== null && typeof cancelAnimationFrame === 'function') {
              cancelAnimationFrame(rafId);
            }
            if (timerId !== null) clearTimeout(timerId);
            signal.removeEventListener('abort', finish);
            resolve();
          };
          signal.addEventListener('abort', finish, { once: true });
          const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
          if (!isHidden && typeof requestAnimationFrame === 'function') {
            rafId = requestAnimationFrame(finish);
          }
          timerId = setTimeout(finish, 80);
        });
      };

      const dispatchTopScrollSignals = () => {
        scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
        if (typeof WheelEvent === 'function') {
          scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true }));
        }
      };

      while (!signal.aborted && Date.now() - startTime < maxDurationMs) {
        // 1. Probe top scroll boundary cleanly without scrollIntoView reflow spam or continuous visual jitter
        const prevScrollTop = scroller.scrollTop || 0;
        let snappedBackFromOffset = false;

        if (prevScrollTop > 2) {
          scroller.scrollTop = 0;
          snappedBackFromOffset = prevScrollTop > 4 && (scroller.scrollTop || 0) < prevScrollTop;
          dispatchTopScrollSignals();
        } else if (
          scroller.scrollHeight > scroller.clientHeight &&
          nudgesSinceActivity < maxNudgesPerQuiet &&
          (quietProbeCount === 1 || quietProbeCount === 3)
        ) {
          // Targeted cross-frame nudge (at most 2 times per quiet window): move away from top,
          // let browser observe across a frame, then snap back to 0 and dispatch scroll/wheel after landing at 0
          nudgesSinceActivity++;
          const nudgePx = Math.min(80, Math.max(32, Math.floor(scroller.clientHeight * 0.1)));
          scroller.scrollTop = nudgePx;
          await waitFrame();
          if (signal.aborted || this.abortController !== controller || !this.isSyncing) {
            if (!signal.aborted) {
              controller.abort();
            }
            break;
          }
          scroller.scrollTop = 0;
          dispatchTopScrollSignals();
        } else {
          if (prevScrollTop > 0) {
            scroller.scrollTop = 0;
          }
          dispatchTopScrollSignals();
        }

        // 2. Inspect live RPC & DOM loading indicators so slow requests never abort prematurely
        const rpcState = GemiBoost.Extractor && GemiBoost.Extractor.getRpcActivity ? GemiBoost.Extractor.getRpcActivity() : null;
        const rpcActive = Boolean(rpcState && rpcState.inFlightCount > 0);
        const spinnerActive = this.hasTopLoadingIndicator(scroller);

        if (rpcActive || spinnerActive) {
          sawActiveLoadSignal = true;
          lastActivityTime = Date.now();
          quietProbeCount = 0;
          nudgesSinceActivity = 0;
        } else {
          quietProbeCount++;
          if (snappedBackFromOffset && quietProbeCount >= minQuietProbes) {
            // Require at least one settled probe at scrollTop=0 after pulling back from a real scroll offset
            quietProbeCount = minQuietProbes - 1;
          }
        }

        const elapsedSinceActivity = Date.now() - lastActivityTime;

        if (!silentUI && elapsedSinceActivity > 600 && !isCheckingEarlierNotified && GemiBoost.UI) {
          isCheckingEarlierNotified = true;
          const checkingTip = GemiBoost.I18n?.t(
            'syncCheckingTop',
            [String(prevCount)],
            'Syncing history... ($1 loaded, checking top...)'
          ) || `Syncing history... (${prevCount} loaded, checking top...)`;
          GemiBoost.UI.setSyncButtonState('syncing', checkingTip);
        }

        // 3. Adaptive early exit once RPC & DOM settle quietly across multiple top probes
        const dynamicBatchQuietMs = Math.min(
          quietMaxMs,
          quietAfterBatchMs + Math.floor(prevCount / 50) * quietPer50TurnsMs
        );
        const quietThresholdMs = (batchesLoaded > 0 || sawActiveLoadSignal) ? dynamicBatchQuietMs : quietInitialMs;
        if (!rpcActive && !spinnerActive && quietProbeCount >= minQuietProbes && elapsedSinceActivity >= quietThresholdMs) {
          reachedQuietEnd = true;
          break;
        }

        const adaptiveDelayMs = quietProbeCount <= 2
          ? basePulseMs
          : Math.min(maxPulseMs, basePulseMs + quietProbeCount * 50);
        await waitNextPulse(adaptiveDelayMs);
      }

      if (!signal.aborted && !reachedQuietEnd && Date.now() - startTime >= maxDurationMs) {
        timedOut = true;
      }
    } catch (err) {
      syncFailed = true;
      throw err;
    } finally {
      unsubRpc();
      if (obs) obs.disconnect();
      wakeWaiter = null;
      // Guard state cleanup by controller identity so an aborted run never clobbers a newer sync
      if (this.abortController === controller) {
        this.isSyncing = false;
        this.abortController = null;
        this.activeChatId = null;
        this.activeAccountScope = null;
        this.activeSilentUI = false;
        if (!silentUI && GemiBoost.UI) {
          GemiBoost.UI.setToggleSyncingState?.(false);
          if (syncFailed) {
            GemiBoost.UI.setSyncButtonState?.('idle');
          }
        }
      }
      if ((syncFailed || signal.aborted) && this._activeSyncPromise === syncPromise && this._resolveActiveSync) {
        this._resolveActiveSync({ status: 'aborted', items: null });
        this._resolveActiveSync = null;
        this._activeSyncPromise = null;
      }
    }

    if (signal.aborted) {
      if (onAborted) onAborted();
      return;
    }

    let fullDomItems = null;
    try {
      // Restore reading anchor immediately on background export sync
      if (restoreScrollAnchor) {
        GemiBoost.Utils.restoreScrollAnchor(scroller, restoreScrollAnchor);
      }

      // Extract complete list directly from live DOM in top-to-bottom order
      fullDomItems = GemiBoost.Extractor.extractFromDOM();
      const finalTurnCount = fullDomItems.filter((it) => it.isTurnRoot !== false).length;

      if (!silentUI && GemiBoost.UI) {
        if (timedOut) {
          // Do not show a misleading green checkmark if sync stopped due to max duration timeout
          GemiBoost.UI.setSyncButtonState('idle');
        } else {
          const completedTip = GemiBoost.I18n?.t(
            'syncCompleted',
            [String(finalTurnCount)],
            'Synced all $1 prompts'
          ) || `Synced all ${finalTurnCount} prompts`;
          GemiBoost.UI.setSyncButtonState('synced', completedTip);
          if (GemiBoost.UI.scheduleButtonReset) {
            GemiBoost.UI.scheduleButtonReset('sync', GemiBoost.Config.TIMING.SYNC_ICON_FEEDBACK_MS);
          } else {
            setTimeout(() => {
              GemiBoost.UI.setSyncButtonState('idle');
            }, GemiBoost.Config.TIMING.SYNC_ICON_FEEDBACK_MS);
          }
        }
      }
    } catch (err) {
      if (!silentUI && GemiBoost.UI) {
        GemiBoost.UI.setSyncButtonState?.('idle');
        GemiBoost.UI.setToggleSyncingState?.(false);
      }
      if (this._activeSyncPromise === syncPromise && this._resolveActiveSync) {
        this._resolveActiveSync({ status: 'aborted', items: null });
        this._resolveActiveSync = null;
        this._activeSyncPromise = null;
      }
      throw err;
    }

    const syncMeta = { isComplete: !timedOut, timedOut };

    if (this._activeSyncPromise === syncPromise && this._resolveActiveSync) {
      this._resolveActiveSync({ status: timedOut ? 'timeout' : 'completed', items: fullDomItems, ...syncMeta });
      this._resolveActiveSync = null;
      this._activeSyncPromise = null;
    }

    if (onComplete) {
      onComplete(fullDomItems, syncMeta);
    }

    // For manual refresh (no restoreScrollAnchor), pin cleanly to absolute top after heavy DOM extraction & TOC render
    if (!restoreScrollAnchor) {
      const scrollToAbsoluteTop = () => {
        const activeScroller = scroller.isConnected !== false ? scroller : GemiBoost.Utils.getChatScrollContainer();
        if (!activeScroller) return;

        // Abort settle checks if another sync, navigation, route change, or account switch took place
        const isCurrentContextValid = () => {
          if (this.isSyncing) return false;
          if (GemiBoost.UI && GemiBoost.UI._isNavigating) return false;
          if (activeScroller.isConnected === false) return false;
          const curScope = GemiBoost.Utils.getAccountScope ? GemiBoost.Utils.getAccountScope() : 'default';
          return GemiBoost.Utils.getChatId() === chatId && curScope === accountScope;
        };

        if (!isCurrentContextValid()) return;

        activeScroller.scrollTop = 0;
        if (GemiBoost.UI && typeof GemiBoost.UI.updateActiveItem === 'function') {
          GemiBoost.UI.updateActiveItem();
        }

        let userInteracted = false;
        let rafId = null;
        let settleTimer = null;
        const hasWindowEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
        const scrollKeys = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']);

        const cleanup = () => {
          if (typeof activeScroller.removeEventListener === 'function') {
            activeScroller.removeEventListener('wheel', onUserInput);
            activeScroller.removeEventListener('touchstart', onUserInput);
            activeScroller.removeEventListener('pointerdown', onUserInput);
          }
          if (hasWindowEvents && typeof window.removeEventListener === 'function') {
            window.removeEventListener('keydown', onKeyInput, { capture: true });
          }
          if (rafId !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(rafId);
            rafId = null;
          }
          if (settleTimer !== null) {
            clearTimeout(settleTimer);
            settleTimer = null;
          }
        };

        const onUserInput = () => {
          userInteracted = true;
          cleanup();
        };

        const onKeyInput = (e) => {
          const tocContainerId = GemiBoost.Config?.DOM_IDS?.CONTAINER || 'gemiboost-toc-container';
          if (e && e.target && typeof e.target.closest === 'function' && e.target.closest(`#${tocContainerId}`)) {
            return;
          }
          if (!e || !e.key || scrollKeys.has(e.key)) {
            onUserInput();
          }
        };

        if (typeof activeScroller.addEventListener === 'function') {
          activeScroller.addEventListener('wheel', onUserInput, { passive: true, once: true });
          activeScroller.addEventListener('touchstart', onUserInput, { passive: true, once: true });
          activeScroller.addEventListener('pointerdown', onUserInput, { passive: true, once: true });
        }
        if (hasWindowEvents) {
          window.addEventListener('keydown', onKeyInput, { capture: true, passive: true });
        }

        const settleTop = () => {
          if (userInteracted || !isCurrentContextValid()) {
            cleanup();
            return;
          }
          if ((activeScroller.scrollTop || 0) > 0) {
            activeScroller.scrollTop = 0;
          }
          if (GemiBoost.UI && typeof GemiBoost.UI.updateActiveItem === 'function') {
            GemiBoost.UI.updateActiveItem();
          }
        };

        if (typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            settleTop();
          });
        }

        settleTimer = setTimeout(() => {
          settleTimer = null;
          settleTop();
          cleanup();
        }, 180);
      };

      scrollToAbsoluteTop();
    }
  }
};
