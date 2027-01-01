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
  enableNotifications: true,
  obsidianFolder: 'Gemini',
  obsidianVault: '',
  obsidianSilent: true,
  obsidianPromptFolder: true,
  obsidianFolderHistory: ['Gemini'],
  obsidianBundleAssets: false,
  obsidianZipFallback: false,
  obsidianVaultDirName: '',
  obsidianDuplicatePolicy: 'overwrite'
};

document.addEventListener('DOMContentLoaded', () => {
  const t = (key, fallback) =>
    window.GemiBoost?.I18n?.t ? window.GemiBoost.I18n.t(key, null, fallback) : fallback;

  const linkToggle = document.getElementById('includeLink');
  const accountToggle = document.getElementById('includeAccount');
  const promptNumberToggle = document.getElementById('includePromptNumber');
  const bundleAssetsToggle = document.getElementById('bundleAssets');
  const bundleAssetsRow = document.getElementById('bundleAssetsRow');
  const bundleAssetsDesc = document.getElementById('bundleAssetsDesc');
  const permSubWrap = document.getElementById('permSubWrap');
  const imagePermAllowBtn = document.getElementById('imagePermAllowBtn');
  const notificationsToggle = document.getElementById('enableNotifications');
  const versionChip = document.getElementById('versionChip');
  const obsidianPromptFolder = document.getElementById('obsidianPromptFolder');
  const obsidianBundleAssetsToggle = document.getElementById('obsidianBundleAssets');
  const obsidianVaultDesc = document.getElementById('obsidianVaultDesc');
  const obsidianVaultInputWrap = document.getElementById('obsidianVaultInputWrap');
  const obsidianVaultUnboundPill = document.getElementById('obsidianVaultUnboundPill');
  const obsidianVaultBoundChip = document.getElementById('obsidianVaultBoundChip');
  const obsidianVaultDirNameEl = document.getElementById('obsidianVaultDirName');
  const obsidianClearVaultBtn = document.getElementById('obsidianClearVaultBtn');
  const obsidianRestoreVaultBtn = document.getElementById('obsidianRestoreVaultBtn');
  const obsidianFolder = document.getElementById('obsidianFolder');
  const obsidianVault = document.getElementById('obsidianVault');
  const duplicatePolicyGroup = document.getElementById('obsidianDuplicatePolicyGroup');
  const duplicatePolicyBtns = duplicatePolicyGroup
    ? Array.from(duplicatePolicyGroup.querySelectorAll('.m3-segmented-btn'))
    : [];
  const obsidianGuideBtn = document.getElementById('obsidianGuideBtn');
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

  // null = permission check still pending (keep sub-row hidden on first paint to prevent flicker)
  let hasGoogleImagePermission = null;
  let hasPendingPermWaiter = false;
  let scrolledToPermSub = false;

  const maybeScrollToPermSub = () => {
    if (
      scrolledToPermSub ||
      !hasPendingPermWaiter ||
      !permSubWrap ||
      permSubWrap.classList.contains('is-hidden')
    ) {
      return;
    }
    scrolledToPermSub = true;
    const scrollTarget = () => {
      if (!permSubWrap.classList.contains('is-hidden') && typeof permSubWrap.scrollIntoView === 'function') {
        permSubWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
    scrollTarget();
    // Re-center after the 240ms max-height reveal transition settles
    setTimeout(scrollTarget, 260);
  };

  const allControls = [
    linkToggle,
    accountToggle,
    promptNumberToggle,
    bundleAssetsToggle,
    notificationsToggle,
    obsidianPromptFolder,
    obsidianBundleAssetsToggle,
    obsidianClearVaultBtn,
    obsidianRestoreVaultBtn,
    obsidianFolder,
    obsidianVault,
    ...duplicatePolicyBtns
  ].filter(Boolean);

  const setControlsBootDisabled = (disabled) => {
    allControls.forEach((ctrl) => {
      ctrl.disabled = disabled;
    });
  };

  // Track non-input settings so toggling unrelated popup controls preserves them
  let preservedSettings = {
    obsidianSilent: DEFAULT_SETTINGS.obsidianSilent !== undefined ? !!DEFAULT_SETTINGS.obsidianSilent : true,
    obsidianFolderHistory: Array.isArray(DEFAULT_SETTINGS.obsidianFolderHistory)
      ? DEFAULT_SETTINGS.obsidianFolderHistory.slice()
      : ['Gemini'],
    obsidianZipFallback: !!DEFAULT_SETTINGS.obsidianZipFallback,
    obsidianVaultDirName: typeof DEFAULT_SETTINGS.obsidianVaultDirName === 'string'
      ? DEFAULT_SETTINGS.obsidianVaultDirName
      : '',
    obsidianVault: typeof DEFAULT_SETTINGS.obsidianVault === 'string'
      ? DEFAULT_SETTINGS.obsidianVault
      : '',
    obsidianDuplicatePolicy: DEFAULT_SETTINGS.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite'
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

    if (primary && primary.obsidianZipFallback !== undefined) {
      preservedSettings.obsidianZipFallback = !!primary.obsidianZipFallback;
    } else if (secondary && secondary.obsidianZipFallback !== undefined) {
      preservedSettings.obsidianZipFallback = !!secondary.obsidianZipFallback;
    }

    if (primary && typeof primary.obsidianVaultDirName === 'string') {
      preservedSettings.obsidianVaultDirName = primary.obsidianVaultDirName;
    } else if (secondary && typeof secondary.obsidianVaultDirName === 'string') {
      preservedSettings.obsidianVaultDirName = secondary.obsidianVaultDirName;
    }

    if (primary && typeof primary.obsidianVault === 'string') {
      preservedSettings.obsidianVault = primary.obsidianVault;
    } else if (secondary && typeof secondary.obsidianVault === 'string') {
      preservedSettings.obsidianVault = secondary.obsidianVault;
    }

    if (primary && (primary.obsidianDuplicatePolicy === 'copy' || primary.obsidianDuplicatePolicy === 'overwrite')) {
      preservedSettings.obsidianDuplicatePolicy = primary.obsidianDuplicatePolicy;
    } else if (
      secondary &&
      (secondary.obsidianDuplicatePolicy === 'copy' || secondary.obsidianDuplicatePolicy === 'overwrite')
    ) {
      preservedSettings.obsidianDuplicatePolicy = secondary.obsidianDuplicatePolicy;
    }
  };

  const updateDuplicatePolicyUI = (policy) => {
    const normalized = policy === 'copy' ? 'copy' : 'overwrite';
    preservedSettings.obsidianDuplicatePolicy = normalized;
    duplicatePolicyBtns.forEach((btn) => {
      const isSelected = btn.dataset.policy === normalized;
      btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    });
  };

  // Render Row 3 (Obsidian Vault) across unified bound/URI/ZIP/unbound states without shifting the row title
  const updateObsidianVaultRowState = () => {
    const isObsidianBundle = obsidianBundleAssetsToggle ? obsidianBundleAssetsToggle.checked : false;
    const isZipFallback = !!preservedSettings.obsidianZipFallback;
    const boundDirName = (preservedSettings.obsidianVaultDirName || '').trim();

    if (obsidianVaultInputWrap) obsidianVaultInputWrap.classList.add('is-hidden');
    if (obsidianVaultUnboundPill) obsidianVaultUnboundPill.classList.add('is-hidden');
    if (obsidianVaultBoundChip) obsidianVaultBoundChip.classList.add('is-hidden');
    if (obsidianRestoreVaultBtn) obsidianRestoreVaultBtn.classList.add('is-hidden');

    // 1. Bound local Vault without ZIP fallback: show bound directory chip regardless of attachment toggle
    if (boundDirName && !isZipFallback) {
      if (obsidianVaultDesc) {
        obsidianVaultDesc.textContent = isObsidianBundle
          ? t('obsidianVaultBoundDesc', 'Notes & attachments save here')
          : t('obsidianVaultBoundPlainDesc', 'Notes save directly here');
      }
      if (obsidianVaultDirNameEl) {
        obsidianVaultDirNameEl.textContent = boundDirName;
        obsidianVaultDirNameEl.title = boundDirName;
      }
      if (obsidianVaultBoundChip) obsidianVaultBoundChip.classList.remove('is-hidden');
      return;
    }

    // 2. Plain-text without bound local Vault: show URI vault name input
    if (!isObsidianBundle) {
      if (obsidianVaultDesc) {
        obsidianVaultDesc.textContent = t('obsidianVaultDesc', 'Leave blank for active vault');
      }
      if (obsidianVaultInputWrap) obsidianVaultInputWrap.classList.remove('is-hidden');
      return;
    }

    // 3. Attachments + ZIP fallback mode: show restore direct-write button
    if (isZipFallback) {
      if (obsidianVaultDesc) {
        obsidianVaultDesc.textContent = t('obsidianVaultZipDesc', 'Exporting as Obsidian ZIP');
      }
      if (obsidianRestoreVaultBtn) obsidianRestoreVaultBtn.classList.remove('is-hidden');
      return;
    }

    // 4. Attachments + no bound local Vault yet
    if (obsidianVaultDesc) {
      obsidianVaultDesc.textContent = t('obsidianVaultUnboundDesc', 'Chosen on first export');
    }
    if (obsidianVaultUnboundPill) obsidianVaultUnboundPill.classList.remove('is-hidden');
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
    if (notificationsToggle && canSet('enableNotifications')) {
      notificationsToggle.checked = settings.enableNotifications !== undefined ? !!settings.enableNotifications : true;
    }
    const isPrompt = obsidianPromptFolder && !canSet('obsidianPromptFolder')
      ? obsidianPromptFolder.checked
      : !!settings.obsidianPromptFolder;
    if (obsidianPromptFolder && canSet('obsidianPromptFolder')) obsidianPromptFolder.checked = isPrompt;
    if (obsidianBundleAssetsToggle && canSet('obsidianBundleAssets')) {
      obsidianBundleAssetsToggle.checked = !!settings.obsidianBundleAssets;
    }
    if (obsidianFolder && canSet('obsidianFolder') && document.activeElement !== obsidianFolder) {
      obsidianFolder.value = settings.obsidianFolder || DEFAULT_SETTINGS.obsidianFolder || 'Gemini';
    }
    if (obsidianVault && canSet('obsidianVault') && document.activeElement !== obsidianVault) {
      obsidianVault.value = settings.obsidianVault || '';
    }
    if (canSet('obsidianDuplicatePolicy')) {
      updateDuplicatePolicyUI(settings.obsidianDuplicatePolicy);
    }
    setControlsBootDisabled(false);
    updateObsidianVaultRowState();
    updateBundleAttachmentsUI();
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

  // Defer bundle desc/sub-row switches until initialLoadDone (unless user already toggled attachment switches via dirtyKeys)
  const updateBundleAttachmentsUI = () => {
    const hasZipDecision = initialLoadDone || dirtyKeys.has('bundleAssets');
    const isZipBundling = hasZipDecision
      ? (bundleAssetsToggle ? bundleAssetsToggle.checked : true)
      : true;
    const hasObsidianDecision = initialLoadDone || dirtyKeys.has('obsidianBundleAssets');
    const isObsidianBundling = hasObsidianDecision
      ? (obsidianBundleAssetsToggle ? obsidianBundleAssetsToggle.checked : false)
      : false;

    if (bundleAssetsDesc) {
      bundleAssetsDesc.textContent = isZipBundling
        ? t('settingBundleAssetsDescOn', 'Save images, videos, files & Canvas in a ZIP')
        : t('settingBundleAssetsDescOff', 'Export plain Markdown text only (.md)');
    }

    const shouldShowPermSub =
      (hasZipDecision || hasObsidianDecision) &&
      (isZipBundling || isObsidianBundling) &&
      hasGoogleImagePermission === false;
    if (permSubWrap) {
      permSubWrap.classList.toggle('is-hidden', !shouldShowPermSub);
      permSubWrap.classList.toggle('is-guided-breathing', Boolean(shouldShowPermSub && hasPendingPermWaiter));
    }
    if (bundleAssetsRow) {
      bundleAssetsRow.classList.toggle('has-sub', shouldShowPermSub);
    }
    if (imagePermAllowBtn) {
      imagePermAllowBtn.tabIndex = shouldShowPermSub ? 0 : -1;
    }
    if (shouldShowPermSub) {
      maybeScrollToPermSub();
    }
  };

  const refreshImagePermissionState = () => {
    if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
      hasGoogleImagePermission = true;
      updateBundleAttachmentsUI();
      return;
    }
    try {
      chrome.permissions.contains({ origins: IMAGE_HOST_ORIGINS }, (granted) => {
        hasGoogleImagePermission = chrome.runtime?.lastError ? false : Boolean(granted);
        updateBundleAttachmentsUI();
      });
    } catch (e) {
      hasGoogleImagePermission = false;
      updateBundleAttachmentsUI();
    }
  };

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
      delete settings.includeVideosInZip;
      settings.obsidianBundleAssets = !!settings.obsidianBundleAssets;
      settings.obsidianZipFallback = !!settings.obsidianZipFallback;
      settings.obsidianVaultDirName = typeof settings.obsidianVaultDirName === 'string' ? settings.obsidianVaultDirName : '';
      settings.obsidianDuplicatePolicy = settings.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite';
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
          const nextSettings = { ...DEFAULT_SETTINGS, ...changes[STORAGE_KEY].newValue };
          nextSettings.obsidianDuplicatePolicy = nextSettings.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite';
          syncPreservedFromSource(nextSettings, null);
          if (initialLoadDone) {
            applySettingsToUI(nextSettings);
          }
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
      delete items.includeThinking;
      delete items.includeVideosInZip;
      items.obsidianDuplicatePolicy = items.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite';
      syncPreservedFromSource(items, null);
      applySettingsToUI(items);
    } catch (e) {
      applySettingsToUI(DEFAULT_SETTINGS);
    }
  }

  refreshImagePermissionState();

  if (typeof chrome !== 'undefined' && chrome.runtime?.id && typeof chrome.runtime.sendMessage === 'function') {
    try {
      chrome.runtime.sendMessage({ type: 'GEMIBOOST_GET_IMAGE_PERM_WAITERS_STATE' }, (res) => {
        if (chrome.runtime?.lastError) return;
        hasPendingPermWaiter = Boolean(res && res.hasWaiters);
        updateBundleAttachmentsUI();
        if (hasPendingPermWaiter) {
          maybeScrollToPermSub();
        }
      });
    } catch (e) {}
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

    const collectCurrentSettings = () => {
      const vaultValue = obsidianVault ? obsidianVault.value.trim() : (preservedSettings.obsidianVault || '');
      preservedSettings.obsidianVault = vaultValue;
      const checkedPolicyBtn = duplicatePolicyBtns.find((btn) => btn.getAttribute('aria-checked') === 'true');
      const duplicatePolicy = checkedPolicyBtn
        ? (checkedPolicyBtn.dataset.policy === 'copy' ? 'copy' : 'overwrite')
        : (preservedSettings.obsidianDuplicatePolicy === 'copy' ? 'copy' : 'overwrite');
      preservedSettings.obsidianDuplicatePolicy = duplicatePolicy;
      return {
        includeLink: linkToggle ? linkToggle.checked : false,
        includeAccount: accountToggle ? accountToggle.checked : false,
        includePromptNumber: promptNumberToggle ? promptNumberToggle.checked : (DEFAULT_SETTINGS.includePromptNumber ?? true),
        bundleAssets: bundleAssetsToggle ? bundleAssetsToggle.checked : (DEFAULT_SETTINGS.bundleAssets ?? true),
        enableNotifications: notificationsToggle ? notificationsToggle.checked : true,
        obsidianPromptFolder: obsidianPromptFolder ? obsidianPromptFolder.checked : true,
        obsidianBundleAssets: obsidianBundleAssetsToggle ? obsidianBundleAssetsToggle.checked : false,
        obsidianZipFallback: !!preservedSettings.obsidianZipFallback,
        obsidianVaultDirName: typeof preservedSettings.obsidianVaultDirName === 'string'
          ? preservedSettings.obsidianVaultDirName
          : '',
        obsidianFolder: obsidianFolder ? obsidianFolder.value.trim() || 'Gemini' : 'Gemini',
        obsidianVault: vaultValue,
        obsidianSilent: preservedSettings.obsidianSilent,
        obsidianFolderHistory: Array.isArray(preservedSettings.obsidianFolderHistory)
          ? preservedSettings.obsidianFolderHistory.slice()
          : ['Gemini'],
        obsidianDuplicatePolicy: duplicatePolicy
      };
    };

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

  const requestImagePermissionInGesture = () => {
    if (
      typeof chrome !== 'undefined' &&
      chrome.permissions &&
      typeof chrome.permissions.request === 'function'
    ) {
      try {
        chrome.permissions.request({ origins: IMAGE_HOST_ORIGINS }, (granted) => {
          if (chrome.runtime?.lastError) {
            console.warn('[GemiBoost] Permission request error:', chrome.runtime.lastError);
            return;
          }
          hasGoogleImagePermission = Boolean(granted);
          if (hasGoogleImagePermission) {
            hasPendingPermWaiter = false;
          }
          updateBundleAttachmentsUI();
          if (granted) {
            showSavedFeedback();
          }
        });
      } catch (err) {
        console.warn('[GemiBoost] Permission request failed:', err);
      }
    }
  };

  if (linkToggle) linkToggle.addEventListener('change', (e) => saveSettings(e || 'includeLink'));
  if (accountToggle) accountToggle.addEventListener('change', (e) => saveSettings(e || 'includeAccount'));
  if (promptNumberToggle) promptNumberToggle.addEventListener('change', (e) => saveSettings(e || 'includePromptNumber'));
  if (bundleAssetsToggle) {
    bundleAssetsToggle.addEventListener('change', () => {
      const turningOn = bundleAssetsToggle.checked;
      // Record dirty state and persist synchronously BEFORE permissions.request() (popup blurs on prompt)
      saveSettings('bundleAssets');
      updateBundleAttachmentsUI();
      if (turningOn && hasGoogleImagePermission === false) {
        requestImagePermissionInGesture();
      }
    });
  }
  if (imagePermAllowBtn) {
    imagePermAllowBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      requestImagePermissionInGesture();
    });
  }
  if (notificationsToggle) notificationsToggle.addEventListener('change', (e) => saveSettings(e || 'enableNotifications'));
  if (obsidianPromptFolder) {
    obsidianPromptFolder.addEventListener('change', () => {
      saveSettings('obsidianPromptFolder');
    });
  }
  if (obsidianBundleAssetsToggle) {
    obsidianBundleAssetsToggle.addEventListener('change', () => {
      const turningOn = obsidianBundleAssetsToggle.checked;
      saveSettings('obsidianBundleAssets');
      updateObsidianVaultRowState();
      updateBundleAttachmentsUI();
      if (turningOn && hasGoogleImagePermission === false) {
        requestImagePermissionInGesture();
      }
    });
  }
  if (obsidianClearVaultBtn) {
    obsidianClearVaultBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      preservedSettings.obsidianVaultDirName = '';
      updateObsidianVaultRowState();
      saveSettings('obsidianVaultDirName');
    });
  }
  if (obsidianRestoreVaultBtn) {
    obsidianRestoreVaultBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      preservedSettings.obsidianZipFallback = false;
      updateObsidianVaultRowState();
      saveSettings('obsidianZipFallback');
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
  duplicatePolicyBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      const policy = btn.dataset.policy === 'copy' ? 'copy' : 'overwrite';
      if (btn.getAttribute('aria-checked') === 'true') return;
      updateDuplicatePolicyUI(policy);
      saveSettings('obsidianDuplicatePolicy');
    });
    btn.addEventListener('keydown', (e) => {
      if (
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight' &&
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown'
      ) {
        return;
      }
      if (duplicatePolicyBtns.length === 0) return;
      e.preventDefault();
      const delta = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
      const nextBtn = duplicatePolicyBtns[(idx + delta + duplicatePolicyBtns.length) % duplicatePolicyBtns.length];
      if (nextBtn) {
        const policy = nextBtn.dataset.policy === 'copy' ? 'copy' : 'overwrite';
        updateDuplicatePolicyUI(policy);
        nextBtn.focus();
        saveSettings('obsidianDuplicatePolicy');
      }
    });
  });
  if (obsidianGuideBtn) {
    obsidianGuideBtn.addEventListener('click', () => {
      try {
        if (typeof chrome !== 'undefined' && chrome.tabs?.create && chrome.runtime?.getURL) {
          Promise.resolve(chrome.tabs.create({ url: chrome.runtime.getURL('obsidian-guide.html') })).catch(() => {});
        }
      } catch (e) {}
    });
  }

  // What's New Release Highlights Card (unread auto-open + clickable version chip review toggle)
  const WHATS_NEW_VERSION = '1.1.31';
  const WHATS_NEW_UNSEEN_KEY = 'gemiboost_unseen_whats_new_version';
  const WHATS_NEW_SEEN_KEY = 'gemiboost_seen_whats_new_version';
  const whatsNewSlot = document.getElementById('whatsNewSlot');
  const whatsNewCloseBtn = document.getElementById('whatsNewCloseBtn');
  const whatsNewAckBtn = document.getElementById('whatsNewAckBtn');
  const whatsNewChangelogBtn = document.getElementById('whatsNewChangelogBtn');
  let whatsNewUnread = false;
  let whatsNewOpen = false;

  const renderWhatsNewUI = () => {
    if (!whatsNewSlot) return;
    whatsNewSlot.hidden = !whatsNewOpen;
    whatsNewSlot.setAttribute('data-wn-mode', whatsNewUnread ? 'unread' : 'review');
    if (versionChip) {
      versionChip.classList.toggle('is-expanded', whatsNewOpen);
      versionChip.setAttribute('aria-expanded', whatsNewOpen ? 'true' : 'false');
    }
  };

  const dismissWhatsNew = (onDone) => {
    const callback = typeof onDone === 'function' ? onDone : null;
    let settled = false;
    let fallbackTimer = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (callback) callback();
    };

    const wasUnread = whatsNewUnread;
    whatsNewUnread = false;
    whatsNewOpen = false;
    renderWhatsNewUI();
    if (!wasUnread) {
      finish();
      return;
    }

    if (callback) {
      fallbackTimer = setTimeout(finish, 150);
    }

    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        const maybePromise = chrome.runtime.sendMessage({ type: 'DISMISS_WHATS_NEW' }, () => {
          void chrome.runtime?.lastError;
          finish();
        });
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(finish);
        }
      } else if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
        chrome.storage.local.set(
          {
            [WHATS_NEW_UNSEEN_KEY]: '',
            [WHATS_NEW_SEEN_KEY]: WHATS_NEW_VERSION
          },
          finish
        );
      } else {
        finish();
      }
    } catch (e) {
      finish();
    }
  };

  if (whatsNewSlot) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
        chrome.storage.local.get([WHATS_NEW_UNSEEN_KEY, WHATS_NEW_SEEN_KEY], (res) => {
          if (chrome.runtime?.lastError) return;
          const unseen = typeof res?.[WHATS_NEW_UNSEEN_KEY] === 'string' ? res[WHATS_NEW_UNSEEN_KEY] : '';
          const seen = typeof res?.[WHATS_NEW_SEEN_KEY] === 'string' ? res[WHATS_NEW_SEEN_KEY] : '';
          if (unseen === WHATS_NEW_VERSION && seen !== WHATS_NEW_VERSION) {
            whatsNewUnread = true;
            whatsNewOpen = true;
            renderWhatsNewUI();
          }
        });
      }
    } catch (e) {}

    if (versionChip) {
      versionChip.addEventListener('click', () => {
        if (whatsNewOpen && whatsNewUnread) {
          dismissWhatsNew();
          return;
        }
        whatsNewOpen = !whatsNewOpen;
        renderWhatsNewUI();
      });
    }

    if (whatsNewCloseBtn) {
      whatsNewCloseBtn.addEventListener('click', () => dismissWhatsNew());
    }

    if (whatsNewAckBtn) {
      whatsNewAckBtn.addEventListener('click', () => dismissWhatsNew());
    }

    if (whatsNewChangelogBtn) {
      whatsNewChangelogBtn.addEventListener('click', () => {
        const openChangelog = () => {
          try {
            if (typeof chrome !== 'undefined' && chrome.tabs?.create && chrome.runtime?.getURL) {
              Promise.resolve(chrome.tabs.create({ url: chrome.runtime.getURL('changelog.html') })).catch(() => {});
            }
          } catch (e) {}
        };
        if (whatsNewUnread) {
          dismissWhatsNew(openChangelog);
        } else {
          openChangelog();
        }
      });
    }
  }

  // Feedback email popover (anchored above footer; isolated from #statusIndicator)
  const FEEDBACK_EMAIL = 'cx2dev@outlook.com';
  const feedbackBtn = document.getElementById('feedbackBtn');
  const feedbackPopover = document.getElementById('feedbackPopover');
  const feedbackCloseBtn = document.getElementById('feedbackCloseBtn');
  const feedbackCopyBtn = document.getElementById('feedbackCopyBtn');
  const feedbackCopyStatus = document.getElementById('feedbackCopyStatus');
  const feedbackCopyLabel = t('feedbackCopyBtn', 'Copy');
  const feedbackCopiedLabel = t('feedbackCopiedBtn', 'Copied');

  let isFeedbackOpen = false;
  let feedbackCopyTimer = null;

  const setFeedbackPopoverOpen = (open, restoreFocus = false) => {
    if (!feedbackPopover || !feedbackBtn) return;
    isFeedbackOpen = Boolean(open);
    feedbackPopover.classList.toggle('is-open', isFeedbackOpen);
    feedbackPopover.setAttribute('aria-hidden', String(!isFeedbackOpen));
    feedbackBtn.setAttribute('aria-expanded', String(isFeedbackOpen));
    if (!isFeedbackOpen && restoreFocus) {
      feedbackBtn.focus();
    }
  };

  const copyFeedbackEmail = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(FEEDBACK_EMAIL);
        return true;
      }
    } catch (e) {
      // Fall through to execCommand fallback
    }
    const prevActive = document.activeElement;
    let ta = null;
    try {
      ta = document.createElement('textarea');
      ta.value = FEEDBACK_EMAIL;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
      document.body.appendChild(ta);
      ta.select();
      return document.execCommand('copy');
    } catch (e) {
      return false;
    } finally {
      if (ta && ta.parentNode) {
        ta.parentNode.removeChild(ta);
      }
      if (prevActive && typeof prevActive.focus === 'function') {
        prevActive.focus();
      }
    }
  };

  if (feedbackBtn && feedbackPopover) {
    feedbackBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setFeedbackPopoverOpen(!isFeedbackOpen);
    });

    if (feedbackCloseBtn) {
      feedbackCloseBtn.addEventListener('click', () => {
        setFeedbackPopoverOpen(false, true);
      });
    }

    if (feedbackCopyBtn) {
      feedbackCopyBtn.addEventListener('click', async () => {
        const ok = await copyFeedbackEmail();
        if (!ok) return;
        if (feedbackCopyTimer) clearTimeout(feedbackCopyTimer);
        feedbackCopyBtn.classList.add('is-copied');
        feedbackCopyBtn.textContent = feedbackCopiedLabel;
        if (feedbackCopyStatus) {
          feedbackCopyStatus.textContent = '';
          // Re-set on next frame so repeated copies are announced by screen readers
          requestAnimationFrame(() => {
            if (feedbackCopyStatus && feedbackCopyBtn.classList.contains('is-copied')) {
              feedbackCopyStatus.textContent = feedbackCopiedLabel;
            }
          });
        }
        feedbackCopyTimer = setTimeout(() => {
          feedbackCopyBtn.classList.remove('is-copied');
          feedbackCopyBtn.textContent = feedbackCopyLabel;
          if (feedbackCopyStatus) feedbackCopyStatus.textContent = '';
          feedbackCopyTimer = null;
        }, 1800);
      });
    }

    document.addEventListener('click', (e) => {
      if (!isFeedbackOpen) return;
      if (!feedbackPopover.contains(e.target) && !feedbackBtn.contains(e.target)) {
        setFeedbackPopoverOpen(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isFeedbackOpen) {
        e.preventDefault();
        e.stopPropagation();
        setFeedbackPopoverOpen(false, true);
      }
    });
  }
});
