// background.js
// Handles desktop notifications and tab activation for GemiBoost

if (typeof importScripts === 'function' && !globalThis.GemiBoost?.I18n) {
  try {
    importScripts('i18n.js');
  } catch (e) {
    console.warn('[GemiBoost] Failed to import i18n.js in background service worker:', e);
  }
}

function getBgMessage(key, fallback) {
  if (globalThis.GemiBoost?.I18n?.t) {
    return globalThis.GemiBoost.I18n.t(key, null, fallback);
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.i18n?.getMessage) {
      const msg = chrome.i18n.getMessage(key);
      if (msg) return msg;
    }
  } catch (e) {}
  return fallback;
}

const notificationTabs = new Map();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request && request.type === 'GENERATION_COMPLETE') {
    const title = getBgMessage('notificationTitle', 'Generation Complete');
    let messageBody = getBgMessage(
      'notificationMessage',
      'Google Gemini has finished generating a response.'
    );

    if (request.chatTitle) {
      messageBody = `[${request.chatTitle}]\n${messageBody}`;
    }

    let ok = true;
    try {
      chrome.notifications.create(
        {
          type: 'basic',
          iconUrl: 'icons/icon128.png',
          title: title,
          message: messageBody,
          priority: 2
        },
        (notificationId) => {
          if ((typeof chrome !== 'undefined' && chrome.runtime?.lastError) || !notificationId) {
            return;
          }
          if (sender && sender.tab) {
            notificationTabs.set(notificationId, {
              tabId: sender.tab.id,
              windowId: sender.tab.windowId
            });
          }
        }
      );
    } catch (e) {
      ok = false;
      console.error('[GemiBoost] Failed to create notification:', e);
    }

    // Acknowledge synchronously so Promise-based MV3 sendMessage never rejects on port close
    if (typeof sendResponse === 'function') {
      sendResponse({ ok });
    }
  }
});

// Focus the relevant tab and window when user clicks the notification
chrome.notifications.onClicked.addListener((notificationId) => {
  const target = notificationTabs.get(notificationId);
  if (target) {
    if (typeof target.windowId === 'number') {
      try {
        chrome.windows.update(target.windowId, { focused: true });
      } catch (e) {}
    }
    if (typeof target.tabId === 'number') {
      try {
        chrome.tabs.update(target.tabId, { active: true });
      } catch (e) {}
    }
    notificationTabs.delete(notificationId);
  }
  try {
    chrome.notifications.clear(notificationId);
  } catch (e) {}
});

// Clean up stored tab mapping when notification is closed
chrome.notifications.onClosed.addListener((notificationId) => {
  notificationTabs.delete(notificationId);
});
