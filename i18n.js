// i18n.js
// Centralized localization helper backed by Chrome _locales (chrome.i18n)

(function (global) {
  'use strict';

  const root = (global.GemiBoost = global.GemiBoost || {});

  // Substitute $1, $2... tokens in English fallback templates when chrome.i18n is unavailable
  function formatFallback(template, substitutions) {
    if (typeof template !== 'string' || !template) return '';
    if (substitutions === undefined || substitutions === null) return template;
    const list = Array.isArray(substitutions) ? substitutions : [substitutions];
    return template.replace(/\$(\d+)/g, (match, indexStr) => {
      const idx = parseInt(indexStr, 10) - 1;
      return idx >= 0 && idx < list.length && list[idx] !== undefined ? String(list[idx]) : match;
    });
  }

  // Look up a localized message via chrome.i18n, falling back to an English template outside extension runtime
  function t(key, substitutions, fallback = '') {
    try {
      if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getMessage === 'function') {
        const hasSubs = substitutions !== undefined && substitutions !== null;
        const args = hasSubs
          ? (Array.isArray(substitutions) ? substitutions.map(String) : [String(substitutions)])
          : undefined;
        const msg = hasSubs ? chrome.i18n.getMessage(key, args) : chrome.i18n.getMessage(key);
        if (msg) return msg;
      }
    } catch (e) {
      // Extension context may be invalidated after an extension reload; fall through to fallback
    }
    return formatFallback(fallback || key, substitutions);
  }

  // Return active UI language tag for document lang attributes
  function getUILanguage() {
    try {
      if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
        return chrome.i18n.getUILanguage() || 'en';
      }
    } catch (e) {}
    return (typeof navigator !== 'undefined' && navigator.language) || 'en';
  }

  // Apply _locales strings declaratively to DOM elements using data-i18n* attributes
  function applyToDocument(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return;
    if (doc.documentElement) {
      doc.documentElement.lang = getUILanguage();
    }

    doc.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (!key) return;
      el.textContent = t(key, null, el.textContent);
    });

    const attrMappings = [
      ['data-i18n-title', 'title'],
      ['data-i18n-aria-label', 'aria-label'],
      ['data-i18n-placeholder', 'placeholder']
    ];
    attrMappings.forEach(([dataAttr, targetAttr]) => {
      doc.querySelectorAll(`[${dataAttr}]`).forEach((el) => {
        const key = el.getAttribute(dataAttr);
        if (!key) return;
        const fallback = el.getAttribute(targetAttr) || '';
        el.setAttribute(targetAttr, t(key, null, fallback));
      });
    });
  }

  root.I18n = {
    t,
    getUILanguage,
    applyToDocument
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
