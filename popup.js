// popup.js
// Handles reading, saving, and internationalizing GemiBoost settings in Google Material style

const CONFIG_SETTINGS = window.GemiBoost?.Config?.SETTINGS;
const STORAGE_KEY = CONFIG_SETTINGS?.STORAGE_KEY || 'gemiboost_export_settings';
const DEFAULT_SETTINGS = CONFIG_SETTINGS?.DEFAULTS || {
  includeLink: false,
  includeAccount: false,
  includeThinking: false,
  includePromptNumber: true,
  enableNotifications: true,
  obsidianFolder: 'Gemini',
  obsidianVault: '',
  obsidianPromptFolder: true
};

document.addEventListener('DOMContentLoaded', () => {
  const t = (key, fallback) =>
    window.GemiBoost?.I18n?.t ? window.GemiBoost.I18n.t(key, null, fallback) : fallback;

  const linkToggle = document.getElementById('includeLink');
  const accountToggle = document.getElementById('includeAccount');
  const thinkingToggle = document.getElementById('includeThinking');
  const promptNumberToggle = document.getElementById('includePromptNumber');
  const notificationsToggle = document.getElementById('enableNotifications');
  const versionChip = document.getElementById('versionChip');
  const obsidianPromptFolder = document.getElementById('obsidianPromptFolder');
  const obsidianFolderRow = document.getElementById('obsidianFolderRow');
  const obsidianFolder = document.getElementById('obsidianFolder');
  const obsidianVault = document.getElementById('obsidianVault');
  const statusIndicator = document.getElementById('statusIndicator');
  const statusText = document.getElementById('statusText');
  const repoLink = document.getElementById('repoLink');

  // Apply Chrome _locales localization to declarative popup elements
  if (window.GemiBoost?.I18n?.applyToDocument) {
    window.GemiBoost.I18n.applyToDocument(document);
  }
  const autoSaveText = t('autoSaveText', 'Changes saved automatically');
  const savedFeedbackText = t('savedFeedback', 'Settings saved');
  if (statusText) statusText.textContent = autoSaveText;

  // Retrieve version and homepage URL dynamically from extension manifest
  try {
    const manifest = typeof chrome !== 'undefined' && chrome.runtime?.getManifest ? chrome.runtime.getManifest() : null;
    if (versionChip && manifest && manifest.version) {
      versionChip.textContent = `v${manifest.version}`;
    }
    if (repoLink && manifest && typeof manifest.homepage_url === 'string' && /^https?:\/\//i.test(manifest.homepage_url)) {
      repoLink.href = manifest.homepage_url;
    }
  } catch (e) {
    // Fallback kept from HTML
  }

  // Material Design 3 disabled state handler for dependent target folder field
  const updateFolderRowDisabledState = (isPromptMode) => {
    if (obsidianFolderRow && obsidianFolder) {
      if (isPromptMode) {
        obsidianFolderRow.classList.add('is-disabled');
        obsidianFolder.disabled = true;
      } else {
        obsidianFolderRow.classList.remove('is-disabled');
        obsidianFolder.disabled = false;
      }
    }
  };

  // Populate UI inputs from settings object
  const applySettingsToUI = (settings) => {
    if (linkToggle) linkToggle.checked = !!settings.includeLink;
    if (accountToggle) accountToggle.checked = !!settings.includeAccount;
    if (thinkingToggle) thinkingToggle.checked = !!settings.includeThinking;
    if (promptNumberToggle) promptNumberToggle.checked = !!settings.includePromptNumber;
    if (notificationsToggle) notificationsToggle.checked = settings.enableNotifications !== undefined ? !!settings.enableNotifications : true;
    const isPrompt = !!settings.obsidianPromptFolder;
    if (obsidianPromptFolder) obsidianPromptFolder.checked = isPrompt;
    if (obsidianFolder) obsidianFolder.value = settings.obsidianFolder || DEFAULT_SETTINGS.obsidianFolder || 'Gemini';
    if (obsidianVault) obsidianVault.value = settings.obsidianVault || '';
    updateFolderRowDisabledState(isPrompt);
  };

  // Load preferences from local storage cache
  const storage =
    typeof chrome !== 'undefined' && chrome.storage
      ? chrome.storage.local || chrome.storage.sync
      : null;

  if (storage) {
    storage.get([STORAGE_KEY, 'includeLink', 'includeAccount', 'includeThinking', 'includePromptNumber', 'enableNotifications', 'obsidianFolder', 'obsidianVault', 'obsidianPromptFolder'], (res) => {
      let settings = DEFAULT_SETTINGS;
      if (res && res[STORAGE_KEY] && typeof res[STORAGE_KEY] === 'object') {
        settings = { ...DEFAULT_SETTINGS, ...res[STORAGE_KEY] };
      } else if (res) {
        settings = {
          includeLink: res.includeLink !== undefined ? !!res.includeLink : DEFAULT_SETTINGS.includeLink,
          includeAccount: res.includeAccount !== undefined ? !!res.includeAccount : DEFAULT_SETTINGS.includeAccount,
          includeThinking: res.includeThinking !== undefined ? !!res.includeThinking : DEFAULT_SETTINGS.includeThinking,
          includePromptNumber: res.includePromptNumber !== undefined ? !!res.includePromptNumber : DEFAULT_SETTINGS.includePromptNumber,
          enableNotifications: res.enableNotifications !== undefined ? !!res.enableNotifications : DEFAULT_SETTINGS.enableNotifications,
          obsidianFolder: res.obsidianFolder !== undefined ? String(res.obsidianFolder) : DEFAULT_SETTINGS.obsidianFolder,
          obsidianVault: res.obsidianVault !== undefined ? String(res.obsidianVault) : DEFAULT_SETTINGS.obsidianVault,
          obsidianPromptFolder: res.obsidianPromptFolder !== undefined ? !!res.obsidianPromptFolder : DEFAULT_SETTINGS.obsidianPromptFolder
        };
      }
      applySettingsToUI(settings);
    });
  } else {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const items = raw ? JSON.parse(raw) : DEFAULT_SETTINGS;
      applySettingsToUI(items);
    } catch (e) {
      applySettingsToUI(DEFAULT_SETTINGS);
    }
  }

  // Save feedback timer handle
  let feedbackTimer = null;

  const showSavedFeedback = () => {
    if (!statusIndicator || !statusText) return;
    statusIndicator.classList.add('saved');
    statusText.textContent = savedFeedbackText;

    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      statusIndicator.classList.remove('saved');
      statusText.textContent = autoSaveText;
    }, 1500);
  };

  // Save preferences on change
  const saveSettings = () => {
    const newSettings = {
      includeLink: linkToggle ? linkToggle.checked : false,
      includeAccount: accountToggle ? accountToggle.checked : false,
      includeThinking: thinkingToggle ? thinkingToggle.checked : false,
      includePromptNumber: promptNumberToggle ? promptNumberToggle.checked : false,
      enableNotifications: notificationsToggle ? notificationsToggle.checked : true,
      obsidianPromptFolder: obsidianPromptFolder ? obsidianPromptFolder.checked : true,
      obsidianFolder: obsidianFolder ? obsidianFolder.value.trim() || 'Gemini' : 'Gemini',
      obsidianVault: obsidianVault ? obsidianVault.value.trim() : ''
    };

    if (typeof chrome !== 'undefined' && chrome.storage) {
      const targetStorage = chrome.storage.local || chrome.storage.sync;
      targetStorage.set({ [STORAGE_KEY]: newSettings, ...newSettings }, () => {
        if (chrome.storage.sync && targetStorage !== chrome.storage.sync) {
          try {
            chrome.storage.sync.set({ [STORAGE_KEY]: newSettings, ...newSettings });
          } catch (e) {}
        }
        showSavedFeedback();
      });
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newSettings));
      } catch (e) {}
      showSavedFeedback();
    }
  };

  if (linkToggle) linkToggle.addEventListener('change', saveSettings);
  if (accountToggle) accountToggle.addEventListener('change', saveSettings);
  if (thinkingToggle) thinkingToggle.addEventListener('change', saveSettings);
  if (promptNumberToggle) promptNumberToggle.addEventListener('change', saveSettings);
  if (notificationsToggle) notificationsToggle.addEventListener('change', saveSettings);
  if (obsidianPromptFolder) {
    obsidianPromptFolder.addEventListener('change', () => {
      updateFolderRowDisabledState(obsidianPromptFolder.checked);
      saveSettings();
    });
  }
  if (obsidianFolder) {
    obsidianFolder.addEventListener('change', saveSettings);
    obsidianFolder.addEventListener('blur', saveSettings);
  }
  if (obsidianVault) {
    obsidianVault.addEventListener('change', saveSettings);
    obsidianVault.addEventListener('blur', saveSettings);
  }
});
