// popup.js
// Handles reading, saving, permission requests, and internationalizing GemiBoost settings in Google Material style

const CONFIG_SETTINGS = window.GemiBoost?.Config?.SETTINGS;
const STORAGE_KEY = CONFIG_SETTINGS?.STORAGE_KEY || 'gemiboost_export_settings';
const IMAGE_HOST_ORIGINS = window.GemiBoost?.Config?.IMAGE_HOST_ORIGINS || [
  'https://*.googleusercontent.com/*',
  'https://lh3.google.com/*'
];
const DEFAULT_SETTINGS = CONFIG_SETTINGS?.DEFAULTS || {
  includeLink: false,
  includeAccount: false,
  includePromptNumber: true,
  bundleAssets: true,
  includeVideosInZip: true,
  enableNotifications: true,
  obsidianFolder: 'Gemini',
  obsidianVault: '',
  obsidianSilent: true,
  obsidianPromptFolder: true,
  obsidianFolderHistory: ['Gemini']
};

document.addEventListener('DOMContentLoaded', () => {
  const t = (key, fallback) =>
    window.GemiBoost?.I18n?.t ? window.GemiBoost.I18n.t(key, null, fallback) : fallback;

  const linkToggle = document.getElementById('includeLink');
  const accountToggle = document.getElementById('includeAccount');
  const promptNumberToggle = document.getElementById('includePromptNumber');
  const bundleAssetsToggle = document.getElementById('bundleAssets');
  const includeVideosRow = document.getElementById('includeVideosRow');
  const includeVideosToggle = document.getElementById('includeVideosInZip');
  const imagePermRow = document.getElementById('imagePermRow');
  const imagePermStatus = document.getElementById('imagePermStatus');
  const grantImagePermBtn = document.getElementById('grantImagePermBtn');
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

  let hasImageHostPerm = false;

  const updateImagePermUI = (granted) => {
    hasImageHostPerm = Boolean(granted);
    if (imagePermStatus) {
      imagePermStatus.textContent = hasImageHostPerm
        ? t('imagePermGrantedDesc', 'Allowed: full-res Google images will be packed')
        : t('imagePermMissingDesc', 'Browser permission to save generated images locally');
    }
    if (grantImagePermBtn) {
      grantImagePermBtn.textContent = hasImageHostPerm
        ? t('imagePermGrantedBtn', 'Allowed')
        : t('imagePermGrantBtn', 'Allow');
      grantImagePermBtn.disabled = hasImageHostPerm;
      grantImagePermBtn.classList.toggle('is-granted', hasImageHostPerm);
    }
  };

  if (typeof chrome !== 'undefined' && chrome.permissions?.contains) {
    try {
      chrome.permissions.contains({ origins: IMAGE_HOST_ORIGINS }, (granted) => {
        if (!chrome.runtime?.lastError) {
          updateImagePermUI(granted);
        }
      });
    } catch (e) {}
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

  // Disable dependent video/permission rows when ZIP bundling is turned off
  const updateBundleDependentRowsState = (isBundleEnabled) => {
    if (includeVideosRow && includeVideosToggle) {
      includeVideosRow.classList.toggle('is-disabled', !isBundleEnabled);
      includeVideosToggle.disabled = !isBundleEnabled;
    }
    if (imagePermRow) {
      imagePermRow.classList.toggle('is-disabled', !isBundleEnabled);
    }
  };

  const allControls = [
    linkToggle,
    accountToggle,
    promptNumberToggle,
    bundleAssetsToggle,
    includeVideosToggle,
    notificationsToggle,
    obsidianPromptFolder,
    obsidianFolder,
    obsidianVault
  ].filter(Boolean);

  const setControlsBootDisabled = (disabled) => {
    allControls.forEach((ctrl) => {
      ctrl.disabled = disabled;
    });
  };

  // Populate UI inputs from settings object (skipping keys already edited by user before async load)
  const applySettingsToUI = (settings, skipKeys = null) => {
    const canSet = (k) => !skipKeys || !skipKeys.has(k);
    if (linkToggle && canSet('includeLink')) linkToggle.checked = !!settings.includeLink;
    if (accountToggle && canSet('includeAccount')) accountToggle.checked = !!settings.includeAccount;
    if (promptNumberToggle && canSet('includePromptNumber')) promptNumberToggle.checked = !!settings.includePromptNumber;
    const isBundle = bundleAssetsToggle && !canSet('bundleAssets')
      ? bundleAssetsToggle.checked
      : (settings.bundleAssets !== undefined ? !!settings.bundleAssets : true);
    if (bundleAssetsToggle && canSet('bundleAssets')) bundleAssetsToggle.checked = isBundle;
    if (includeVideosToggle && canSet('includeVideosInZip')) {
      includeVideosToggle.checked = settings.includeVideosInZip !== undefined ? !!settings.includeVideosInZip : true;
    }
    if (notificationsToggle && canSet('enableNotifications')) {
      notificationsToggle.checked = settings.enableNotifications !== undefined ? !!settings.enableNotifications : true;
    }
    const isPrompt = obsidianPromptFolder && !canSet('obsidianPromptFolder')
      ? obsidianPromptFolder.checked
      : !!settings.obsidianPromptFolder;
    if (obsidianPromptFolder && canSet('obsidianPromptFolder')) obsidianPromptFolder.checked = isPrompt;
    if (obsidianFolder && canSet('obsidianFolder')) {
      obsidianFolder.value = settings.obsidianFolder || DEFAULT_SETTINGS.obsidianFolder || 'Gemini';
    }
    if (obsidianVault && canSet('obsidianVault')) obsidianVault.value = settings.obsidianVault || '';
    setControlsBootDisabled(false);
    updateFolderRowDisabledState(isPrompt);
    updateBundleDependentRowsState(isBundle);
  };

  // Track non-popup settings (e.g. obsidianFolderHistory, obsidianSilent) so toggling UI options preserves them
  let preservedSettings = {
    obsidianSilent: DEFAULT_SETTINGS.obsidianSilent !== undefined ? !!DEFAULT_SETTINGS.obsidianSilent : true,
    obsidianFolderHistory: Array.isArray(DEFAULT_SETTINGS.obsidianFolderHistory)
      ? DEFAULT_SETTINGS.obsidianFolderHistory.slice()
      : ['Gemini']
  };

  const syncPreservedFromSource = (primary, secondary) => {
    if (primary && primary.obsidianSilent !== undefined) {
      preservedSettings.obsidianSilent = !!primary.obsidianSilent;
    } else if (secondary && secondary.obsidianSilent !== undefined) {
      preservedSettings.obsidianSilent = !!secondary.obsidianSilent;
    }

    if (primary && Array.isArray(primary.obsidianFolderHistory)) {
      preservedSettings.obsidianFolderHistory = primary.obsidianFolderHistory.slice();
    } else if (secondary && Array.isArray(secondary.obsidianFolderHistory)) {
      preservedSettings.obsidianFolderHistory = secondary.obsidianFolderHistory.slice();
    }
  };

  const LEGACY_FLAT_KEYS = Array.isArray(CONFIG_SETTINGS?.LEGACY_KEYS)
    ? CONFIG_SETTINGS.LEGACY_KEYS
    : [
        'includeLink',
        'includeAccount',
        'includePromptNumber',
        'enableNotifications',
        'obsidianFolder',
        'obsidianVault',
        'obsidianSilent',
        'obsidianPromptFolder',
        'obsidianFolderHistory'
      ];

  const ALL_STORAGE_KEYS = [STORAGE_KEY, ...LEGACY_FLAT_KEYS];

  // Load preferences from local storage cache
  const storage =
    typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local
      ? chrome.storage.local
      : null;
  let initialLoadDone = !storage;
  let legacyCleanupPending = false;
  const dirtyKeys = new Set();

  if (storage) {
    setControlsBootDisabled(true);
  }

  const cleanupLegacyFlatKeys = (keysToRemove) => {
    if (!storage || !Array.isArray(keysToRemove) || keysToRemove.length === 0) {
      legacyCleanupPending = false;
      return;
    }
    storage.remove(keysToRemove, () => {
      if (typeof chrome === 'undefined' || !chrome.runtime?.lastError) {
        legacyCleanupPending = false;
      }
    });
  };

  const parseStorageResult = (res, autoMigrate = true) => {
    let settings = { ...DEFAULT_SETTINGS };
    const presentLegacyKeys = res
      ? LEGACY_FLAT_KEYS.filter((lk) => Object.prototype.hasOwnProperty.call(res, lk))
      : [];
    legacyCleanupPending = presentLegacyKeys.length > 0;

    if (res && res[STORAGE_KEY] && typeof res[STORAGE_KEY] === 'object') {
      settings = { ...DEFAULT_SETTINGS, ...res[STORAGE_KEY] };
      delete settings.includeThinking;
      let backfilled = false;
      if (!Array.isArray(res[STORAGE_KEY].obsidianFolderHistory) && Array.isArray(res.obsidianFolderHistory)) {
        settings.obsidianFolderHistory = res.obsidianFolderHistory;
        backfilled = true;
      }
      if (res[STORAGE_KEY].obsidianSilent === undefined && res.obsidianSilent !== undefined) {
        settings.obsidianSilent = !!res.obsidianSilent;
        backfilled = true;
      }
      syncPreservedFromSource(res[STORAGE_KEY], res);

      if (autoMigrate && storage && presentLegacyKeys.length > 0) {
        if (backfilled) {
          storage.set({ [STORAGE_KEY]: settings }, () => {
            if (typeof chrome === 'undefined' || !chrome.runtime?.lastError) {
              cleanupLegacyFlatKeys(presentLegacyKeys);
            }
          });
        } else {
          cleanupLegacyFlatKeys(presentLegacyKeys);
        }
      }
    } else if (res && presentLegacyKeys.length > 0) {
      settings = {
        ...DEFAULT_SETTINGS,
        includeLink: res.includeLink !== undefined ? !!res.includeLink : DEFAULT_SETTINGS.includeLink,
        includeAccount: res.includeAccount !== undefined ? !!res.includeAccount : DEFAULT_SETTINGS.includeAccount,
        includePromptNumber: res.includePromptNumber !== undefined ? !!res.includePromptNumber : DEFAULT_SETTINGS.includePromptNumber,
        enableNotifications: res.enableNotifications !== undefined ? !!res.enableNotifications : DEFAULT_SETTINGS.enableNotifications,
        obsidianFolder: res.obsidianFolder !== undefined ? String(res.obsidianFolder) : DEFAULT_SETTINGS.obsidianFolder,
        obsidianVault: res.obsidianVault !== undefined ? String(res.obsidianVault) : DEFAULT_SETTINGS.obsidianVault,
        obsidianSilent: res.obsidianSilent !== undefined ? !!res.obsidianSilent : DEFAULT_SETTINGS.obsidianSilent,
        obsidianPromptFolder: res.obsidianPromptFolder !== undefined ? !!res.obsidianPromptFolder : DEFAULT_SETTINGS.obsidianPromptFolder,
        obsidianFolderHistory: Array.isArray(res.obsidianFolderHistory) ? res.obsidianFolderHistory : DEFAULT_SETTINGS.obsidianFolderHistory
      };
      syncPreservedFromSource(settings, res);

      if (autoMigrate && storage) {
        storage.set({ [STORAGE_KEY]: settings }, () => {
          if (typeof chrome === 'undefined' || !chrome.runtime?.lastError) {
            cleanupLegacyFlatKeys(presentLegacyKeys);
          }
        });
      }
    }
    return settings;
  };

  if (storage) {
    storage.get(ALL_STORAGE_KEYS, (res) => {
      initialLoadDone = true;
      const settings = parseStorageResult(res);
      applySettingsToUI(settings, dirtyKeys);
    });

    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.addListener) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        if (changes[STORAGE_KEY]?.newValue && typeof changes[STORAGE_KEY].newValue === 'object') {
          syncPreservedFromSource(changes[STORAGE_KEY].newValue, null);
          return;
        }
        if (changes.obsidianFolderHistory && Array.isArray(changes.obsidianFolderHistory.newValue)) {
          preservedSettings.obsidianFolderHistory = changes.obsidianFolderHistory.newValue.slice();
        }
        if (changes.obsidianSilent && changes.obsidianSilent.newValue !== undefined) {
          preservedSettings.obsidianSilent = !!changes.obsidianSilent.newValue;
        }
      });
    }
  } else {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const items = raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
      syncPreservedFromSource(items, null);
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
  const saveSettings = (changedKeyOrEvent) => {
    const changedKey = typeof changedKeyOrEvent === 'string'
      ? changedKeyOrEvent
      : (changedKeyOrEvent?.target?.id || '');
    if (!initialLoadDone && changedKey) {
      dirtyKeys.add(changedKey);
    }

    const collectCurrentSettings = () => ({
      includeLink: linkToggle ? linkToggle.checked : false,
      includeAccount: accountToggle ? accountToggle.checked : false,
      includePromptNumber: promptNumberToggle ? promptNumberToggle.checked : (DEFAULT_SETTINGS.includePromptNumber ?? true),
      bundleAssets: bundleAssetsToggle ? bundleAssetsToggle.checked : (DEFAULT_SETTINGS.bundleAssets ?? true),
      includeVideosInZip: includeVideosToggle ? includeVideosToggle.checked : (DEFAULT_SETTINGS.includeVideosInZip ?? true),
      enableNotifications: notificationsToggle ? notificationsToggle.checked : true,
      obsidianPromptFolder: obsidianPromptFolder ? obsidianPromptFolder.checked : true,
      obsidianFolder: obsidianFolder ? obsidianFolder.value.trim() || 'Gemini' : 'Gemini',
      obsidianVault: obsidianVault ? obsidianVault.value.trim() : '',
      obsidianSilent: preservedSettings.obsidianSilent,
      obsidianFolderHistory: Array.isArray(preservedSettings.obsidianFolderHistory)
        ? preservedSettings.obsidianFolderHistory.slice()
        : ['Gemini']
    });

    const commitSettings = (settingsObj) => {
      if (storage) {
        storage.set({ [STORAGE_KEY]: settingsObj }, () => {
          const lastError = typeof chrome !== 'undefined' ? chrome.runtime?.lastError : null;
          if (lastError) {
            console.warn('[GemiBoost] Failed to save settings:', lastError);
            return;
          }
          if (legacyCleanupPending) {
            cleanupLegacyFlatKeys(LEGACY_FLAT_KEYS);
          }
          showSavedFeedback();
        });
      } else {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(settingsObj));
        } catch (e) {}
        showSavedFeedback();
      }
    };

    if (storage && !initialLoadDone) {
      storage.get(ALL_STORAGE_KEYS, (res) => {
        const stored = parseStorageResult(res, false);
        initialLoadDone = true;
        applySettingsToUI(stored, dirtyKeys);
        commitSettings(collectCurrentSettings());
      });
      return;
    }

    commitSettings(collectCurrentSettings());
  };

  const requestImagePermissionSync = () => {
    if (
      typeof chrome !== 'undefined' &&
      chrome.permissions &&
      typeof chrome.permissions.request === 'function'
    ) {
      chrome.permissions.request({ origins: IMAGE_HOST_ORIGINS }, (granted) => {
        if (!chrome.runtime?.lastError) {
          updateImagePermUI(granted);
        }
      });
    }
  };

  if (linkToggle) linkToggle.addEventListener('change', (e) => saveSettings(e || 'includeLink'));
  if (accountToggle) accountToggle.addEventListener('change', (e) => saveSettings(e || 'includeAccount'));
  if (promptNumberToggle) promptNumberToggle.addEventListener('change', (e) => saveSettings(e || 'includePromptNumber'));
  if (bundleAssetsToggle) {
    bundleAssetsToggle.addEventListener('change', () => {
      updateBundleDependentRowsState(bundleAssetsToggle.checked);
      // Persist synchronously BEFORE calling chrome.permissions.request() (popup blurs and closes on prompt)
      saveSettings('bundleAssets');
      if (bundleAssetsToggle.checked && !hasImageHostPerm) {
        requestImagePermissionSync();
      }
    });
  }
  if (includeVideosToggle) includeVideosToggle.addEventListener('change', (e) => saveSettings(e || 'includeVideosInZip'));
  if (grantImagePermBtn) {
    grantImagePermBtn.addEventListener('click', () => {
      if (!hasImageHostPerm) {
        requestImagePermissionSync();
      }
    });
  }
  if (notificationsToggle) notificationsToggle.addEventListener('change', (e) => saveSettings(e || 'enableNotifications'));
  if (obsidianPromptFolder) {
    obsidianPromptFolder.addEventListener('change', () => {
      updateFolderRowDisabledState(obsidianPromptFolder.checked);
      saveSettings('obsidianPromptFolder');
    });
  }
  if (obsidianFolder) {
    obsidianFolder.addEventListener('change', (e) => saveSettings(e || 'obsidianFolder'));
    obsidianFolder.addEventListener('blur', (e) => saveSettings(e || 'obsidianFolder'));
  }
  if (obsidianVault) {
    obsidianVault.addEventListener('change', (e) => saveSettings(e || 'obsidianVault'));
    obsidianVault.addEventListener('blur', (e) => saveSettings(e || 'obsidianVault'));
  }
});
