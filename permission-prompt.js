// permission-prompt.js
// Handles synchronous host permission request inside an extension popup window and reports outcome cleanly

document.addEventListener('DOMContentLoaded', () => {
  const IMAGE_HOST_ORIGINS = window.GemiBoost?.Config?.IMAGE_HOST_ORIGINS || [
    'https://*.googleusercontent.com/*',
    'https://lh3.google.com/*'
  ];

  if (window.GemiBoost?.I18n?.applyToDocument) {
    window.GemiBoost.I18n.applyToDocument(document);
  }

  const platformStr = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  if (!/mac/i.test(platformStr)) {
    document.body.classList.add('platform-win');
  }

  const params = new URLSearchParams(window.location.search || '');
  const requestId = params.get('requestId') || '';

  const allowBtn = document.getElementById('allowBtn');
  const denyBtn = document.getElementById('denyBtn');
  const declinedMsg = document.getElementById('declinedMsg');
  let isResolving = false;

  const fitWindowHeight = () => {
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
    raf(() => {
      try {
        if (typeof chrome === 'undefined' || !chrome.windows?.getCurrent || !chrome.windows?.update) return;
        const contentH = document.documentElement?.scrollHeight || 0;
        if (contentH <= 0) return;
        const rawFrameDiff = (window.outerHeight || 0) - (window.innerHeight || 0);
        const frameH = rawFrameDiff > 0 && rawFrameDiff < 140 ? rawFrameDiff : 38;
        const targetH = Math.min(420, Math.max(200, Math.ceil(contentH + frameH)));
        chrome.windows.getCurrent((win) => {
          if (chrome.runtime?.lastError || !win || typeof win.id !== 'number') return;
          if (Math.abs((win.height || 0) - targetH) > 4) {
            chrome.windows.update(win.id, { height: targetH });
          }
        });
      } catch (e) {}
    });
  };

  // Notify background service worker and wait briefly before closing so session state is cleared prior to onRemoved
  const resolveAndClose = (outcome) => {
    if (isResolving) return;
    isResolving = true;
    if (allowBtn) allowBtn.disabled = true;
    if (denyBtn) denyBtn.disabled = true;

    let closed = false;
    const closeSelf = () => {
      if (closed) return;
      closed = true;
      window.close();
    };

    const fallbackTimer = setTimeout(closeSelf, 900);
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage(
          { type: 'RESOLVE_IMAGE_PERMISSION_PROMPT', requestId, outcome },
          () => {
            void chrome.runtime?.lastError;
            clearTimeout(fallbackTimer);
            closeSelf();
          }
        );
      } else {
        clearTimeout(fallbackTimer);
        closeSelf();
      }
    } catch (e) {
      clearTimeout(fallbackTimer);
      closeSelf();
    }
  };

  const showDeclinedBanner = () => {
    if (declinedMsg) {
      declinedMsg.classList.remove('hidden');
    }
    fitWindowHeight();
  };

  // Auto-resolve immediately if permission was already granted concurrently
  if (typeof chrome !== 'undefined' && chrome.permissions?.contains) {
    try {
      chrome.permissions.contains({ origins: IMAGE_HOST_ORIGINS }, (granted) => {
        if (!chrome.runtime?.lastError && granted) {
          resolveAndClose('granted');
          return;
        }
        fitWindowHeight();
      });
    } catch (e) {
      fitWindowHeight();
    }
  } else {
    fitWindowHeight();
  }

  if (allowBtn) {
    allowBtn.addEventListener('click', () => {
      if (isResolving) return;
      if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
        showDeclinedBanner();
        return;
      }
      // Must call chrome.permissions.request synchronously inside the click handler to retain the user gesture
      try {
        chrome.permissions.request({ origins: IMAGE_HOST_ORIGINS }, (granted) => {
          if (!chrome.runtime?.lastError && granted) {
            resolveAndClose('granted');
          } else {
            showDeclinedBanner();
          }
        });
      } catch (e) {
        showDeclinedBanner();
      }
    });
  }

  if (denyBtn) {
    denyBtn.addEventListener('click', () => {
      resolveAndClose('denied');
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !isResolving) {
      window.close();
    }
  });
});
