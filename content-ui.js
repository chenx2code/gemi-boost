// content-ui.js
// Handles UI creation, toolbar button mounting, TOC rendering, navigation, and M3 styling

window.GemiBoost = window.GemiBoost || {};

(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const FALLBACK_STYLE_ID = 'gemiboost-fallback-styles';
  const MAX_FALLBACK_STYLE_RETRIES = 3;

  const ATTACHMENT_ICON_CATEGORIES = new Set([
    'folder',
    'github',
    'code',
    'pdf',
    'table',
    'text',
    'audio',
    'video',
    'archive',
    'quote',
    'image',
    'file'
  ]);

  const SVG_ICONS = {
    obsidian: {
      attrs: { viewBox: '0 0 24 24', width: '13.5', height: '13.5', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: [
        'M9.643 14.012c.615-.183 1.605-.465 2.745-.534-.684-1.725-.849-3.235-.716-4.579.153-1.552.7-2.847 1.234-3.95.114-.235.223-.454.328-.664.149-.297.289-.577.42-.86.217-.47.378-.885.46-1.27.08-.38.08-.719-.014-1.044-.095-.325-.297-.675-.681-1.06a1.6 1.6 0 00-1.475.36l-4.95 4.453a1.602 1.602 0 00-.512.952l-.427 2.83c.67.592 2.327 2.317 3.335 4.71.09.213.174.432.253.656zM5.855 9.937c-.024.1-.057.197-.099.29L3.14 16.058a1.602 1.602 0 00.313 1.772l4.117 4.24c2.102-3.102 1.795-6.02.835-8.3-.728-1.73-1.832-3.083-2.55-3.833z',
        'M8.52 22.57c.073.01.146.018.22.02.781.023 2.095.091 3.16.288.87.16 2.593.642 4.011 1.056 1.082.316 2.197-.548 2.354-1.664.115-.814.33-1.735.725-2.58l-.009.004c-.67-1.87-1.523-3.077-2.417-3.847a5.294 5.294 0 00-2.777-1.258c-1.541-.216-2.952.189-3.841.45.532 2.218.368 4.828-1.425 7.53z',
        'M19.676 18.538a69.072 69.072 0 001.858-2.952.811.811 0 00-.061-.901c-.516-.684-1.504-2.075-2.042-3.362-.554-1.323-.636-3.378-.64-4.378a1.708 1.708 0 00-.359-1.051L15.235 1.83a3.757 3.757 0 01-.076.545c-.107.503-.307 1.004-.536 1.498-.135.29-.29.601-.446.915-.105.21-.21.42-.31.626-.517 1.068-.998 2.227-1.132 3.59-.125 1.262.046 2.73.814 4.484.128.01.257.025.386.043a6.364 6.364 0 013.327 1.506c.916.79 1.743 1.921 2.414 3.5z'
      ]
    },
    export: {
      attrs: { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z']
    },
    sync: {
      attrs: { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z']
    },
    close: {
      attrs: { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z']
    },
    toggle: {
      attrs: { viewBox: '0 0 24 24', width: '22', height: '22', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z']
    },
    stopSquare: {
      attrs: { viewBox: '0 0 12 12', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: [{ tag: 'rect', x: '1.5', y: '1.5', width: '9', height: '9', rx: '2' }]
    },
    toggleExportRing: {
      attrs: { viewBox: '0 0 36 36', width: '36', height: '36', fill: 'none', 'aria-hidden': 'true' },
      shapes: [
        { tag: 'circle', cx: '18', cy: '18', r: '16.5', stroke: 'currentColor', 'stroke-opacity': '0.18', 'stroke-width': '2' },
        { tag: 'path', d: 'M18 1.5 A16.5 16.5 0 0 1 34.5 18', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round' }
      ]
    },
    check: {
      attrs: { viewBox: '0 0 24 24', width: '16', height: '16', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z']
    },
    spinnerRing: {
      attrs: {
        viewBox: '0 0 24 24',
        width: '16',
        height: '16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.5',
        'stroke-linecap': 'round',
        'aria-hidden': 'true'
      },
      shapes: [{ tag: 'circle', cx: '12', cy: '12', r: '9', 'stroke-dasharray': '40 18' }]
    },
    emptyList: {
      attrs: { viewBox: '0 0 24 24', width: '22', height: '22', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M4 10.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5zm0-6c-.83 0-1.5.67-1.5 1.5S3.17 7.5 4 7.5 5.5 6.83 5.5 6 4.83 4.5 4 4.5zm0 12c-.83 0-1.5.68-1.5 1.5s.68 1.5 1.5 1.5 1.5-.68 1.5-1.5-.67-1.5-1.5-1.5zM7 19h14v-2H7v2zm0-6h14v-2H7v2zm0-8v2h14V5H7z']
    },
    folder: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z']
    },
    github: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z']
    },
    code: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z']
    },
    pdf: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9.5 8.5c0 .83-.67 1.5-1.5 1.5H7v2H5.5V8H8c.83 0 1.5.67 1.5 1.5v2zm5 2c0 .83-.67 1.5-1.5 1.5h-2.5V8H13c.83 0 1.5.67 1.5 1.5v4zm4-3.5H17v1h1.5v1.5H17v2h-1.5V8h3v1.5z']
    },
    table: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM5 7h14v2H5V7zm0 4h6v8H5v-8zm14 8h-6v-8h6v8z']
    },
    text: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z']
    },
    audio: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z']
    },
    video: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-10 12.5v-9l6 4.5-6 4.5z']
    },
    archive: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6 10h-2v-2h2v2zm0-4h-2v-2h2v2zm-2-4V6h2v2h-2z']
    },
    quote: {
      attrs: {
        viewBox: '0 0 24 24',
        width: '12',
        height: '12',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      shapes: ['M9.5 6 C5 6 3 8 3 10.5 V12 C3 14.5 5.5 16 8.5 16 H20.5 M15.5 11 L20.5 16 L15.5 21']
    },
    image: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z']
    },
    file: {
      attrs: { viewBox: '0 0 24 24', width: '12', height: '12', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z']
    },
    bundle: {
      attrs: { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-2 6h-2v2h2v2h-2v2h-2v-2h2v-2h-2v-2h2v-2h-2V8h2v2h2v2z']
    },
    link: {
      attrs: { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z']
    },
    account: {
      attrs: { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z']
    },
    puzzle: {
      attrs: { viewBox: '0 0 24 24', width: '14', height: '14', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M20.5 11H19V7c0-1.1-.9-2-2-2h-4V3.5a2.5 2.5 0 00-5 0V5H4c-1.1 0-1.99.9-1.99 2v3.8H3.5c1.49 0 2.7 1.21 2.7 2.7s-1.21 2.7-2.7 2.7H2V20c0 1.1.9 2 2 2h3.8v-1.5c0-1.49 1.21-2.7 2.7-2.7s2.7 1.21 2.7 2.7V22H17c1.1 0 2-.9 2-2v-4h1.5a2.5 2.5 0 000-5z']
    },
    moreVert: {
      attrs: { viewBox: '0 0 24 24', width: '14', height: '14', fill: 'currentColor', 'aria-hidden': 'true' },
      shapes: ['M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z']
    },
    cursor: {
      attrs: { viewBox: '0 0 20 22', width: '18', height: '20', fill: 'none', 'aria-hidden': 'true' },
      shapes: [
        {
          tag: 'path',
          d: 'M3 2L17 11.5L10.2 13L13.5 19.5L11 20.8L7.7 14.3L3 18.2V2Z',
          fill: '#1F1F1F',
          stroke: '#FFFFFF',
          'stroke-width': '1.6',
          'stroke-linejoin': 'round'
        }
      ]
    },
    vaultDoor: {
      attrs: {
        viewBox: '0 0 20 20',
        width: '16',
        height: '16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.5',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      shapes: [
        'M6.5 4.2H4a1 1 0 00-1 1v9.6a1 1 0 001 1h2.5',
        'M7.6 2.6l7.5 1.9a1.1 1.1 0 01.85 1.07v8.86a1.1 1.1 0 01-.85 1.07l-7.5 1.9a.75.75 0 01-.95-.73V3.33a.75.75 0 01.95-.73z',
        { tag: 'circle', cx: '11.3', cy: '9.2', r: '1.0' },
        'M11.3 10.5v2.1'
      ]
    },
    warningTriangle: {
      attrs: {
        viewBox: '0 0 24 24',
        width: '16',
        height: '16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.8',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      shapes: [
        'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z',
        'M12 9v4',
        'M12 17h.01'
      ]
    },
    infoCircle: {
      attrs: {
        viewBox: '0 0 24 24',
        width: '14',
        height: '14',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.8',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      shapes: [
        { tag: 'circle', cx: '12', cy: '12', r: '9.5' },
        'M12 11v5',
        'M12 8h.01'
      ]
    },
    externalLink: {
      attrs: {
        viewBox: '0 0 16 16',
        width: '11',
        height: '11',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.6',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      shapes: ['M5 11L11 5', 'M6 5h5v5']
    },
    modalFolder: {
      attrs: {
        viewBox: '0 0 20 20',
        width: '16',
        height: '16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      shapes: ['M2.5 5.5A1.5 1.5 0 0 1 4 4h3.6l1.7 1.8H16a1.5 1.5 0 0 1 1.5 1.5v7.2A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5V5.5z']
    },
    modalFile: {
      attrs: {
        viewBox: '0 0 20 20',
        width: '16',
        height: '16',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      shapes: [
        'M5.5 2.5h5.8L15 6.2v10.3a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 16.5V4a1.5 1.5 0 0 1 1.5-1.5z',
        'M11 2.5v3.8h4',
        'M7 10.5h6M7 13.5h4'
      ]
    }
  };

  // Safely build an HTML element without HTML string parsing
  function createEl(tag, options = {}, children = []) {
    const el = document.createElement(tag);
    if (options.id) el.id = options.id;
    if (options.className) el.className = options.className;
    if (options.text !== undefined && options.text !== null) {
      el.textContent = String(options.text);
    }
    if (options.attrs) {
      for (const [key, val] of Object.entries(options.attrs)) {
        if (val !== undefined && val !== null) {
          el.setAttribute(key, String(val));
        }
      }
    }
    if (options.dataset) {
      for (const [key, val] of Object.entries(options.dataset)) {
        if (val !== undefined && val !== null) {
          el.dataset[key] = String(val);
        }
      }
    }
    if (options.style) {
      Object.assign(el.style, options.style);
    }
    const childList = Array.isArray(children) ? children : [children];
    for (const child of childList) {
      if (child === null || child === undefined || child === false) continue;
      el.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return el;
  }

  // Safely build an SVG element and its primitives in the SVG namespace
  function createSvg(attrs = {}, shapes = []) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    for (const [key, val] of Object.entries(attrs)) {
      if (val !== undefined && val !== null) {
        svg.setAttribute(key, String(val));
      }
    }
    for (const spec of shapes) {
      if (!spec) continue;
      const { tag = 'path', ...nodeAttrs } = typeof spec === 'string' ? { d: spec } : spec;
      const node = document.createElementNS(SVG_NS, tag);
      for (const [key, val] of Object.entries(nodeAttrs)) {
        if (val !== undefined && val !== null) {
          node.setAttribute(key, String(val));
        }
      }
      svg.appendChild(node);
    }
    return svg;
  }

  // Build an SVG icon node from the centralized SVG_ICONS registry
  function createSvgIcon(name, attrsOverride = {}) {
    const spec = SVG_ICONS[name] || SVG_ICONS.file;
    return createSvg({ ...spec.attrs, ...attrsOverride }, spec.shapes);
  }

  // Build a GPU-composited spinner wrapper around an SVG icon
  function createSpinnerNode(iconName, attrsOverride = {}) {
    return createEl(
      'span',
      { className: 'gemiboost-spinner-composited' },
      createSvgIcon(iconName, attrsOverride)
    );
  }

  // Build a spinner wrapper with an overlaid stop square revealed on hover/focus without resetting spin frames
  function createCancellableSpinnerNode(iconName, attrsOverride = {}) {
    return createEl('span', { className: 'gb-action-spin-wrap' }, [
      createSpinnerNode(iconName, attrsOverride),
      createEl('span', { className: 'gb-export-stop-icon', attrs: { 'aria-hidden': 'true' } }, createSvgIcon('stopSquare'))
    ]);
  }

  // Detect Material "more_vert" kebab menu icon via DOM text/attributes without serializing HTML
  function hasMoreVertIcon(btn) {
    if (!btn) return false;
    if ((btn.textContent || '').includes('more_vert')) return true;
    const classAttr = btn.getAttribute?.('class') || '';
    if (classAttr.toLowerCase().includes('more_vert')) return true;
    const ownAttrs = ['fonticon', 'data-mat-icon-name', 'svgicon', 'data-icon', 'aria-label'];
    for (const attr of ownAttrs) {
      const val = btn.getAttribute?.(attr);
      if (val && val.toLowerCase().includes('more_vert')) return true;
    }
    if (typeof btn.querySelector === 'function') {
      return Boolean(
        btn.querySelector(
          '[fonticon*="more_vert" i], [data-mat-icon-name*="more_vert" i], [svgicon*="more_vert" i], [data-icon*="more_vert" i], [aria-label*="more_vert" i], [class*="more_vert" i]'
        )
      );
    }
    return false;
  }

GemiBoost.UI = {
  _items: [],
  _scrollSpyBound: false,
  _scrollSpyScroller: null,
  _scrollSpyEventTarget: null,
  _scrollSpyHandler: null,
  _layoutSyncBound: false,
  _layoutObserver: null,
  _layoutMutationObserver: null,
  _observedMainContainer: null,
  _observedChatApp: null,
  _observedChatWindow: null,
  _observedScroller: null,
  _observedMutationChatApp: null,
  _observedMutationChatWindow: null,
  _chatWindowMutationObserver: null,
  _layoutSyncRaf: null,
  _cancelAnimation: null,
  _isNavigating: false,
  _btnTimers: { sync: null, export: null, obsidian: null },
  _exportProgressState: null,
  _exportProgressCardEl: null,
  _hoveredProgressBtnId: null,
  _isExportActive: false,
  _isSyncActive: false,
  _fallbackStyleRetryCount: 0,
  _actionToasts: new Map(),

  // Resolve localized UI string via centralized _locales helper
  t: function (key, substitutions, fallback = '') {
    if (GemiBoost.I18n && typeof GemiBoost.I18n.t === 'function') {
      return GemiBoost.I18n.t(key, substitutions, fallback);
    }
    return fallback || key;
  },

  // Get current active language strings from Chrome _locales
  getStrings: function () {
    const t = (key, subs, fallback) => this.t(key, subs, fallback);
    return {
      title: t('tocTitle', null, 'Chat Outline'),
      badgeText: (count) => t('tocBadgeCount', [String(count)], String(count)),
      emptyTitle: t('tocEmptyTitle', null, 'No prompts yet'),
      emptyDesc: t('tocEmptyDesc', null, 'Your chat outline will appear here automatically'),
      syncIdle: t('syncIdle', null, 'Sync full chat history'),
      syncLoading: t('syncLoading', null, 'Syncing full history... (click to cancel)'),
      syncSuccess: t('syncSuccess', null, 'Full history synced'),
      exportIdle: t('exportIdle', null, 'Download as Markdown (.md)'),
      exportSyncing: t('exportSyncing', null, 'Syncing earlier history before download...'),
      exportLoading: t('exportLoading', null, 'Downloading Markdown file...'),
      exportSuccess: t('exportSuccess', null, 'Markdown downloaded'),
      exportCancelAria: t('exportCancelAria', null, 'Cancel export'),
      obsidianIdle: t('obsidianIdle', null, 'Export to Obsidian'),
      obsidianSyncing: t('obsidianSyncing', null, 'Syncing earlier history for Obsidian...'),
      obsidianLoading: t('obsidianLoading', null, 'Exporting to Obsidian...'),
      obsidianSuccess: t('obsidianSuccess', null, 'Exported to Obsidian'),
      obsidianModalTitle: t('obsidianModalTitle', null, 'Export to Obsidian'),
      obsidianModalTitleForced: t('obsidianModalTitleForced', null, 'Export Attachments to Obsidian'),
      obsidianModalFolderLabel: t('obsidianModalFolderLabel', null, 'Note folder'),
      obsidianModalFolderPlaceholder: t('obsidianModalFolderPlaceholder', null, 'e.g., Gemini or Work/AI'),
      obsidianModalTitleLabel: t('obsidianModalTitleLabel', null, 'Title'),
      obsidianModalRecentLabel: t('obsidianModalRecentLabel', null, 'Recent:'),
      obsidianModalSetDefault: t('obsidianModalSetDefault', null, "Remember settings and don't ask again"),
      obsidianVaultTitle: t('obsidianVaultTitle', null, 'Obsidian Vault'),
      obsidianVaultDesc: t('obsidianVaultDesc', null, 'Leave blank for active vault'),
      obsidianVaultRestoreBtn: t('obsidianVaultRestoreBtn', null, 'Connect vault'),
      obsidianModalIncludeAtt: t('obsidianModalIncludeAtt', null, 'Include attachments'),
      obsidianModalSelectVaultPlaceholder: t('obsidianModalSelectVaultPlaceholder', null, 'Select your vault folder'),
      obsidianModalChangeFolder: t('obsidianModalChangeFolder', null, 'Change'),
      obsidianModalZipStatus: t('obsidianModalZipStatus', null, 'Obsidian ZIP package'),
      obsidianModalExportZip: t('obsidianModalExportZip', null, 'Export ZIP'),
      obsidianSavedTitle: t('obsidianSavedTitle', null, 'Note saved'),
      obsidianUpdatedTitle: t('obsidianUpdatedTitle', null, 'Note updated'),
      obsidianConflictSameChatHint: t(
        'obsidianConflictSameChatHint',
        null,
        'This chat is already saved here with this title'
      ),
      obsidianConflictNameCollisionHint: t(
        'obsidianConflictNameCollisionHint',
        null,
        'A note with this name exists — will save as a copy'
      ),
      obsidianModalBtnUpdate: t('obsidianModalBtnUpdate', null, 'Update note'),
      obsidianModalBtnUpdateAlt: t('obsidianModalBtnUpdateAlt', null, 'Update existing'),
      obsidianModalBtnSaveCopy: t('obsidianModalBtnSaveCopy', null, 'Save copy'),
      obsidianOpenInApp: t('obsidianOpenInApp', null, 'Open in Obsidian'),
      obsidianFallbackReasonSecurity: t(
        'obsidianFallbackReasonSecurity',
        null,
        'Browser blocked access to this folder (e.g. iCloud or system directory)'
      ),
      obsidianFallbackReasonNotFound: t(
        'obsidianFallbackReasonNotFound',
        null,
        'The bound Vault folder was moved or deleted'
      ),
      obsidianFallbackReasonNotAllowed: t(
        'obsidianFallbackReasonNotAllowed',
        null,
        'Permission to save to this Vault folder was denied'
      ),
      obsidianFallbackReasonAbort: t(
        'obsidianFallbackReasonAbort',
        null,
        'No Vault selected (restricted folders like iCloud may be unavailable)'
      ),
      obsidianFallbackReasonUnsupported: t(
        'obsidianFallbackReasonUnsupported',
        null,
        "Your browser doesn't support saving directly to an Obsidian Vault"
      ),
      obsidianFallbackReasonUnknown: t(
        'obsidianFallbackReasonUnknown',
        null,
        "Couldn't save to your Obsidian Vault"
      ),
      obsidianFallbackSubMessage: t(
        'obsidianFallbackSubMessage',
        null,
        'Use Obsidian ZIP instead — extract into your Vault for the exact same result.'
      ),
      obsidianFallbackZipOnce: t('obsidianFallbackZipOnce', null, 'Download ZIP once'),
      obsidianFallbackAlwaysZip: t('obsidianFallbackAlwaysZip', null, 'Always use ZIP'),
      obsidianFallbackLearnMore: t('obsidianFallbackLearnMore', null, 'Learn more'),
      cancelBtn: t('cancelBtn', null, 'Cancel'),
      confirmExportBtn: t('confirmExportBtn', null, 'Export'),
      closeTitle: t('closeTitle', null, 'Close'),
      toggleTitle: t('toggleTitle', null, 'Toggle Chat Outline'),
      imageLabel: t('imageLabel', null, 'Image'),
      imageLabelNumbered: (index) => t('imageLabelNumbered', [String(index)], `Image ${index}`),
      fileLabel: t('fileLabel', null, 'File'),
      folderLabel: t('folderLabel', null, 'Folder'),
      githubLabel: t('githubLabel', null, 'GitHub'),
      quoteLabel: t('quoteLabel', null, 'Quote'),
      emptyItemLabel: t('emptyItemLabel', null, '[Empty]'),
      audioFileLabel: t('audioFileLabel', null, 'Audio file'),
      videoFileLabel: t('videoFileLabel', null, 'Video file'),
      exportSectionTitle: t('exportSectionTitle', null, 'Export Preferences'),
      settingBundleAssetsTitle: t('settingBundleAssetsTitle', null, 'Attachments (ZIP)'),
      settingBundleAssetsDescOn: t('settingBundleAssetsDescOn', null, 'Save images, videos, files & Canvas in a ZIP'),
      imagePermInlineNotice: t('imagePermInlineNotice', null, 'Allow access to download images, or images will be skipped'),
      imagePermAllowBtn: t('imagePermAllowBtn', null, 'Allow'),
      permPromptTitle: t('permPromptTitle', null, 'Allow downloading chat images?'),
      permGuideBody: t(
        'permGuideBody',
        null,
        'Grant access once to automatically bundle images into a ZIP. If denied, images are skipped and kept as links.'
      ),
      permGuideAnimSteps: t('permGuideAnimSteps', null, '1. Click icon → 2. Click "Allow" & confirm'),
      permGuideAnimDone: t('permGuideAnimDone', null, 'Allowed — auto-resuming ZIP'),
      permPromptDenyBtn: t('permPromptDenyBtn', null, 'Deny'),
      permGuideOkBtn: t('permGuideOkBtn', null, 'OK'),
      permGuideWaitingTitle: t('permGuideWaitingTitle', null, 'Waiting: click GemiBoost icon to allow'),
      permGuideWaitingCancelBtn: t('permGuideWaitingCancelBtn', null, 'Cancel'),
      permGuideWaitingCancelTitle: t('permGuideWaitingCancelTitle', null, 'Cancel waiting')
    };
  },

  // Check whether styles.css custom properties are active on :root
  hasStylesLoaded: function () {
    if (typeof window === 'undefined' || !document.documentElement) return false;
    try {
      return Boolean(
        window.getComputedStyle(document.documentElement).getPropertyValue('--gb-container-bg').trim()
      );
    } catch (e) {
      return false;
    }
  },

  // Self-heal missing content_scripts CSS (e.g. Chromium/Edge cold-start session restore race).
  // Returns true only when styles.css custom properties are confirmed active; returns false while
  // the fallback stylesheet is still loading or if injection cannot proceed.
  ensureStylesLoaded: function () {
    if (this.hasStylesLoaded()) {
      this._fallbackStyleRetryCount = 0;
      return true;
    }
    if (document.getElementById(FALLBACK_STYLE_ID)) {
      return false;
    }
    if (this._fallbackStyleRetryCount >= MAX_FALLBACK_STYLE_RETRIES) {
      return false;
    }
    if (
      typeof chrome === 'undefined' ||
      !chrome.runtime?.id ||
      typeof chrome.runtime.getURL !== 'function'
    ) {
      return false;
    }
    const target = document.head || document.documentElement;
    if (!target) return false;
    let href;
    try {
      href = chrome.runtime.getURL('styles.css');
    } catch (e) {
      console.warn('GemiBoost: Unable to resolve fallback styles.css URL:', e);
      return false;
    }
    const link = document.createElement('link');
    link.id = FALLBACK_STYLE_ID;
    link.rel = 'stylesheet';
    link.type = 'text/css';
    link.href = href;
    link.addEventListener(
      'load',
      () => {
        if (this.hasStylesLoaded()) {
          this._fallbackStyleRetryCount = 0;
        }
        this.syncLayoutState?.();
        if (document.body?.classList?.contains('gemiboost-toc-open')) {
          this.updateActiveItem?.();
        }
      },
      { once: true }
    );
    link.addEventListener(
      'error',
      () => {
        link.remove();
        this._fallbackStyleRetryCount += 1;
        console.warn(
          `GemiBoost: Failed to load fallback styles.css (${this._fallbackStyleRetryCount}/${MAX_FALLBACK_STYLE_RETRIES}).`
        );
      },
      { once: true }
    );
    target.appendChild(link);
    return false;
  },

  // Ensure the main TOC sidebar drawer is injected into bard-sidenav-container
  ensureDrawerUI: function (callbacks = {}) {
    this.ensureStylesLoaded();
    const { onClose, onSync, onExport, onObsidian } = callbacks;
    const containerId = GemiBoost.Config.DOM_IDS.CONTAINER;
    let container = document.getElementById(containerId);
    if (container) return container;

    const mainContainer = document.querySelector(GemiBoost.Config.SELECTORS.MAIN_CONTAINER);
    if (!mainContainer) return null;

    const strings = this.getStrings();

    container = createEl('div', { id: containerId });
    const innerWrapper = createEl('div', { id: GemiBoost.Config.DOM_IDS.INNER });

    const titleGroup = createEl('div', { className: 'gemiboost-toc-title-group' }, [
      createEl('span', { className: 'gemiboost-toc-title', text: strings.title }),
      createEl('span', {
        id: 'gemiboost-toc-badge',
        className: 'gemiboost-toc-badge is-hidden',
        text: '0'
      })
    ]);

    const headerActionConfigs = [
      {
        id: GemiBoost.Config.DOM_IDS.OBSIDIAN_BTN,
        className: 'gemiboost-toc-obsidian-btn',
        label: strings.obsidianIdle,
        state: 'idle',
        icon: 'obsidian',
        onClick: onObsidian
      },
      {
        id: GemiBoost.Config.DOM_IDS.EXPORT_BTN,
        className: 'gemiboost-toc-export-btn',
        label: strings.exportIdle,
        state: 'idle',
        icon: 'export',
        onClick: onExport
      },
      {
        id: GemiBoost.Config.DOM_IDS.SYNC_BTN,
        className: 'gemiboost-toc-sync-btn',
        label: strings.syncIdle,
        state: 'idle',
        icon: 'sync',
        onClick: onSync
      },
      {
        className: 'gemiboost-toc-close',
        label: strings.closeTitle,
        icon: 'close',
        onClick: onClose
      }
    ];

    const headerActions = headerActionConfigs.map((cfg) => {
      const btn = createEl(
        'button',
        {
          id: cfg.id,
          className: cfg.className,
          attrs: {
            type: 'button',
            title: cfg.label,
            'aria-label': cfg.label
          },
          dataset: cfg.state ? { state: cfg.state } : undefined
        },
        createSvgIcon(cfg.icon)
      );
      btn.addEventListener('click', () => {
        if (cfg.onClick) cfg.onClick();
      });
      if (cfg.id === GemiBoost.Config.DOM_IDS.EXPORT_BTN || cfg.id === GemiBoost.Config.DOM_IDS.OBSIDIAN_BTN) {
        this._bindExportProgressHover(btn);
      }
      return btn;
    });

    const header = createEl('div', { className: 'gemiboost-toc-header' }, [
      titleGroup,
      createEl('div', { className: 'gemiboost-toc-header-actions' }, headerActions)
    ]);

    const list = createEl('ul', { id: GemiBoost.Config.DOM_IDS.LIST });

    innerWrapper.appendChild(header);
    innerWrapper.appendChild(list);
    container.appendChild(innerWrapper);

    mainContainer.appendChild(container);
    this.bindLayoutSync();
    return container;
  },

  // Mount the toggle button into Gemini's top action toolbar
  mountToggleButton: function (callbacks = {}) {
    this.ensureStylesLoaded();
    const { onClick } = callbacks;
    const isChatPage = GemiBoost.Utils.isChatPage();
    const toggleBtnId = GemiBoost.Config.DOM_IDS.TOGGLE_BTN;
    let toggleBtn = document.getElementById(toggleBtnId);

    if (!isChatPage) {
      if (toggleBtn) toggleBtn.remove();
      document.body?.classList?.remove('gemiboost-canvas-fullscreen');
      return null;
    }

    const toggleMountExclude =
      GemiBoost.Config.SELECTORS.TOGGLE_MOUNT_EXCLUDE ||
      GemiBoost.Config.SELECTORS.CHAT_SCROLLER_EXCLUDE;

    // Check if an existing button was attached to an invalid or off-screen container
    // Note: Do not remove solely on width===0 because body.gemiboost-toc-open intentionally hides #gemiboost-toc-toggle
    if (toggleBtn) {
      const isMisplaced =
        toggleBtn.parentElement === document.body ||
        toggleBtn.closest(toggleMountExclude);
      const bRect = toggleBtn.getBoundingClientRect();
      if (isMisplaced || bRect.top < 0 || bRect.top > 100) {
        toggleBtn.remove();
        toggleBtn = null;
      }
    }

    const isHorizontalRowContainer = (el) => {
      if (!el || el === document.body || el === document.documentElement) return false;
      const style = window.getComputedStyle(el);
      if (!style) return false;
      const display = style.display;
      if (display === 'flex' || display === 'inline-flex') {
        return style.flexDirection === 'row';
      }
      if (display === 'grid' || display === 'inline-grid') {
        const cols = (style.gridTemplateColumns || '').trim();
        return (
          (style.gridAutoFlow || '').includes('column') ||
          (cols !== '' && cols !== 'none' && cols.split(/\s+/).length > 1)
        );
      }
      return false;
    };

    const isVisibleTopBarBtn = (btn, requireRightHalf) => {
      if (!btn || btn.id === toggleBtnId) return false;
      if (btn.closest(toggleMountExclude)) return false;
      const rect = btn.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (rect.top < 0 || rect.top > 80) return false;
      if (requireRightHalf && rect.right <= window.innerWidth / 2) return false;
      return true;
    };

    // Tier 1: language-independent more_vert icon or conversation-actions-icon wrapper
    // Tier 2: strict aria-label fallback (conversation && actions, explicitly excluding Share)
    const pickBestKebabButton = (nodeList, requireRightHalf) => {
      const moreVertCandidates = [];
      const ariaCandidates = [];

      for (const btn of nodeList) {
        if (!isVisibleTopBarBtn(btn, requireRightHalf)) continue;

        if (hasMoreVertIcon(btn) || Boolean(btn.closest('conversation-actions-icon'))) {
          moreVertCandidates.push(btn);
          continue;
        }

        const ariaLabel = (btn.getAttribute('aria-label') || '').toLowerCase();
        if (ariaLabel.includes('share')) continue;

        const isStrictActionLabel =
          ariaLabel.includes('open menu for conversation actions') ||
          (ariaLabel.includes('conversation') && ariaLabel.includes('actions')) ||
          ariaLabel.includes('more options') ||
          ariaLabel.includes('more actions');

        if (isStrictActionLabel) {
          ariaCandidates.push(btn);
        }
      }

      const pool = moreVertCandidates.length > 0 ? moreVertCandidates : ariaCandidates;
      if (pool.length === 0) return null;

      // Prefer the rightmost visible candidate in the top bar
      pool.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
      return pool[0];
    };

    // Walk up from kebabBtn to ensure we insert as a sibling inside a horizontal flex/grid row,
    // never inside a single-button block wrapper where #gemiboost-toc-toggle would stack vertically.
    const resolveHorizontalRowAnchor = (btn, boundaryEl) => {
      const baseAnchor =
        btn.closest('conversation-actions-icon') ||
        btn.closest('gem-icon-button') ||
        btn;

      let cur = baseAnchor;
      for (let depth = 0; depth < 4; depth++) {
        const parent = cur.parentElement;
        if (!parent || parent === document.body || parent === document.documentElement) break;
        if (isHorizontalRowContainer(parent)) {
          return cur;
        }
        if (boundaryEl && cur === boundaryEl) break;
        cur = parent;
      }
      return baseAnchor;
    };

    // 1. Primary: Search for conversation actions button within non-excluded top bar containers
    let topBar = null;
    for (const selector of GemiBoost.Config.SELECTORS.TOP_BAR_CONTAINERS) {
      const candidates = document.querySelectorAll(selector);
      for (const candidate of candidates) {
        if (!candidate.closest(toggleMountExclude)) {
          topBar = candidate;
          break;
        }
      }
      if (topBar) break;
    }

    let kebabBtn = null;
    if (topBar) {
      kebabBtn = pickBestKebabButton(topBar.querySelectorAll('button, [role="button"]'), false);
    }

    // 2. Secondary fallback: Search globally on the right half of the top bar
    if (!kebabBtn) {
      kebabBtn = pickBestKebabButton(document.querySelectorAll('button, [role="button"]'), true);
    }

    // 3. If kebab button is found, pin toggle button immediately before its horizontal-row anchor
    if (kebabBtn) {
      const targetAnchor = resolveHorizontalRowAnchor(kebabBtn, topBar);
      if (targetAnchor && targetAnchor.parentElement) {
        if (!targetAnchor.closest(toggleMountExclude)) {
          if (!toggleBtn) toggleBtn = this.buildButtonElement(onClick);
          const parent = targetAnchor.parentElement;
          if (toggleBtn.parentElement !== parent || toggleBtn.nextElementSibling !== targetAnchor) {
            toggleBtn.classList.add('gemiboost-native-btn');
            parent.insertBefore(toggleBtn, targetAnchor);
          }
          this._syncToggleExportRing();
          this._syncCanvasLayoutState();
          return toggleBtn;
        }
      }
    }

    // 4. Fallback if kebab button not found yet: append to a non-excluded horizontal top toolbar container
    // (appendChild keeps it on the right side instead of flashing at firstChild on the far left)
    for (const selector of GemiBoost.Config.SELECTORS.TOP_BAR_ACTIONS) {
      const candidates = document.querySelectorAll(selector);
      for (const topBarActions of candidates) {
        if (
          !topBarActions.closest(toggleMountExclude) &&
          isHorizontalRowContainer(topBarActions) &&
          topBarActions.querySelectorAll('button, [role="button"]').length > 0
        ) {
          if (!toggleBtn) toggleBtn = this.buildButtonElement(onClick);
          if (toggleBtn.parentElement !== topBarActions) {
            toggleBtn.classList.add('gemiboost-native-btn');
            topBarActions.appendChild(toggleBtn);
          }
          this._syncToggleExportRing();
          this._syncCanvasLayoutState();
          return toggleBtn;
        }
      }
    }

    this._syncCanvasLayoutState();
    return null;
  },

  // Build the toggle button element
  buildButtonElement: function (onClick) {
    const strings = this.getStrings();
    const toggleBtn = createEl(
      'button',
      {
        id: GemiBoost.Config.DOM_IDS.TOGGLE_BTN,
        className: 'gemiboost-native-btn',
        attrs: {
          type: 'button',
          title: strings.toggleTitle,
          'aria-label': strings.toggleTitle
        }
      },
      createSvgIcon('toggle')
    );
    toggleBtn.addEventListener('click', () => {
      if (onClick) onClick();
    });
    return toggleBtn;
  },

  // Return the first matching chat history scroll container element
  _findChatScroller: function () {
    const scrollerSelectors = GemiBoost.Config.SELECTORS.CHAT_SCROLLER || [];
    for (const sel of scrollerSelectors) {
      const scroller = document.querySelector(sel);
      if (scroller) return scroller;
    }
    return null;
  },

  // Rebind layout observers when SPA nodes are replaced, then synchronize fullscreen Canvas state
  _syncCanvasLayoutState: function () {
    const curMainContainer = document.querySelector(GemiBoost.Config.SELECTORS.MAIN_CONTAINER);
    const curChatApp = document.querySelector('chat-app');
    const curChatWindow = document.querySelector('chat-window');
    const curScroller = this._findChatScroller();
    const hasResizeObserver = typeof ResizeObserver !== 'undefined';
    const hasMutationObserver = typeof MutationObserver !== 'undefined';

    const needsRebind =
      !this._layoutSyncBound ||
      (hasResizeObserver && (
        curMainContainer !== this._observedMainContainer ||
        curChatApp !== this._observedChatApp ||
        curChatWindow !== this._observedChatWindow ||
        curScroller !== this._observedScroller
      )) ||
      (hasMutationObserver && (
        curChatApp !== this._observedMutationChatApp ||
        curChatWindow !== this._observedMutationChatWindow
      ));

    if (needsRebind) {
      this.bindLayoutSync();
    } else {
      this.syncLayoutState();
    }
  },

  // Detect whether Gemini Canvas / immersive panel is currently expanded to fullscreen
  isCanvasFullscreen: function () {
    if (typeof document === 'undefined' || typeof window === 'undefined') return false;

    const panelSelector =
      GemiBoost.Config.SELECTORS.IMMERSIVE_PANEL ||
      'immersive-panel, code-immersive-panel, extended-response-panel';
    const panels = document.querySelectorAll(panelSelector);

    let visiblePanelRect = null;
    let maxVisibleArea = 0;
    for (const panel of panels) {
      const rect = panel.getBoundingClientRect();
      if (rect.width <= 200 || rect.height <= 200) continue;

      if (typeof window.getComputedStyle === 'function') {
        const style = window.getComputedStyle(panel);
        if (
          style &&
          (style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.visibility === 'collapse' ||
            parseFloat(style.opacity) === 0)
        ) {
          continue;
        }
      }

      const area = rect.width * rect.height;
      if (area > maxVisibleArea) {
        maxVisibleArea = area;
        visiblePanelRect = rect;
      }
    }

    // No visible Canvas/immersive panel => definitely not fullscreen Canvas
    if (!visiblePanelRect) return false;

    // Signal 1: Gemini native fullscreen Canvas class on chat-window
    if (document.querySelector('chat-window.full-width-immersive')) {
      return true;
    }

    // Signal 2: Geometric viewport coverage (split-screen is typically 45%-65% width)
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    if (vw > 0 && vh > 0 && visiblePanelRect.width >= vw * 0.82 && visiblePanelRect.height >= vh * 0.75) {
      return true;
    }

    // Signal 3: Chat history scroller collapsed/hidden while Canvas panel is visible
    const scroller = this._findChatScroller();
    if (scroller) {
      const sRect = scroller.getBoundingClientRect();
      if (sRect.width <= 40 || sRect.height <= 40) {
        return true;
      }
    }

    return false;
  },

  // Synchronize CSS top offset and fullscreen Canvas state across viewports
  syncLayoutState: function () {
    if (typeof document === 'undefined' || !document.body) return;

    const isCanvasFs = this.isCanvasFullscreen();
    const wasCanvasFs = document.body.classList.contains('gemiboost-canvas-fullscreen');
    if (isCanvasFs !== wasCanvasFs) {
      document.body.classList.toggle('gemiboost-canvas-fullscreen', isCanvasFs);
      if (isCanvasFs) {
        this.hideExportProgressCard({ clearState: false });
      }
    }

    const mainContainer = document.querySelector(GemiBoost.Config.SELECTORS.MAIN_CONTAINER);
    const chatApp = document.querySelector('chat-app');

    let topOffset = 0;
    if (mainContainer) {
      const mainRect = mainContainer.getBoundingClientRect();
      if (mainRect.height > 0) {
        if (chatApp) {
          const chatRect = chatApp.getBoundingClientRect();
          topOffset = Math.max(0, mainRect.top - chatRect.top);
        } else {
          topOffset = Math.max(0, mainRect.top);
        }
      }
    }

    const normalizedOffset = Math.round(topOffset * 100) / 100;
    const nextValue = `${normalizedOffset}px`;
    if (document.body.style.getPropertyValue('--gb-toc-top-offset') !== nextValue) {
      document.body.style.setProperty('--gb-toc-top-offset', nextValue);
    }
    if (this._exportProgressCardEl?.classList?.contains('is-visible')) {
      const exportBtn = document.getElementById(GemiBoost.Config.DOM_IDS.EXPORT_BTN);
      if (exportBtn) {
        this._positionExportProgressCard(exportBtn);
      }
    }
  },

  // Bind resize, size, and class/style observers so layout adapts across viewports
  bindLayoutSync: function () {
    const scheduleSync = () => {
      if (this._layoutSyncRaf !== null) return;
      this._layoutSyncRaf = requestAnimationFrame(() => {
        this._layoutSyncRaf = null;
        this.syncLayoutState();
      });
    };

    if (!this._layoutSyncBound) {
      this._layoutSyncBound = true;
      window.addEventListener('resize', scheduleSync, { passive: true });
    }

    const mainContainer = document.querySelector(GemiBoost.Config.SELECTORS.MAIN_CONTAINER);
    const chatApp = document.querySelector('chat-app');
    const chatWindow = document.querySelector('chat-window');
    const scroller = this._findChatScroller();

    if (typeof ResizeObserver !== 'undefined') {
      if (!this._layoutObserver) {
        this._layoutObserver = new ResizeObserver(scheduleSync);
      }
      const observeResizeTarget = (target, refKey) => {
        const prev = this[refKey];
        if (target === prev) return;
        if (prev) {
          this._layoutObserver.unobserve(prev);
        }
        if (target) {
          this._layoutObserver.observe(target);
          this[refKey] = target;
        } else {
          this[refKey] = null;
        }
      };
      observeResizeTarget(mainContainer, '_observedMainContainer');
      observeResizeTarget(chatApp, '_observedChatApp');
      observeResizeTarget(chatWindow, '_observedChatWindow');
      observeResizeTarget(scroller, '_observedScroller');
    }

    if (typeof MutationObserver !== 'undefined') {
      if (!this._layoutMutationObserver) {
        this._layoutMutationObserver = new MutationObserver(scheduleSync);
      }
      if (chatApp !== this._observedMutationChatApp) {
        this._layoutMutationObserver.disconnect();
        if (chatApp) {
          this._layoutMutationObserver.observe(chatApp, {
            attributes: true,
            attributeFilter: ['class', 'style']
          });
        }
        this._observedMutationChatApp = chatApp || null;
      }

      if (!this._chatWindowMutationObserver) {
        this._chatWindowMutationObserver = new MutationObserver(scheduleSync);
      }
      if (chatWindow !== this._observedMutationChatWindow) {
        this._chatWindowMutationObserver.disconnect();
        if (chatWindow) {
          this._chatWindowMutationObserver.observe(chatWindow, {
            attributes: true,
            attributeFilter: ['class', 'style']
          });
        }
        this._observedMutationChatWindow = chatWindow || null;
      }
    }

    this.syncLayoutState();
  },

  // Toggle drawer open/close visibility
  setDrawerVisible: function (show) {
    const container = document.getElementById(GemiBoost.Config.DOM_IDS.CONTAINER);
    if (container) {
      if (show) {
        this.bindLayoutSync();
        container.classList.add('panel-visible');
        document.body.classList.add('gemiboost-toc-open');
        this.setupScrollSpy();
        this.updateActiveItem();
      } else {
        container.classList.remove('panel-visible');
        document.body.classList.remove('gemiboost-toc-open');
        this.hideExportProgressCard({ clearState: false });
      }
    } else {
      if (!show) {
        document.body.classList.remove('gemiboost-toc-open');
        this.hideExportProgressCard({ clearState: false });
      }
    }
    this._syncToggleExportRing();
  },

  // Detach active scroll spy listener from previous scroll container or window target
  teardownScrollSpy: function () {
    const prevTarget = this._scrollSpyEventTarget || this._scrollSpyScroller;
    if (prevTarget && this._scrollSpyHandler && typeof prevTarget.removeEventListener === 'function') {
      prevTarget.removeEventListener('scroll', this._scrollSpyHandler);
    }
    if (this._scrollSpyHandler && typeof this._scrollSpyHandler.cancel === 'function') {
      this._scrollSpyHandler.cancel();
    }
    this._scrollSpyScroller = null;
    this._scrollSpyEventTarget = null;
    this._scrollSpyBound = false;
  },

  // Setup lightweight scroll spy for tracking active turn in chat (re-binds if scroller changes or is rebuilt)
  setupScrollSpy: function () {
    const scroller = GemiBoost.Utils && GemiBoost.Utils.getChatScrollContainer ? GemiBoost.Utils.getChatScrollContainer() : null;
    if (!scroller) return false;

    // Chromium fires viewport scroll events on window rather than document.documentElement
    const eventTarget =
      typeof document !== 'undefined' &&
      scroller === document.documentElement &&
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function'
        ? window
        : scroller;

    if (
      this._scrollSpyBound &&
      this._scrollSpyScroller === scroller &&
      this._scrollSpyEventTarget === eventTarget &&
      scroller.isConnected !== false
    ) {
      return false;
    }

    const prevTarget = this._scrollSpyEventTarget || this._scrollSpyScroller;
    if (prevTarget && this._scrollSpyHandler && typeof prevTarget.removeEventListener === 'function') {
      prevTarget.removeEventListener('scroll', this._scrollSpyHandler);
    }
    if (this._scrollSpyHandler && typeof this._scrollSpyHandler.cancel === 'function') {
      this._scrollSpyHandler.cancel();
    }

    if (!this._scrollSpyHandler) {
      this._scrollSpyHandler = GemiBoost.Utils.debounce(() => {
        if (!this._scrollSpyBound) return;
        this.updateActiveItem();
      }, 150);
    }

    this._scrollSpyScroller = scroller;
    this._scrollSpyEventTarget = eventTarget;
    this._scrollSpyBound = true;
    eventTarget.addEventListener('scroll', this._scrollSpyHandler, { passive: true });
    return true;
  },

  // Highlight TOC item corresponding to current viewport position
  updateActiveItem: function () {
    // Suppress scroll spy updates while active auto-navigation is in progress
    if (this._isNavigating) return;

    const scroller = GemiBoost.Utils && GemiBoost.Utils.getChatScrollContainer ? GemiBoost.Utils.getChatScrollContainer() : null;
    if (!scroller) return;
    const queries = GemiBoost.Utils.getUserQueryElements();
    if (queries.length === 0) return;

    // Treat viewport-level fallback scrollers as top=0 because documentElement.getBoundingClientRect().top becomes negative on scroll
    const isRootScroller =
      typeof document !== 'undefined' &&
      (scroller === document.documentElement || scroller === document.body);
    const scrollerTop = isRootScroller
      ? 0
      : (typeof scroller.getBoundingClientRect === 'function' ? scroller.getBoundingClientRect().top : 0);
    let activeQuery = null;

    for (let i = 0; i < queries.length; i++) {
      const rect = queries[i].getBoundingClientRect();
      if (rect.top <= scrollerTop + 250) {
        activeQuery = queries[i];
      } else {
        break;
      }
    }

    if (!activeQuery && queries.length > 0) activeQuery = queries[0];
    if (!activeQuery) return;

    const activeIndex = this.inferQueryIndex(activeQuery);
    if (activeIndex === -1) return;

    const list = document.getElementById(GemiBoost.Config.DOM_IDS.LIST);
    if (!list) return;

    const currentActive = list.querySelector('.gemiboost-toc-item.is-active');
    if (currentActive && parseInt(currentActive.dataset.queryIndex, 10) === activeIndex) {
      return; // Already active, zero DOM touch
    }

    const items = list.querySelectorAll('.gemiboost-toc-item');
    items.forEach((li) => {
      const qIdx = parseInt(li.dataset.queryIndex, 10);
      if (qIdx === activeIndex) {
        li.classList.add('is-active');
      } else {
        li.classList.remove('is-active');
      }
    });
  },

  // Schedule auto-reset back to idle while cancelling any stale cooldown timer on the same button
  scheduleButtonReset: function (btnKey, delayMs) {
    if (!this._btnTimers) {
      this._btnTimers = { sync: null, export: null, obsidian: null };
    }
    if (this._btnTimers[btnKey]) {
      clearTimeout(this._btnTimers[btnKey]);
      this._btnTimers[btnKey] = null;
    }
    const setters = {
      sync: () => this.setSyncButtonState('idle'),
      export: () => this.setExportButtonState('idle'),
      obsidian: () => this.setObsidianButtonState('idle')
    };
    const setter = setters[btnKey];
    if (!setter) return;
    this._btnTimers[btnKey] = setTimeout(() => {
      this._btnTimers[btnKey] = null;
      setter();
    }, delayMs);
  },

  // Shared button state updater preserving CSS spin animation across loading/syncing sub-states
  _applyActionButtonState: function (cfg, state, tooltip) {
    const btn = document.getElementById(cfg.btnId);
    if (!btn) return;

    if (this._btnTimers && this._btnTimers[cfg.key]) {
      clearTimeout(this._btnTimers[cfg.key]);
      this._btnTimers[cfg.key] = null;
    }

    const getVisualGroup = (s) => {
      if (cfg.spinStates.includes(s)) return 'spin';
      if (s === cfg.successState) return 'success';
      return 'idle';
    };

    const prevState = btn.dataset.state || (
      btn.classList.contains(cfg.spinClass) ? cfg.spinStates[0] :
      btn.classList.contains(cfg.successClass) ? cfg.successState : 'idle'
    );
    const nextGroup = getVisualGroup(state);
    const prevGroup = getVisualGroup(prevState);

    btn.dataset.state = state;

    if (prevGroup !== nextGroup) {
      if (nextGroup === 'spin') {
        btn.classList.remove(cfg.successClass);
        btn.classList.add(cfg.spinClass);
        btn.replaceChildren(cfg.buildSpin());
      } else if (nextGroup === 'success') {
        btn.classList.remove(cfg.spinClass);
        btn.classList.add(cfg.successClass);
        btn.replaceChildren(cfg.buildSuccess());
      } else {
        btn.classList.remove(cfg.spinClass, cfg.successClass);
        btn.replaceChildren(cfg.buildIdle());
      }
    }

    const finalTooltip = tooltip || cfg.defaultTooltip(state);
    if (nextGroup === 'spin' && cfg.omitSpinTitle) {
      btn.removeAttribute('title');
      btn.setAttribute('aria-label', cfg.spinAriaLabel || finalTooltip);
    } else if (nextGroup === 'spin' && cfg.spinAriaLabel) {
      btn.setAttribute('title', cfg.spinAriaLabel);
      btn.setAttribute('aria-label', cfg.spinAriaLabel);
    } else {
      btn.setAttribute('title', finalTooltip);
      btn.setAttribute('aria-label', finalTooltip);
    }
  },

  // Safe selector matcher for :hover and :focus-visible checks
  _matchesSelectorSafe: function (el, selector) {
    try {
      return Boolean(el && typeof el.matches === 'function' && el.matches(selector));
    } catch (e) {
      return false;
    }
  },

  // Bind hover/keyboard-focus listeners on export action buttons to reveal the progress card
  _bindExportProgressHover: function (btn) {
    if (!btn || btn.dataset?.gbProgressBound === '1') return;
    if (btn.dataset) {
      btn.dataset.gbProgressBound = '1';
    }
    btn.addEventListener('mouseenter', () => {
      this._hoveredProgressBtnId = btn.id;
      if (btn.classList.contains('is-loading')) {
        this.showExportProgressCard(btn);
      }
    });
    btn.addEventListener('mouseleave', () => {
      if (this._hoveredProgressBtnId === btn.id) {
        this._hoveredProgressBtnId = null;
      }
      this.hideExportProgressCard({ clearState: false });
    });
    btn.addEventListener('focus', () => {
      if (btn.classList.contains('is-loading') && this._matchesSelectorSafe(btn, ':focus-visible')) {
        this._hoveredProgressBtnId = btn.id;
        this.showExportProgressCard(btn);
      }
    });
    btn.addEventListener('blur', () => {
      if (this._hoveredProgressBtnId === btn.id) {
        this._hoveredProgressBtnId = null;
      }
      this.hideExportProgressCard({ clearState: false });
    });
  },

  // Resolve the active export button element for anchoring the progress card
  _resolveProgressAnchorButton: function (target) {
    if (target === 'obsidian') {
      return document.getElementById(GemiBoost.Config.DOM_IDS.OBSIDIAN_BTN);
    }
    if (target === 'markdown') {
      return document.getElementById(GemiBoost.Config.DOM_IDS.EXPORT_BTN);
    }
    if (this._hoveredProgressBtnId) {
      const hoveredBtn = document.getElementById(this._hoveredProgressBtnId);
      if (hoveredBtn && hoveredBtn.classList?.contains('is-loading')) {
        return hoveredBtn;
      }
    }
    const exportBtn = document.getElementById(GemiBoost.Config.DOM_IDS.EXPORT_BTN);
    if (exportBtn && exportBtn.classList?.contains('is-loading')) return exportBtn;
    const obsidianBtn = document.getElementById(GemiBoost.Config.DOM_IDS.OBSIDIAN_BTN);
    if (obsidianBtn && obsidianBtn.classList?.contains('is-loading')) return obsidianBtn;
    return exportBtn || obsidianBtn;
  },

  // Lazy-create the top-layer minimal progress card mounted directly on document.body
  _ensureExportProgressCard: function () {
    if (this._exportProgressCardEl && this._exportProgressCardEl.isConnected) {
      return this._exportProgressCardEl;
    }
    const existing = document.getElementById('gemiboost-export-progress-card');
    if (existing) {
      this._exportProgressCardEl = existing;
      return existing;
    }
    if (!document.body) return null;

    const card = createEl(
      'div',
      {
        id: 'gemiboost-export-progress-card',
        className: 'gb-export-progress-card',
        attrs: { role: 'status', 'aria-live': 'polite' }
      },
      [
        createEl('div', { className: 'gb-export-progress-text' }),
        createEl('div', { className: 'gb-export-progress-track' }, [
          createEl('div', { className: 'gb-export-progress-fill' })
        ])
      ]
    );
    document.body.appendChild(card);
    this._exportProgressCardEl = card;
    return card;
  },

  // Render cached progress text and bar width inside the minimal progress card
  _renderExportProgressCard: function () {
    const card = this._exportProgressCardEl;
    const state = this._exportProgressState;
    if (!card || !state) return;

    const textEl = card.querySelector('.gb-export-progress-text');
    const fillEl = card.querySelector('.gb-export-progress-fill');
    if (textEl) {
      textEl.textContent = state.text || '';
    }
    if (fillEl) {
      if (state.indeterminate || !(state.total > 0)) {
        fillEl.classList.add('is-indeterminate');
        fillEl.style.width = '';
      } else {
        fillEl.classList.remove('is-indeterminate');
        const pct = Math.max(6, Math.min(100, Math.round((state.done / state.total) * 100)));
        fillEl.style.width = `${pct}%`;
      }
    }
  },

  // Position the progress card right-aligned beneath the export button within viewport bounds
  _positionExportProgressCard: function (anchorBtn) {
    const card = this._exportProgressCardEl;
    if (!card || !anchorBtn || typeof anchorBtn.getBoundingClientRect !== 'function') return;
    const rect = anchorBtn.getBoundingClientRect();
    const vw = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280;
    const top = Math.max(8, Math.round(rect.bottom + 8));
    const cardWidth = card.offsetWidth || 0;
    card.style.top = `${top}px`;
    if (cardWidth > 0 && rect.right - cardWidth < 12) {
      card.style.left = '12px';
      card.style.right = 'auto';
    } else {
      card.style.left = 'auto';
      card.style.right = `${Math.max(12, Math.round(vw - rect.right))}px`;
    }
  },

  // Update active export progress and sync card when already visible or hovered
  updateExportProgress: function ({ text = '', done = 0, total = 0, indeterminate = true, target = '' } = {}) {
    this._exportProgressState = {
      text: String(text || ''),
      done: Number(done) || 0,
      total: Number(total) || 0,
      indeterminate: Boolean(indeterminate),
      target: target || this._exportProgressState?.target || ''
    };

    const anchorBtn = this._resolveProgressAnchorButton(this._exportProgressState.target);
    const isCardVisible = Boolean(this._exportProgressCardEl?.classList?.contains('is-visible'));
    if (isCardVisible) {
      this._renderExportProgressCard();
      if (anchorBtn) {
        this._positionExportProgressCard(anchorBtn);
      }
      return;
    }

    if (
      anchorBtn &&
      anchorBtn.classList.contains('is-loading') &&
      (this._hoveredProgressBtnId === anchorBtn.id ||
        this._matchesSelectorSafe(anchorBtn, ':hover') ||
        this._matchesSelectorSafe(anchorBtn, ':focus-visible'))
    ) {
      this.showExportProgressCard(anchorBtn);
    }
  },

  // Reveal the minimal progress card anchored to the loading export button
  showExportProgressCard: function (anchorBtn) {
    const btn = anchorBtn || this._resolveProgressAnchorButton(this._exportProgressState?.target);
    if (!btn || !btn.classList?.contains('is-loading')) return;
    if (!this._exportProgressState || !this._exportProgressState.text) return;
    const isDrawerOpen = document.body?.classList?.contains('gemiboost-toc-open');
    if (isDrawerOpen === false && document.getElementById(GemiBoost.Config.DOM_IDS.CONTAINER)) {
      return;
    }

    const card = this._ensureExportProgressCard();
    if (!card) return;
    this._renderExportProgressCard();
    card.classList.add('is-visible');
    this._positionExportProgressCard(btn);
  },

  // Hide the minimal progress card (optionally preserving cached state across hover leave)
  hideExportProgressCard: function ({ clearState = true } = {}) {
    if (clearState) {
      this._exportProgressState = null;
      this._hoveredProgressBtnId = null;
    }
    if (this._exportProgressCardEl) {
      this._exportProgressCardEl.classList.remove('is-visible');
    }
  },

  // Sync the subtle rotating blue ring on the collapsed TOC toggle button
  _syncToggleExportRing: function () {
    const toggleBtn = document.getElementById(GemiBoost.Config.DOM_IDS.TOGGLE_BTN);
    if (!toggleBtn) return;

    const container = document.getElementById(GemiBoost.Config.DOM_IDS.CONTAINER);
    const isDrawerOpen =
      Boolean(document.body?.classList?.contains('gemiboost-toc-open')) ||
      Boolean(container?.classList?.contains('panel-visible'));
    const shouldShow = Boolean((this._isExportActive || this._isSyncActive) && !isDrawerOpen);

    if (shouldShow) {
      toggleBtn.classList.add('is-exporting');
      if (!toggleBtn.querySelector('.gb-toggle-export-ring')) {
        toggleBtn.appendChild(createSvgIcon('toggleExportRing', { class: 'gb-toggle-export-ring' }));
      }
    } else {
      toggleBtn.classList.remove('is-exporting');
      const existingRing = toggleBtn.querySelector('.gb-toggle-export-ring');
      if (existingRing) {
        existingRing.remove();
      }
    }
  },

  // Set whether a background export is currently running for collapsed toggle feedback
  setToggleExportingState: function (isExporting) {
    this._isExportActive = Boolean(isExporting);
    this._syncToggleExportRing();
  },

  // Set whether a manual history sync is currently running for collapsed toggle feedback
  setToggleSyncingState: function (isSyncing) {
    this._isSyncActive = Boolean(isSyncing);
    this._syncToggleExportRing();
  },

  // Update sync button icon and state without disrupting ongoing CSS animations
  setSyncButtonState: function (state, tooltip) {
    const strings = this.getStrings();
    this._applyActionButtonState(
      {
        key: 'sync',
        btnId: GemiBoost.Config.DOM_IDS.SYNC_BTN,
        spinStates: ['syncing'],
        successState: 'synced',
        spinClass: 'is-syncing',
        successClass: 'is-synced',
        omitSpinTitle: false,
        buildSpin: () => createCancellableSpinnerNode('sync', { width: '16', height: '16' }),
        buildSuccess: () => createSvgIcon('check'),
        buildIdle: () => createSvgIcon('sync', { width: '16', height: '16' }),
        defaultTooltip: (s) => (s === 'syncing' ? strings.syncLoading : s === 'synced' ? strings.syncSuccess : strings.syncIdle)
      },
      state,
      tooltip
    );
  },

  // Update export button state in top header without resetting spinner on syncing -> exporting
  setExportButtonState: function (state, tooltip) {
    const strings = this.getStrings();
    this._applyActionButtonState(
      {
        key: 'export',
        btnId: GemiBoost.Config.DOM_IDS.EXPORT_BTN,
        spinStates: ['syncing', 'exporting'],
        successState: 'success',
        spinClass: 'is-loading',
        successClass: 'is-success',
        omitSpinTitle: true,
        spinAriaLabel: strings.exportCancelAria,
        buildSpin: () => createCancellableSpinnerNode('spinnerRing'),
        buildSuccess: () => createSvgIcon('check'),
        buildIdle: () => createSvgIcon('export'),
        defaultTooltip: (s) => (s === 'syncing' ? strings.exportSyncing : s === 'exporting' ? strings.exportLoading : s === 'success' ? strings.exportSuccess : strings.exportIdle)
      },
      state,
      tooltip
    );
  },

  // Update Obsidian export button state in top header without resetting spinner on syncing -> loading
  setObsidianButtonState: function (state, tooltip) {
    const strings = this.getStrings();
    this._applyActionButtonState(
      {
        key: 'obsidian',
        btnId: GemiBoost.Config.DOM_IDS.OBSIDIAN_BTN,
        spinStates: ['syncing', 'loading'],
        successState: 'success',
        spinClass: 'is-loading',
        successClass: 'is-success',
        omitSpinTitle: true,
        spinAriaLabel: strings.exportCancelAria,
        buildSpin: () => createCancellableSpinnerNode('spinnerRing'),
        buildSuccess: () => createSvgIcon('check'),
        buildIdle: () => createSvgIcon('obsidian'),
        defaultTooltip: (s) => (s === 'syncing' ? strings.obsidianSyncing : s === 'loading' ? strings.obsidianLoading : s === 'success' ? strings.obsidianSuccess : strings.obsidianIdle)
      },
      state,
      tooltip
    );
  },

  // Dismiss an active action toast cleanly (optionally immediately to prevent overlap during mutual exclusion)
  hideActionToast: function (id = 'gemiboost-action-toast', immediate = false) {
    const existingEntry = this._actionToasts?.get(id);
    if (existingEntry?.timer) {
      clearTimeout(existingEntry.timer);
    }
    this._actionToasts?.delete(id);
    const el = document.getElementById(id);
    if (!el || !el.parentNode) return;
    if (immediate) {
      el.parentNode.removeChild(el);
      return;
    }
    el.classList.add('is-closing');
    setTimeout(() => {
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    }, 180);
  },

  // Show a non-blocking high-z-index action toast above overlays and modals
  showActionToast: function (options = {}) {
    const {
      id = 'gemiboost-action-toast',
      tone = 'neutral',
      iconName = '',
      message = '',
      subMessage = '',
      linkText = '',
      linkHref = '',
      onLinkClick = null,
      actions = [],
      compactCard = false,
      durationMs = 0
    } = options;
    if (!document.body || !message) return null;

    const strings = this.getStrings();
    const prevEntry = this._actionToasts?.get(id);
    if (prevEntry?.timer) {
      clearTimeout(prevEntry.timer);
    }
    const prevEl = document.getElementById(id);
    if (prevEl && prevEl.parentNode) {
      prevEl.parentNode.removeChild(prevEl);
    }

    const normalizedActions = Array.isArray(actions) ? actions : [];
    const hasLinkClick = typeof onLinkClick === 'function';
    const hasValidLink = Boolean(linkText && (hasLinkClick || (linkHref && /^https?:\/\//i.test(linkHref))));
    const isCompactCard = Boolean(compactCard && !hasValidLink && normalizedActions.length <= 1);
    const isCapsule = !isCompactCard && !subMessage && !hasValidLink && normalizedActions.length <= 1;

    const iconEl = iconName
      ? createEl(
          'span',
          { className: 'gb-action-toast-icon', attrs: { 'aria-hidden': 'true' } },
          createSvgIcon(iconName, { width: '16', height: '16' })
        )
      : null;

    const closeBtn = createEl(
      'button',
      {
        className: 'gb-action-toast-close',
        attrs: {
          type: 'button',
          title: strings.closeTitle,
          'aria-label': strings.closeTitle
        }
      },
      createSvgIcon('close', { width: '13', height: '13' })
    );
    closeBtn.addEventListener('click', () => this.hideActionToast(id));

    const toastClasses = ['gb-action-toast', `is-tone-${tone}`];
    const rootChildren = [];

    if (isCompactCard) {
      toastClasses.push('is-compact-card');
      const bodyChildren = [
        createEl('div', { className: 'gb-action-toast-title', text: message })
      ];
      if (subMessage) {
        bodyChildren.push(
          createEl('div', {
            className: 'gb-action-toast-sub',
            text: subMessage,
            attrs: { title: subMessage }
          })
        );
      }
      const rightChildren = [];
      if (normalizedActions.length === 1) {
        const act = normalizedActions[0];
        const btnClass =
          act.variant === 'primary'
            ? 'gb-action-toast-btn is-primary'
            : 'gb-action-toast-btn is-secondary';
        const actBtn = createEl('button', {
          className: btnClass,
          text: act.label || '',
          attrs: { type: 'button' }
        });
        actBtn.addEventListener('click', () => {
          if (typeof act.onClick === 'function') {
            act.onClick(() => this.hideActionToast(id));
          } else {
            this.hideActionToast(id);
          }
        });
        rightChildren.push(actBtn);
      }
      rightChildren.push(closeBtn);

      if (iconEl) rootChildren.push(iconEl);
      rootChildren.push(createEl('div', { className: 'gb-action-toast-body' }, bodyChildren));
      rootChildren.push(createEl('div', { className: 'gb-action-toast-right' }, rightChildren));
    } else if (isCapsule) {
      toastClasses.push('is-capsule');
      if (normalizedActions.length === 1) {
        toastClasses.push('has-action');
      }
      if (iconEl) rootChildren.push(iconEl);
      rootChildren.push(
        createEl('span', {
          className: 'gb-action-toast-title',
          text: message,
          attrs: { title: message }
        })
      );
      if (normalizedActions.length === 1) {
        const act = normalizedActions[0];
        rootChildren.push(
          createEl('span', {
            className: 'gb-action-toast-sep',
            attrs: { 'aria-hidden': 'true' }
          })
        );
        const capsuleBtn = createEl('button', {
          className: 'gb-action-toast-capsule-btn',
          text: act.label || '',
          attrs: { type: 'button' }
        });
        capsuleBtn.addEventListener('click', () => {
          if (typeof act.onClick === 'function') {
            act.onClick(() => this.hideActionToast(id));
          } else {
            this.hideActionToast(id);
          }
        });
        rootChildren.push(capsuleBtn);
      }
      rootChildren.push(closeBtn);
    } else {
      const bodyChildren = [
        createEl('div', { className: 'gb-action-toast-title', text: message })
      ];
      if (subMessage) {
        bodyChildren.push(createEl('div', { className: 'gb-action-toast-sub', text: subMessage }));
      }
      rootChildren.push(
        createEl('div', { className: 'gb-action-toast-top' }, [
          iconEl,
          createEl('div', { className: 'gb-action-toast-body' }, bodyChildren),
          closeBtn
        ])
      );

      if (hasValidLink || normalizedActions.length > 0) {
        const footerChildren = [];
        if (hasValidLink) {
          if (hasLinkClick) {
            const linkBtn = createEl(
              'button',
              {
                className: 'gb-action-toast-link',
                attrs: { type: 'button' }
              },
              [
                createEl('span', { text: linkText }),
                createSvgIcon('externalLink', { width: '11', height: '11' })
              ]
            );
            linkBtn.addEventListener('click', () => onLinkClick());
            footerChildren.push(linkBtn);
          } else {
            footerChildren.push(
              createEl(
                'a',
                {
                  className: 'gb-action-toast-link',
                  attrs: {
                    href: linkHref,
                    target: '_blank',
                    rel: 'noopener noreferrer'
                  }
                },
                [
                  createEl('span', { text: linkText }),
                  createSvgIcon('externalLink', { width: '11', height: '11' })
                ]
              )
            );
          }
        } else {
          footerChildren.push(createEl('span'));
        }

        if (normalizedActions.length > 0) {
          const actionButtons = normalizedActions.map((act) => {
            const btnClass =
              act.variant === 'primary'
                ? 'gb-action-toast-btn is-primary'
                : 'gb-action-toast-btn is-secondary';
            const btn = createEl('button', {
              className: btnClass,
              text: act.label || '',
              attrs: { type: 'button' }
            });
            btn.addEventListener('click', () => {
              if (typeof act.onClick === 'function') {
                act.onClick(() => this.hideActionToast(id));
              } else {
                this.hideActionToast(id);
              }
            });
            return btn;
          });
          footerChildren.push(createEl('div', { className: 'gb-action-toast-actions' }, actionButtons));
        }

        rootChildren.push(createEl('div', { className: 'gb-action-toast-footer' }, footerChildren));
      }
    }

    const toastEl = createEl(
      'div',
      {
        id,
        className: toastClasses.join(' '),
        attrs: { role: 'status', 'aria-live': 'polite' }
      },
      rootChildren
    );

    const entry = { timer: null };
    const clearTimer = () => {
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
    };
    const startTimer = () => {
      clearTimer();
      if (durationMs > 0) {
        entry.timer = setTimeout(() => {
          this.hideActionToast(id);
        }, durationMs);
      }
    };

    if (durationMs > 0) {
      toastEl.addEventListener('mouseenter', clearTimer);
      toastEl.addEventListener('mouseleave', startTimer);
      toastEl.addEventListener('focusin', clearTimer);
      toastEl.addEventListener('focusout', (e) => {
        if (!toastEl.contains(e.relatedTarget)) {
          startTimer();
        }
      });
    }

    if (!this._actionToasts) {
      this._actionToasts = new Map();
    }
    this._actionToasts.set(id, entry);
    document.body.appendChild(toastEl);
    startTimer();
    return toastEl;
  },

  showObsidianSavedToast: function ({ pathLabel = '', isUpdate = false, onOpen } = {}) {
    this.hideActionToast('gemiboost-obsidian-fallback-toast', true);
    const strings = this.getStrings();
    return this.showActionToast({
      id: 'gemiboost-obsidian-saved-toast',
      tone: 'success',
      iconName: 'check',
      compactCard: true,
      message: isUpdate ? strings.obsidianUpdatedTitle : strings.obsidianSavedTitle,
      subMessage: pathLabel || '',
      durationMs: 6000,
      actions: typeof onOpen === 'function'
        ? [
            {
              label: strings.obsidianOpenInApp,
              variant: 'primary',
              onClick: (dismiss) => {
                dismiss();
                onOpen();
              }
            }
          ]
        : []
    });
  },

  showObsidianFallbackToast: function ({ reason = 'unknown', onZipOnce, onAlwaysZip } = {}) {
    this.hideActionToast('gemiboost-obsidian-saved-toast', true);
    const strings = this.getStrings();
    const reasonMap = {
      security: strings.obsidianFallbackReasonSecurity,
      not_found: strings.obsidianFallbackReasonNotFound,
      not_allowed: strings.obsidianFallbackReasonNotAllowed,
      abort: strings.obsidianFallbackReasonAbort,
      unsupported: strings.obsidianFallbackReasonUnsupported,
      unknown: strings.obsidianFallbackReasonUnknown
    };
    const titleMessage = reasonMap[reason] || strings.obsidianFallbackReasonUnknown;

    return this.showActionToast({
      id: 'gemiboost-obsidian-fallback-toast',
      iconName: 'warningTriangle',
      tone: 'warning',
      message: titleMessage,
      subMessage: strings.obsidianFallbackSubMessage,
      linkText: strings.obsidianFallbackLearnMore,
      onLinkClick: () => {
        try {
          if (typeof chrome !== 'undefined' && chrome.runtime?.id && typeof chrome.runtime.sendMessage === 'function') {
            chrome.runtime.sendMessage({ type: 'OPEN_OBSIDIAN_GUIDE', reason }, () => {
              void chrome.runtime?.lastError;
            });
          }
        } catch (e) {}
      },
      durationMs: 0,
      actions: [
        ...(typeof onAlwaysZip === 'function'
          ? [
              {
                label: strings.obsidianFallbackAlwaysZip,
                variant: 'secondary',
                onClick: (dismiss) => {
                  dismiss();
                  onAlwaysZip();
                }
              }
            ]
          : []),
        ...(typeof onZipOnce === 'function'
          ? [
              {
                label: strings.obsidianFallbackZipOnce,
                variant: 'primary',
                onClick: (dismiss) => {
                  dismiss();
                  onZipOnce();
                }
              }
            ]
          : [])
      ]
    });
  },

  // Show Material Design 3 interactive modal for Obsidian export (full or 3-layer forced fallback)
  showObsidianModal: function (options = {}) {
    const {
      mode = 'full',
      title = '',
      defaultFolder = 'Gemini',
      historyFolders = [],
      vaultName = '',
      bundleAssets = false,
      zipFallback = false,
      duplicatePolicy = 'overwrite',
      initialHandle = null,
      initialPermState = 'none',
      onProbeConflict,
      onPickVault,
      onRequestPermission,
      onRestoreDirect,
      onSwitchToZipOnce,
      onSwitchToAlwaysZip,
      onConfirm,
      onCancel
    } = options;
    const strings = this.getStrings();
    const isFallbackMode = mode === 'fallback';

    // Close any existing modal and fallback toast first
    const existing = document.getElementById('gemiboost-obsidian-modal');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    this.hideActionToast('gemiboost-obsidian-fallback-toast');

    let isBundle = isFallbackMode ? true : !!bundleAssets;
    let isZip = isFallbackMode ? false : !!zipFallback;
    let stagedHandle = initialHandle || null;
    let permState = initialPermState || (stagedHandle ? 'prompt' : 'none');
    let isBusy = false;

    const defaultPolicy = duplicatePolicy === 'copy' ? 'copy' : 'overwrite';
    let primaryPolicy = defaultPolicy;
    let altPolicy = defaultPolicy === 'copy' ? 'overwrite' : 'copy';
    let conflictState = { status: 'none' };
    let probeSeq = 0;
    let probeTimer = null;

    let titleInput = null;
    let folderInput = null;
    let vaultInput = null;
    let bundleCheckbox = null;
    let setDefaultCheckbox = null;

    if (!isFallbackMode) {
      titleInput = createEl('input', {
        id: 'gemiboost-input-title',
        className: 'gemiboost-modal-input',
        attrs: { type: 'text', spellcheck: 'false', autocomplete: 'off' }
      });
      titleInput.value = title || '';

      folderInput = createEl('input', {
        id: 'gemiboost-input-folder',
        className: 'gemiboost-modal-input',
        attrs: {
          type: 'text',
          placeholder: strings.obsidianModalFolderPlaceholder,
          spellcheck: 'false',
          autocomplete: 'off'
        }
      });
      folderInput.value = defaultFolder || 'Gemini';

      vaultInput = createEl('input', {
        id: 'gemiboost-input-vault',
        className: 'gemiboost-modal-input',
        attrs: {
          type: 'text',
          placeholder: strings.obsidianVaultDesc,
          spellcheck: 'false',
          autocomplete: 'off'
        }
      });
      vaultInput.value = vaultName || '';

      bundleCheckbox = createEl('input', {
        id: 'gemiboost-input-bundle',
        className: 'gemiboost-modal-checkbox',
        attrs: { type: 'checkbox' }
      });
      bundleCheckbox.checked = isBundle;

      setDefaultCheckbox = createEl('input', {
        id: 'gemiboost-input-setdefault',
        className: 'gemiboost-modal-checkbox',
        attrs: { type: 'checkbox' }
      });
    }

    const vaultBoxValue = createEl('span', { className: 'gemiboost-modal-vault-text' });
    const vaultActionBtn = createEl('button', {
      className: 'gemiboost-modal-vault-action-btn',
      attrs: { type: 'button' }
    });
    const vaultBox = createEl('div', { className: 'gemiboost-modal-input-box gemiboost-modal-vault-box' }, [
      createSvgIcon('vaultDoor', { width: '16', height: '16' }),
      vaultInput,
      vaultBoxValue,
      vaultActionBtn
    ]);

    const conflictHintText = createEl('span', { className: 'gemiboost-modal-conflict-text' });
    const conflictHint = createEl('div', { className: 'gemiboost-modal-conflict-hint is-hidden' }, [
      createSvgIcon('infoCircle', { width: '14', height: '14' }),
      conflictHintText
    ]);

    const closeBtn = createEl(
      'button',
      {
        className: 'gemiboost-modal-close',
        attrs: { type: 'button', 'aria-label': strings.closeTitle }
      },
      createSvgIcon('close')
    );

    const altActionBtn = createEl('button', {
      className: 'gemiboost-modal-btn gemiboost-modal-btn-secondary is-hidden',
      attrs: { type: 'button' }
    });

    const cancelBtn = createEl('button', {
      className: 'gemiboost-modal-btn gemiboost-modal-btn-secondary',
      text: strings.cancelBtn,
      attrs: { type: 'button' }
    });

    const confirmBtn = createEl('button', {
      className: 'gemiboost-modal-btn gemiboost-modal-btn-confirm',
      text: strings.confirmExportBtn,
      attrs: { type: 'button' }
    });

    const getLiveValues = () => {
      if (isFallbackMode) {
        return {
          title: title || '',
          folder: defaultFolder || 'Gemini',
          vaultName: vaultName || ''
        };
      }
      return {
        title: titleInput ? titleInput.value.trim() || title : title,
        folder: folderInput ? folderInput.value.trim() || 'Gemini' : 'Gemini',
        vaultName: vaultInput ? vaultInput.value.trim() : ''
      };
    };

    const updateConflictHintUI = () => {
      if (conflictState.status === 'same_chat') {
        conflictHintText.textContent = strings.obsidianConflictSameChatHint;
        conflictHint.title = conflictState.matchedFilename || '';
        conflictHint.classList.remove('is-hidden');
      } else if (conflictState.status === 'name_collision') {
        conflictHintText.textContent = strings.obsidianConflictNameCollisionHint;
        conflictHint.title = conflictState.copyFilename || '';
        conflictHint.classList.remove('is-hidden');
      } else {
        conflictHintText.textContent = '';
        conflictHint.title = '';
        conflictHint.classList.add('is-hidden');
      }
    };

    const updateFooterButtons = () => {
      if (isBundle && isZip) {
        altActionBtn.classList.add('is-hidden');
        modalFooter.classList.remove('has-alt-action');
        primaryPolicy = defaultPolicy;
        altPolicy = defaultPolicy === 'copy' ? 'overwrite' : 'copy';
        confirmBtn.textContent = strings.obsidianModalExportZip;
        return;
      }

      if (conflictState.status === 'same_chat') {
        if (defaultPolicy === 'copy') {
          primaryPolicy = 'copy';
          altPolicy = 'overwrite';
          confirmBtn.textContent = strings.obsidianModalBtnSaveCopy;
          altActionBtn.textContent = strings.obsidianModalBtnUpdateAlt;
        } else {
          primaryPolicy = 'overwrite';
          altPolicy = 'copy';
          confirmBtn.textContent = strings.obsidianModalBtnUpdate;
          altActionBtn.textContent = strings.obsidianModalBtnSaveCopy;
        }
        altActionBtn.classList.remove('is-hidden');
        modalFooter.classList.add('has-alt-action');
        return;
      }

      altActionBtn.classList.add('is-hidden');
      modalFooter.classList.remove('has-alt-action');
      primaryPolicy = defaultPolicy;
      altPolicy = defaultPolicy === 'copy' ? 'overwrite' : 'copy';
      confirmBtn.textContent = strings.confirmExportBtn;
    };

    let vaultLabelEl = null;

    const updateVaultFieldUI = () => {
      if (vaultInput) vaultInput.classList.add('is-hidden');
      vaultBoxValue.classList.add('is-hidden');
      vaultActionBtn.classList.add('is-hidden');

      if (!isBundle) {
        if (!isZip && stagedHandle && permState !== 'denied') {
          vaultBoxValue.textContent = stagedHandle.name;
          vaultBoxValue.title = stagedHandle.name;
          vaultBoxValue.classList.remove('is-hidden', 'is-placeholder');
          vaultActionBtn.textContent = strings.obsidianModalChangeFolder;
          vaultActionBtn.dataset.action = 'pick';
          vaultActionBtn.classList.remove('is-hidden');
        } else if (vaultInput) {
          vaultInput.classList.remove('is-hidden');
        }
      } else if (isZip) {
        vaultBoxValue.textContent = strings.obsidianModalZipStatus;
        vaultBoxValue.title = strings.obsidianModalZipStatus;
        vaultBoxValue.classList.remove('is-hidden', 'is-placeholder');
        vaultActionBtn.textContent = strings.obsidianVaultRestoreBtn;
        vaultActionBtn.dataset.action = 'restore';
        vaultActionBtn.classList.remove('is-hidden');
      } else if (stagedHandle && permState !== 'denied') {
        vaultBoxValue.textContent = stagedHandle.name;
        vaultBoxValue.title = stagedHandle.name;
        vaultBoxValue.classList.remove('is-hidden', 'is-placeholder');
        vaultActionBtn.textContent = strings.obsidianModalChangeFolder;
        vaultActionBtn.dataset.action = 'pick';
        vaultActionBtn.classList.remove('is-hidden');
      } else {
        vaultBoxValue.textContent = strings.obsidianModalSelectVaultPlaceholder;
        vaultBoxValue.title = '';
        vaultBoxValue.classList.remove('is-hidden');
        vaultBoxValue.classList.add('is-placeholder');
        vaultActionBtn.textContent = strings.obsidianVaultRestoreBtn;
        vaultActionBtn.dataset.action = 'pick';
        vaultActionBtn.classList.remove('is-hidden');
      }

      if (vaultLabelEl) {
        const showingVaultInput = !isBundle && !(!isZip && stagedHandle && permState !== 'denied');
        if (showingVaultInput) {
          vaultLabelEl.setAttribute('for', 'gemiboost-input-vault');
        } else {
          vaultLabelEl.removeAttribute('for');
        }
      }

      const missingDirectHandle = isBundle && !isZip && (!stagedHandle || permState === 'denied');
      vaultBox.classList.toggle('is-needs-vault', missingDirectHandle);
      confirmBtn.disabled = isBusy || missingDirectHandle;
      altActionBtn.disabled = isBusy || missingDirectHandle;
      updateFooterButtons();
    };

    const modalHeader = createEl('div', { className: 'gemiboost-modal-header' }, [
      createEl('div', { className: 'gemiboost-modal-brand' }, [
        createEl('span', { className: 'gemiboost-modal-icon' }, createSvgIcon('obsidian', { width: '18', height: '18' })),
        createEl('span', {
          id: 'gemiboost-modal-title',
          className: 'gemiboost-modal-title',
          text: isFallbackMode ? strings.obsidianModalTitleForced : strings.obsidianModalTitle
        })
      ]),
      closeBtn
    ]);

    let closed = false;
    let chipButtons = [];

    const syncActiveFolderChip = () => {
      if (!folderInput || chipButtons.length === 0) return;
      const current = folderInput.value.trim().toLowerCase();
      chipButtons.forEach((chip) => {
        const target = (chip.dataset.folder || '').trim().toLowerCase();
        chip.classList.toggle('is-active', Boolean(current && target === current));
      });
    };

    const runConflictProbeNow = async () => {
      if (closed) return;
      if (
        isFallbackMode ||
        isZip ||
        !stagedHandle ||
        permState !== 'granted' ||
        typeof onProbeConflict !== 'function'
      ) {
        ++probeSeq;
        conflictState = { status: 'none' };
        updateConflictHintUI();
        updateFooterButtons();
        return;
      }

      const seq = ++probeSeq;
      const live = getLiveValues();
      try {
        const res = await onProbeConflict({
          dirHandle: stagedHandle,
          folder: live.folder,
          title: live.title
        });
        if (closed || seq !== probeSeq) return;
        conflictState = res && res.status ? res : { status: 'none' };
      } catch (err) {
        if (closed || seq !== probeSeq) return;
        conflictState = { status: 'none' };
      }
      updateConflictHintUI();
      updateFooterButtons();
    };

    const scheduleConflictProbe = (immediate = false) => {
      if (probeTimer) {
        clearTimeout(probeTimer);
        probeTimer = null;
      }
      if (immediate) {
        runConflictProbeNow();
        return;
      }
      probeTimer = setTimeout(() => {
        probeTimer = null;
        runConflictProbeNow();
      }, 180);
    };

    const bodyChildren = [];
    if (!isFallbackMode) {
      const seenFolders = new Set();
      const foldersToDisplay = [defaultFolder, ...(Array.isArray(historyFolders) ? historyFolders : [])]
        .map((f) => (typeof f === 'string' ? f.trim() : ''))
        .filter((f) => {
          if (!f) return false;
          const key = f.toLowerCase();
          if (seenFolders.has(key)) return false;
          seenFolders.add(key);
          return true;
        })
        .slice(0, 5);

      let chipsRow = null;
      if (foldersToDisplay.length > 1) {
        chipButtons = foldersToDisplay.map((f) => {
          const chip = createEl('button', {
            className: 'gemiboost-modal-chip',
            text: f,
            attrs: { type: 'button', title: f },
            dataset: { folder: f }
          });
          chip.addEventListener('click', () => {
            const target = chip.dataset.folder;
            if (target && folderInput) {
              folderInput.value = target;
              syncActiveFolderChip();
              scheduleConflictProbe(true);
              folderInput.focus();
            }
          });
          return chip;
        });

        chipsRow = createEl('div', { className: 'gemiboost-modal-chips-row' }, [
          createEl('div', { className: 'gemiboost-modal-chips-list' }, chipButtons)
        ]);
      }

      bodyChildren.push(
        createEl('div', { className: 'gemiboost-modal-field' }, [
          createEl('label', {
            className: 'gemiboost-modal-label',
            text: strings.obsidianModalTitleLabel,
            attrs: { for: 'gemiboost-input-title' }
          }),
          createEl('div', { className: 'gemiboost-modal-input-box' }, [
            createSvgIcon('modalFile', { width: '16', height: '16' }),
            titleInput
          ])
        ]),
        createEl('div', { className: 'gemiboost-modal-field', style: { marginTop: '14px' } }, [
          createEl('label', {
            className: 'gemiboost-modal-label',
            text: strings.obsidianModalFolderLabel,
            attrs: { for: 'gemiboost-input-folder' }
          }),
          createEl('div', { className: 'gemiboost-modal-input-box' }, [
            createSvgIcon('modalFolder', { width: '16', height: '16' }),
            folderInput
          ])
        ]),
        chipsRow
      );
    }

    if (!isFallbackMode) {
      vaultLabelEl = createEl('label', {
        className: 'gemiboost-modal-label',
        text: strings.obsidianVaultTitle,
        attrs: { for: isBundle ? undefined : 'gemiboost-input-vault' }
      });
    }

    const vaultLabelRow = isFallbackMode
      ? createEl('div', { className: 'gemiboost-modal-label-row' }, [
          createEl('span', { className: 'gemiboost-modal-label', text: strings.obsidianVaultTitle })
        ])
      : createEl('div', { className: 'gemiboost-modal-label-row' }, [
          vaultLabelEl,
          createEl('label', { className: 'gemiboost-modal-inline-check' }, [
            bundleCheckbox,
            createEl('span', { text: strings.obsidianModalIncludeAtt })
          ])
        ]);

    bodyChildren.push(
      createEl('div', {
        className: 'gemiboost-modal-field',
        style: isFallbackMode ? undefined : { marginTop: '14px' }
      }, [
        vaultLabelRow,
        vaultBox
      ]),
      conflictHint
    );

    if (!isFallbackMode && setDefaultCheckbox) {
      bodyChildren.push(
        createEl('label', { className: 'gemiboost-modal-checkbox-row' }, [
          setDefaultCheckbox,
          createEl('span', { className: 'gemiboost-modal-checkbox-label', text: strings.obsidianModalSetDefault })
        ])
      );
    }

    const modalBody = createEl('div', { className: 'gemiboost-modal-body' }, bodyChildren);
    const footerRight = createEl('div', { className: 'gemiboost-modal-footer-right' }, [cancelBtn, confirmBtn]);
    const modalFooter = createEl('div', { className: 'gemiboost-modal-footer' }, [altActionBtn, footerRight]);

    const modalCard = createEl(
      'div',
      {
        className: 'gemiboost-modal-card',
        attrs: {
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'gemiboost-modal-title',
          tabindex: '-1'
        }
      },
      [modalHeader, modalBody, modalFooter]
    );

    const overlay = createEl('div', { id: 'gemiboost-obsidian-modal', className: 'gemiboost-modal-overlay' }, modalCard);
    document.body.appendChild(overlay);
    syncActiveFolderChip();
    updateVaultFieldUI();
    updateConflictHintUI();
    scheduleConflictProbe(true);

    const closeModal = () => {
      if (closed) return;
      closed = true;
      if (probeTimer) {
        clearTimeout(probeTimer);
        probeTimer = null;
      }
      probeSeq++;
      document.removeEventListener('keydown', handleKeyDown);
      overlay.classList.add('is-closing');
      setTimeout(() => {
        if (overlay.parentNode) {
          overlay.parentNode.removeChild(overlay);
        }
      }, 180);
    };

    const isMacPlatform = () => {
      if (typeof navigator === 'undefined') return false;
      const uaPlatform = navigator.userAgentData && navigator.userAgentData.platform;
      if (typeof uaPlatform === 'string' && uaPlatform) {
        return uaPlatform.toLowerCase().includes('mac');
      }
      return /mac/i.test(navigator.platform || navigator.userAgent || '');
    };

    const showFallbackToastFromModal = (reason = 'unknown') => {
      this.showObsidianFallbackToast({
        reason,
        onZipOnce: () => {
          const live = getLiveValues();
          closeModal();
          if (onSwitchToZipOnce) onSwitchToZipOnce(live);
        },
        onAlwaysZip: () => {
          const live = getLiveValues();
          closeModal();
          if (onSwitchToAlwaysZip) onSwitchToAlwaysZip(live);
        }
      });
    };

    if (titleInput) {
      titleInput.addEventListener('input', () => {
        scheduleConflictProbe(false);
      });
    }

    if (folderInput) {
      folderInput.addEventListener('input', () => {
        syncActiveFolderChip();
        scheduleConflictProbe(false);
      });
    }

    if (bundleCheckbox) {
      bundleCheckbox.addEventListener('change', () => {
        isBundle = bundleCheckbox.checked;
        if (!isBundle) {
          this.hideActionToast('gemiboost-obsidian-fallback-toast');
        }
        updateVaultFieldUI();
        scheduleConflictProbe(true);
      });
    }

    const runVaultPicker = async ({ exitZipOnPick = false } = {}) => {
      if (typeof onPickVault !== 'function') return;
      const hadValidBoundVault = Boolean(stagedHandle && permState !== 'denied');
      let pickedNewVault = false;
      isBusy = true;
      updateVaultFieldUI();
      try {
        const result = await onPickVault();
        if (closed) return;
        const pickedHandle = result && result.kind === 'directory' ? result : (result && result.handle) || null;
        if (pickedHandle) {
          stagedHandle = pickedHandle;
          permState = 'granted';
          pickedNewVault = true;
          conflictState = { status: 'none' };
          updateConflictHintUI();
          if (exitZipOnPick) {
            isZip = false;
            if (onRestoreDirect) onRestoreDirect();
          }
          this.hideActionToast('gemiboost-obsidian-fallback-toast', true);
        } else {
          const reason = (result && result.reason) || 'unknown';
          if (reason === 'abort') {
            // Silent across all OS when cancelling "Change" on an already bound vault; prompt only on macOS when unbound
            if (!hadValidBoundVault && isMacPlatform()) {
              showFallbackToastFromModal('abort');
            }
          } else {
            showFallbackToastFromModal(reason);
          }
        }
      } catch (err) {
        if (!closed) {
          const name = err && err.name;
          if (name === 'AbortError') {
            if (!hadValidBoundVault && isMacPlatform()) {
              showFallbackToastFromModal('abort');
            }
          } else {
            const reason =
              name === 'SecurityError' ? 'security' :
              name === 'NotAllowedError' ? 'not_allowed' :
              'unknown';
            showFallbackToastFromModal(reason);
          }
        }
      } finally {
        isBusy = false;
        if (!closed) {
          updateVaultFieldUI();
          if (pickedNewVault) {
            scheduleConflictProbe(true);
          }
        }
      }
    };

    vaultBox.addEventListener('click', (e) => {
      if (isBusy || !vaultBox.classList.contains('is-needs-vault')) return;
      if (e.target && e.target.closest && e.target.closest('.gemiboost-modal-vault-action-btn')) return;
      vaultActionBtn.click();
    });

    vaultActionBtn.addEventListener('click', async () => {
      if (isBusy) return;
      if (vaultActionBtn.dataset.action === 'restore') {
        if (stagedHandle && permState !== 'denied') {
          isZip = false;
          this.hideActionToast('gemiboost-obsidian-fallback-toast', true);
          if (onRestoreDirect) onRestoreDirect();
          updateVaultFieldUI();
          scheduleConflictProbe(true);
          return;
        }
        // Keep isZip = true while picking when no prior handle exists so cancelling does not lock the Export button
        await runVaultPicker({ exitZipOnPick: true });
        return;
      }
      await runVaultPicker();
    });

    const handleConfirm = async (chosenPolicy = primaryPolicy) => {
      if (confirmBtn.disabled || isBusy) return;
      const effectivePolicy = chosenPolicy === 'copy' ? 'copy' : 'overwrite';
      let effectiveHandle = !isZip ? stagedHandle : null;

      if (!isZip && stagedHandle && permState !== 'granted') {
        if (typeof onRequestPermission === 'function') {
          isBusy = true;
          updateVaultFieldUI();
          try {
            const granted = await onRequestPermission(stagedHandle);
            if (closed) return;
            if (!granted) {
              const nextState = GemiBoost.Storage?.ObsidianVault?.getPermissionState
                ? await GemiBoost.Storage.ObsidianVault.getPermissionState(stagedHandle)
                : 'denied';
              if (closed) return;
              permState = nextState === 'prompt' ? 'prompt' : 'denied';
              isBusy = false;
              if (isBundle) {
                updateVaultFieldUI();
                showFallbackToastFromModal('not_allowed');
                return;
              }
              effectiveHandle = null;
            } else {
              permState = 'granted';
              effectiveHandle = stagedHandle;
            }
          } catch (err) {
            isBusy = false;
            if (closed) return;
            if (isBundle) {
              updateVaultFieldUI();
              showFallbackToastFromModal('not_allowed');
              return;
            }
            effectiveHandle = null;
          }
          isBusy = false;
        } else if (!isBundle) {
          effectiveHandle = null;
        }
      }

      const live = getLiveValues();
      const dontAskAgain = setDefaultCheckbox ? setDefaultCheckbox.checked : false;
      this.hideActionToast('gemiboost-obsidian-fallback-toast');
      closeModal();
      if (onConfirm) {
        onConfirm({
          folder: live.folder,
          title: live.title,
          vaultName: live.vaultName,
          bundleAssets: isBundle,
          zipFallback: isZip,
          duplicatePolicy: effectivePolicy,
          dontAskAgain,
          setAsDefault: dontAskAgain,
          dirHandle: effectiveHandle
        });
      }
    };

    const handleCancel = () => {
      this.hideActionToast('gemiboost-obsidian-fallback-toast');
      closeModal();
      if (onCancel) onCancel();
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      } else if (e.key === 'Enter') {
        if (e.isComposing || e.keyCode === 229) return;
        const tag = e.target?.tagName?.toLowerCase();
        const inputType = e.target?.getAttribute?.('type')?.toLowerCase();
        if (tag === 'button' || tag === 'a' || (tag === 'input' && inputType === 'checkbox')) {
          return;
        }
        if (confirmBtn.disabled || isBusy) {
          return;
        }
        e.preventDefault();
        handleConfirm(primaryPolicy);
      }
    };

    // Close when clicking outside card (on overlay backdrop)
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        handleCancel();
      }
    });

    if (closeBtn) closeBtn.addEventListener('click', handleCancel);
    if (cancelBtn) cancelBtn.addEventListener('click', handleCancel);
    if (confirmBtn) confirmBtn.addEventListener('click', () => handleConfirm(primaryPolicy));
    if (altActionBtn) altActionBtn.addEventListener('click', () => handleConfirm(altPolicy));

    document.addEventListener('keydown', handleKeyDown);

    if (isFallbackMode && confirmBtn.disabled && vaultActionBtn) {
      vaultActionBtn.focus({ preventScroll: true });
    } else {
      modalCard.focus({ preventScroll: true });
    }
  },

  // Render list of items into TOC list container
  renderList: function (items, onItemClick) {
    this._items = items || [];
    const list = document.getElementById(GemiBoost.Config.DOM_IDS.LIST);
    if (!list) return;

    const strings = this.getStrings();
    const badge = document.getElementById('gemiboost-toc-badge');

    // Update header turn count badge
    if (badge) {
      if (items && items.length > 0) {
        const uniqueTurns = items.filter((it) => it.isTurnRoot !== false).length;
        badge.textContent = strings.badgeText(uniqueTurns);
        badge.classList.remove('is-hidden');
      } else {
        badge.textContent = '0';
        badge.classList.add('is-hidden');
      }
    }

    // Empty State
    if (!items || items.length === 0) {
      list.replaceChildren(
        createEl('li', { className: 'gemiboost-toc-empty' }, [
          createEl('div', { className: 'gemiboost-empty-icon' }, createSvgIcon('emptyList')),
          createEl('div', { className: 'gemiboost-empty-title', text: strings.emptyTitle }),
          createEl('div', { className: 'gemiboost-empty-desc', text: strings.emptyDesc })
        ])
      );
      return;
    }

    const currentScrollTop = list.scrollTop;
    const fragment = document.createDocumentFragment();

    let turnCounter = 0;

    items.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = item.className || 'gemiboost-toc-item';
      li.dataset.queryIndex = item.queryIndex !== undefined ? String(item.queryIndex) : '';
      li.dataset.itemType = item.type || '';
      if (item.subIndex !== undefined) {
        li.dataset.subIndex = String(item.subIndex);
      }
      if (item.title) li.title = item.title;

      // 1. Leading Slot: Turn Number Badge (for turn root) or blank indentation spacer (for attachments)
      const leading = document.createElement('div');
      leading.className = 'gemiboost-item-leading';

      const isTurnRoot = typeof item.isTurnRoot === 'boolean'
        ? item.isTurnRoot
        : (item.subIndex === undefined || item.subIndex === null);

      if (isTurnRoot) {
        turnCounter++;
        li.dataset.isTurnRoot = 'true';
        const badgeStr = turnCounter < 10 ? '0' + turnCounter : String(turnCounter);
        leading.appendChild(createEl('span', { className: 'gemiboost-turn-badge', text: badgeStr }));
      } else {
        li.dataset.isTurnRoot = 'false';
      }

      // 2. Text Content Area: Prompt text or attachment with icon aligned with prompt text
      const content = document.createElement('div');
      content.className = 'gemiboost-item-content';

      const textSpan = document.createElement('span');
      textSpan.className = 'gemiboost-item-text';

      const isAttachmentItem = item.type === 'image' || item.type === 'file';
      const category = isAttachmentItem
        ? (item.fileCategory || (GemiBoost.Extractor && GemiBoost.Extractor.detectFileCategory
          ? GemiBoost.Extractor.detectFileCategory(item.fileType, item.fileName)
          : (item.type === 'image' ? 'image' : 'file')))
        : '';

      if (isAttachmentItem && category !== 'quote') {
        textSpan.classList.add('gemiboost-item-single');
      }

      // Insert attachment icon for image or file items (aligned with prompt text)
      if (item.type === 'image') {
        const imgIcon = createEl(
          'span',
          {
            className: 'gemiboost-inline-icon gemiboost-icon-image',
            attrs: { title: strings.imageLabel }
          },
          this.createAttachmentIconSvg('image')
        );
        textSpan.appendChild(imgIcon);
      } else if (item.type === 'file') {
        const iconTitle = category === 'quote'
          ? strings.quoteLabel
          : (category === 'folder'
            ? strings.folderLabel
            : (category === 'github' ? strings.githubLabel : item.fileType));
        const fileIcon = createEl(
          'span',
          {
            className: `gemiboost-inline-icon gemiboost-icon-${category}`,
            attrs: { title: iconTitle || strings.fileLabel }
          },
          this.createAttachmentIconSvg(category)
        );
        textSpan.appendChild(fileIcon);
      }

      let displayContent = item.display || '';
      if (item.type === 'empty') {
        displayContent = strings.emptyItemLabel;
      } else if (item.type === 'file') {
        if (category === 'audio' && item.fileName === 'Audio File') {
          displayContent = `[${item.fileType || 'Audio'}] ${strings.audioFileLabel}`;
          li.title = strings.audioFileLabel;
        } else if (category === 'video' && item.fileName === 'Video File') {
          displayContent = `[${item.fileType || 'Video'}] ${strings.videoFileLabel}`;
          li.title = strings.videoFileLabel;
        }
      } else if (item.type === 'image') {
        const isPlaceholder = (val) => {
          if (GemiBoost.Utils && typeof GemiBoost.Utils.isPlaceholderImageLabel === 'function') {
            return GemiBoost.Utils.isPlaceholderImageLabel(val);
          }
          if (GemiBoost.Extractor && typeof GemiBoost.Extractor.isPlaceholderImageLabel === 'function') {
            return GemiBoost.Extractor.isPlaceholderImageLabel(val);
          }
          return !val || typeof val !== 'string' || !val.trim();
        };

        const rawImageLabel = (item.fileName || displayContent.replace(/^\[[^\]]+\]\s*/, '')).trim();
        if (item.isDefaultName || isPlaceholder(rawImageLabel) || !displayContent) {
          const total = item.totalImages || 1;
          const idx = item.imageIndex !== undefined ? item.imageIndex : (item.subIndex || 0);
          const base = total > 1 ? strings.imageLabelNumbered(idx + 1) : strings.imageLabel;
          displayContent = `[IMG] ${base}`;
          li.title = base;
        }
      }

      if (isAttachmentItem) {
        const tagMatch = displayContent.match(/^(\[[^\]]+\])\s*(.*)$/);
        if (tagMatch) {
          const tagSpan = document.createElement('span');
          tagSpan.className = `gemiboost-type-tag gemiboost-type-tag-${category}`;
          tagSpan.textContent = tagMatch[1];
          textSpan.appendChild(tagSpan);
          if (tagMatch[2]) {
            textSpan.appendChild(document.createTextNode(' ' + tagMatch[2]));
          }
        } else {
          textSpan.appendChild(document.createTextNode(displayContent));
        }
      } else {
        textSpan.appendChild(document.createTextNode(displayContent));
      }
      content.appendChild(textSpan);

      li.appendChild(leading);
      li.appendChild(content);

      li.addEventListener('click', () => {
        if (onItemClick) onItemClick(item);
      });

      fragment.appendChild(li);
    });

    list.replaceChildren(fragment);
    list.scrollTop = currentScrollTop;
    const drawerContainer = document.getElementById(GemiBoost.Config.DOM_IDS.CONTAINER);
    if ((drawerContainer && drawerContainer.classList.contains('panel-visible')) || this._scrollSpyBound) {
      this.setupScrollSpy();
    }
    this.updateActiveItem();
  },

  // Create SVG icon element for a given attachment category
  createAttachmentIconSvg: function (category) {
    const iconName = ATTACHMENT_ICON_CATEGORIES.has(category) ? category : 'file';
    return createSvgIcon(iconName);
  },

  // Extract and clean raw prompt text from a query DOM node, stripping hidden screen reader labels
  getCleanPromptText: function (queryEl) {
    return GemiBoost.Utils ? GemiBoost.Utils.getCleanPromptText(queryEl) : '';
  },

  // Strip leading slash command or skill identifier (e.g. "/multi-subagent-search ")
  stripSlashCommand: function (text) {
    return GemiBoost.Utils ? GemiBoost.Utils.stripSlashCommand(text) : (text || '');
  },

  // Infer the global queryIndex of a given DOM query element by matching with TOC list
  inferQueryIndex: function (queryEl) {
    if (!queryEl) return -1;

    // 0. Direct dataset attribute check (O(1))
    if (queryEl.dataset && queryEl.dataset.gbQueryIndex !== undefined) {
      const idx = parseInt(queryEl.dataset.gbQueryIndex, 10);
      if (!isNaN(idx)) return idx;
    }

    const qText = this.getCleanPromptText(queryEl);
    if (!qText) return -1;

    // 1. In-memory lookup via cached items
    if (this._items && this._items.length > 0) {
      // 1A. Exact full-text match
      for (const item of this._items) {
        if (item.rawText && item.rawText.trim() === qText.trim()) {
          if (typeof item.queryIndex === 'number') return item.queryIndex;
        }
      }

      // 1B. Payload match (stripping slash commands to prevent collision)
      const qPayload = this.stripSlashCommand(qText);
      if (qPayload && qPayload.length >= 3) {
        for (const item of this._items) {
          const itemPayload = this.stripSlashCommand(item.rawText || item.title || '');
          if (itemPayload && itemPayload === qPayload) {
            if (typeof item.queryIndex === 'number') return item.queryIndex;
          }
        }
      }

      // 1C. Best overlap match (scored, not short-circuited)
      let bestItem = null;
      let maxOverlap = 0;
      for (const item of this._items) {
        const itemPayload = this.stripSlashCommand(item.rawText || item.title || '');
        if (qPayload && itemPayload) {
          let overlap = 0;
          const minLen = Math.min(qPayload.length, itemPayload.length);
          while (overlap < minLen && qPayload[overlap] === itemPayload[overlap]) {
            overlap++;
          }
          if (overlap > 15 && overlap > maxOverlap) {
            maxOverlap = overlap;
            bestItem = item;
          }
        }
      }
      if (bestItem && typeof bestItem.queryIndex === 'number') {
        return bestItem.queryIndex;
      }
    }

    // 2. Fallback to DOM if in-memory cache misses
    const list = document.getElementById(GemiBoost.Config.DOM_IDS.LIST);
    if (!list) return -1;

    const items = list.querySelectorAll('.gemiboost-toc-item');
    for (const li of items) {
      const title = li.title || '';
      if (title && (title.trim() === qText.trim())) {
        const idx = parseInt(li.dataset.queryIndex, 10);
        if (!isNaN(idx)) return idx;
      }
    }
    return -1;
  },

  // Locate the target DOM element for a given TOC item (prompt container or specific attachment)
  findTargetElement: function (item) {
    if (!item) return null;
    const queries = GemiBoost.Utils.getUserQueryElements();
    if (queries.length === 0) return null;

    let targetQuery = null;

    // Tier 1: Direct DOM dataset attribute match (O(1) exact query index match)
    if (typeof item.queryIndex === 'number') {
      const directEl = document.querySelector(`${GemiBoost.Config.SELECTORS.USER_QUERY}[data-gb-query-index="${item.queryIndex}"]`);
      if (directEl) {
        if (!item.rawText) {
          targetQuery = directEl;
        } else {
          const directText = this.getCleanPromptText(directEl);
          if (directText === item.rawText) {
            targetQuery = directEl;
          } else {
            const directPayload = this.stripSlashCommand(directText);
            const itemPayload = this.stripSlashCommand(item.rawText);
            if (directPayload && itemPayload && directPayload === itemPayload) {
              targetQuery = directEl;
            }
          }
        }
      }
    }

    // Tier 2: Exact Full-Text Match (Cleaned)
    if (!targetQuery && item.rawText) {
      const targetText = item.rawText.trim();
      const exactMatches = queries.filter((q) => {
        const qText = this.getCleanPromptText(q);
        return qText === targetText;
      });

      if (exactMatches.length === 1) {
        targetQuery = exactMatches[0];
      } else if (exactMatches.length > 1) {
        // Multiple identical queries (e.g. repeated "继续"): pick closest to item.queryIndex
        let bestCandidate = exactMatches[0];
        let minDiff = Infinity;
        for (const candidate of exactMatches) {
          const candidateIdx = queries.indexOf(candidate);
          const diff = Math.abs(candidateIdx - (item.queryIndex || 0));
          if (diff < minDiff) {
            minDiff = diff;
            bestCandidate = candidate;
          }
        }
        targetQuery = bestCandidate;
      }
    }

    // Tier 3: Payload Text Match (Stripping Slash Command / Skill prefix)
    if (!targetQuery && item.rawText) {
      const itemPayload = this.stripSlashCommand(item.rawText);
      if (itemPayload && itemPayload.length >= 3) {
        const payloadMatches = queries.filter((q) => {
          const qText = this.getCleanPromptText(q);
          const qPayload = this.stripSlashCommand(qText);
          return qPayload === itemPayload || (qPayload && qPayload.startsWith(itemPayload)) || (itemPayload.startsWith(qPayload));
        });

        if (payloadMatches.length === 1) {
          targetQuery = payloadMatches[0];
        } else if (payloadMatches.length > 1) {
          let bestCandidate = payloadMatches[0];
          let minDiff = Infinity;
          for (const candidate of payloadMatches) {
            const candidateIdx = queries.indexOf(candidate);
            const diff = Math.abs(candidateIdx - (item.queryIndex || 0));
            if (diff < minDiff) {
              minDiff = diff;
              bestCandidate = candidate;
            }
          }
          targetQuery = bestCandidate;
        }
      }
    }

    // Tier 4: Long Prefix / Substring Match (Score-based, best match wins, NOT first match)
    if (!targetQuery && item.rawText) {
      const targetText = item.rawText.trim();
      let bestCandidate = null;
      let maxOverlap = 0;

      for (const q of queries) {
        const qText = this.getCleanPromptText(q);
        if (!qText) continue;

        const qPayload = this.stripSlashCommand(qText);
        const itemPayload = this.stripSlashCommand(targetText);

        if (qPayload && itemPayload) {
          let overlap = 0;
          const minLen = Math.min(qPayload.length, itemPayload.length);
          while (overlap < minLen && qPayload[overlap] === itemPayload[overlap]) {
            overlap++;
          }
          if (overlap > 10 && overlap > maxOverlap) {
            maxOverlap = overlap;
            bestCandidate = q;
          }
        }
      }

      if (bestCandidate) {
        targetQuery = bestCandidate;
      }
    }

    // Tier 5: Direct queryIndex fallback
    if (!targetQuery && typeof item.queryIndex === 'number') {
      if (item.queryIndex < queries.length) {
        targetQuery = queries[item.queryIndex];
      }
    }

    if (!targetQuery) return null;

    // Resolve sub-element for image or file attachments using shared Extractor helpers when available
    if (item.type === 'image') {
      const validImgs = GemiBoost.Extractor && typeof GemiBoost.Extractor.getValidImages === 'function'
        ? GemiBoost.Extractor.getValidImages(targetQuery)
        : Array.from(targetQuery.querySelectorAll('img')).filter((img) => {
            if (
              img.classList.contains('user-icon') ||
              img.classList.contains('avatar') ||
              img.classList.contains('luminous-file-icon') ||
              img.getAttribute('data-test-id') === 'luminous-file-icon' ||
              img.getAttribute('aria-hidden') === 'true' ||
              (img.src && (img.src.includes('googleusercontent.com/a/') || img.src.includes('gstatic.com')))
            ) {
              return false;
            }
            const hiddenSel = GemiBoost.Config?.SELECTORS?.HIDDEN_LABEL;
            if (hiddenSel && img.closest(hiddenSel)) {
              return false;
            }
            const fileCardSel = GemiBoost.Config?.SELECTORS?.FILE_CARD || '[data-test-id="uploaded-file"], .new-file-preview-container';
            if (img.closest(fileCardSel) || img.closest('.new-file-preview-file')) {
              return false;
            }
            return true;
          });
      return validImgs[item.subIndex || 0] || targetQuery;
    }

    if (item.type === 'file') {
      let files;
      if (GemiBoost.Extractor && typeof GemiBoost.Extractor.getFileAndQuoteElements === 'function') {
        files = GemiBoost.Extractor.getFileAndQuoteElements(targetQuery);
      } else {
        const selectors = [
          GemiBoost.Config?.SELECTORS?.FILE_CARD,
          GemiBoost.Config?.SELECTORS?.FILE_CONTAINER,
          GemiBoost.Config?.SELECTORS?.QUOTE_CONTAINER
        ].filter(Boolean);
        const rawFiles = selectors.length > 0 ? Array.from(targetQuery.querySelectorAll(selectors.join(', '))) : [];
        files = rawFiles.filter((el) => !rawFiles.some((other) => other !== el && other.contains(el)));
      }
      return files[item.subIndex || 0] || targetQuery;
    }

    return targetQuery;
  },

  // Hardware-synchronized 60fps/120fps ease-out cubic scroll animation
  animateScrollTo: function (scroller, targetTop, duration, onComplete) {
    if (!scroller) return () => {};

    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const boundedTarget = Math.max(0, Math.min(maxScroll, Math.round(targetTop)));
    const startTop = scroller.scrollTop;
    const distance = boundedTarget - startTop;

    if (Math.abs(distance) < 2) {
      scroller.scrollTop = boundedTarget;
      if (onComplete) onComplete();
      return () => {};
    }

    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const startTime = performance.now();
    let rafId = null;
    let isCanceled = false;

    const tick = (currentTime) => {
      if (isCanceled) return;

      const elapsed = currentTime - startTime;
      const progress = Math.min(1, elapsed / duration);
      const easedProgress = easeOutCubic(progress);

      scroller.scrollTop = Math.round(startTop + distance * easedProgress);

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        scroller.scrollTop = boundedTarget;
        if (onComplete) onComplete();
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      isCanceled = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
  },

  // Silky 60fps/120fps progressive auto-navigation controller: cruises to any distance in a single click
  navigateToItem: function (item, onUpdateCatalog) {
    if (GemiBoost.Sync && GemiBoost.Sync.isCurrentlySyncing()) {
      return;
    }

    const scroller = GemiBoost.Utils && GemiBoost.Utils.getChatScrollContainer ? GemiBoost.Utils.getChatScrollContainer() : null;
    if (!scroller) return;

    // 1. Cancel any active animation and reset previous navigation state
    if (this._cancelAnimation) {
      this._cancelAnimation();
      this._cancelAnimation = null;
    }

    this._isNavigating = true;
    const clickTime = performance.now();
    const minFeedbackDurationMs = 380; // Ensure visible feedback even for 0px distance

    // 2. Update active highlight in the sidebar list immediately
    const list = document.getElementById(GemiBoost.Config.DOM_IDS.LIST);
    if (list) {
      const allItems = list.querySelectorAll('.gemiboost-toc-item');
      allItems.forEach((el) => {
        const matchesQuery = String(item.queryIndex) === el.dataset.queryIndex;
        const elSub = el.dataset.subIndex || '';
        const itemSub = item.subIndex !== undefined ? String(item.subIndex) : '';
        const typeMatches = !item.type || !el.dataset.itemType || el.dataset.itemType === item.type;
        const isExactTarget = matchesQuery && elSub === itemSub && typeMatches;
        const isTurnRoot = matchesQuery && (el.dataset.isTurnRoot === 'true' || elSub === '');

        // Active state: target item and its turn root badge are active
        if (isExactTarget || isTurnRoot) {
          el.classList.add('is-active');
        } else {
          el.classList.remove('is-active');
        }

        // Navigating flight background: ONLY the exact clicked row
        if (isExactTarget) {
          el.classList.add('is-navigating');
        } else {
          el.classList.remove('is-navigating');
        }
      });
    }

    // Helper to fade away temporary navigation row background after minimum feedback time
    const clearNavigatingState = (immediate = false) => {
      const doClear = () => {
        if (list) {
          const navItems = list.querySelectorAll('.gemiboost-toc-item.is-navigating');
          navItems.forEach((el) => el.classList.remove('is-navigating'));
        }
      };

      if (immediate) {
        doClear();
      } else {
        const elapsed = performance.now() - clickTime;
        const remaining = Math.max(0, minFeedbackDurationMs - elapsed);
        if (remaining > 0) {
          setTimeout(doClear, remaining);
        } else {
          doClear();
        }
      }
    };

    // 3. User manual interrupt handler (mouse wheel, touch or keydown gracefully abort auto-navigation)
    const onUserInterrupt = (e) => {
      if (e.target && e.target.closest && e.target.closest('#gemiboost-toc-container')) {
        return; // Allow scrolling inside the sidebar itself
      }
      cleanup(true);
    };

    const cleanup = (immediate = false) => {
      clearNavigatingState(immediate);
      if (this._cancelAnimation) {
        this._cancelAnimation();
        this._cancelAnimation = null;
      }
      this._isNavigating = false;
      window.removeEventListener('wheel', onUserInterrupt, { capture: true });
      window.removeEventListener('touchstart', onUserInterrupt, { capture: true });
      window.removeEventListener('keydown', onUserInterrupt, { capture: true });
    };

    window.addEventListener('wheel', onUserInterrupt, { capture: true, passive: true });
    window.addEventListener('touchstart', onUserInterrupt, { capture: true, passive: true });
    window.addEventListener('keydown', onUserInterrupt, { capture: true, passive: true });

    // Precision landing helper when target DOM element is available
    const landOnTarget = (targetEl) => {
      if (!targetEl) {
        cleanup();
        return;
      }

      const getScrollerViewport = () => {
        if (GemiBoost.Utils && typeof GemiBoost.Utils.getScrollerViewportRect === 'function') {
          return GemiBoost.Utils.getScrollerViewportRect(scroller);
        }
        const isRoot =
          typeof document !== 'undefined' &&
          (scroller === document.documentElement || scroller === document.body);
        const rawRect = typeof scroller.getBoundingClientRect === 'function'
          ? scroller.getBoundingClientRect()
          : { top: 0, height: 0 };
        return isRoot
          ? { top: 0, height: scroller.clientHeight || rawRect.height || 0 }
          : { top: rawRect.top, height: rawRect.height || scroller.clientHeight || 0 };
      };

      const targetRect = targetEl.getBoundingClientRect();
      const scrollerRect = getScrollerViewport();
      const isAttachment = item.type === 'image' || item.type === 'file';
      const desiredTop = isAttachment
        ? Math.max(80, (scrollerRect.height - targetRect.height) / 2)
        : 80;

      const delta = (targetRect.top - scrollerRect.top) - desiredTop;
      const targetScrollTop = scroller.scrollTop + delta;
      const distance = Math.abs(delta);

      // Dynamic duration based on square root of distance (260ms - 520ms)
      const duration = Math.min(520, Math.max(260, Math.round(200 + Math.sqrt(distance) * 4.2)));

      this._cancelAnimation = this.animateScrollTo(scroller, targetScrollTop, duration, () => {
        // Arrival check: micro-settle if layout shifted during flight
        const freshTarget = this.findTargetElement(item) || targetEl;
        const freshTargetRect = freshTarget.getBoundingClientRect();
        const freshScrollerRect = getScrollerViewport();
        const freshDelta = (freshTargetRect.top - freshScrollerRect.top) - desiredTop;

        if (Math.abs(freshDelta) > 15) {
          this._cancelAnimation = this.animateScrollTo(scroller, scroller.scrollTop + freshDelta, 140, () => {
            if (onUpdateCatalog) onUpdateCatalog();
            cleanup(false);
          });
        } else {
          if (onUpdateCatalog) onUpdateCatalog();
          cleanup(false);
        }
      });
    };

    // Check if target is already in DOM
    const initialTargetEl = this.findTargetElement(item);
    if (initialTargetEl) {
      landOnTarget(initialTargetEl);
      return;
    }

    // Target not in DOM yet (virtualized): smooth hydration glide towards target's estimated location
    const queries = GemiBoost.Utils.getUserQueryElements();
    let scrollUp = true;
    if (queries.length > 0 && typeof item.queryIndex === 'number') {
      const firstIdx = this.inferQueryIndex(queries[0]);
      if (firstIdx !== -1) {
        scrollUp = item.queryIndex < firstIdx;
      } else {
        scrollUp = scroller.scrollTop > 300;
      }
    } else {
      scrollUp = scroller.scrollTop > 300;
    }

    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const searchTarget = scrollUp ? 0 : maxScroll;
    const searchDistance = Math.abs(searchTarget - scroller.scrollTop);
    const searchDuration = Math.min(650, Math.max(320, Math.round(240 + Math.sqrt(searchDistance) * 4.5)));

    // Continuous RAF hydration loop: glides toward boundary and checks for element appearance
    let frameCount = 0;
    const startTop = scroller.scrollTop;
    const searchDelta = searchTarget - startTop;
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const searchStartTime = performance.now();
    let searchRafId = null;

    const searchStep = (currentTime) => {
      frameCount++;
      const elapsed = currentTime - searchStartTime;
      const progress = Math.min(1, elapsed / searchDuration);
      const easedProgress = easeOutCubic(progress);

      scroller.scrollTop = Math.round(startTop + searchDelta * easedProgress);

      // Check every 4 frames (~60ms) if target element has been hydrated into DOM
      if (frameCount % 4 === 0) {
        const foundEl = this.findTargetElement(item);
        if (foundEl) {
          cancelAnimationFrame(searchRafId);
          searchRafId = null;
          landOnTarget(foundEl);
          return;
        }
      }

      if (progress < 1) {
        searchRafId = requestAnimationFrame(searchStep);
      } else {
        // Search finished reaching boundary; final check after slight pause for DOM render
        setTimeout(() => {
          const finalFound = this.findTargetElement(item);
          if (finalFound) {
            landOnTarget(finalFound);
          } else {
            if (onUpdateCatalog) onUpdateCatalog();
            cleanup(false);
          }
        }, 80);
      }
    };

    searchRafId = requestAnimationFrame(searchStep);
    this._cancelAnimation = () => {
      if (searchRafId !== null) {
        cancelAnimationFrame(searchRafId);
        searchRafId = null;
      }
    };
  },

  isImagePermissionGuideWaiting: function () {
    return Boolean(this._activePermGuide && this._activePermGuide.isWaiting());
  },

  cancelImagePermissionGuide: function (reason = 'cancelled') {
    if (this._activePermGuide) {
      this._activePermGuide.cancel(reason);
    }
  },

  // Show in-page MD3 guide modal with 1:1 mini-popup animation and await user decision or permission grant
  showImagePermissionGuide: function ({ onMinimizeToToast } = {}) {
    if (this._activePermGuide) {
      this._activePermGuide.cancel('cancelled');
    }

    if (
      typeof chrome === 'undefined' ||
      !chrome.runtime?.id ||
      typeof chrome.runtime.sendMessage !== 'function' ||
      typeof chrome.runtime.onMessage?.addListener !== 'function'
    ) {
      return Promise.resolve('denied');
    }

    const strings = this.getStrings();
    const uiSelf = this;

    return new Promise((resolve) => {
      let settled = false;
      let isWaitingMode = false;
      let autoCancelTimer = null;
      let backdrop = null;
      let waitingToast = null;

      const sendUnregister = () => {
        try {
          chrome.runtime.sendMessage({ type: 'GEMIBOOST_UNREGISTER_IMAGE_PERM_WAITER' }, () => {
            void chrome.runtime?.lastError;
          });
        } catch (e) {}
      };

      const removeBackdrop = () => {
        try {
          document.removeEventListener?.('keydown', onKeyDown, true);
        } catch (e) {}
        if (backdrop) {
          backdrop.remove();
          backdrop = null;
        }
      };

      const removeWaitingToast = () => {
        if (waitingToast) {
          waitingToast.remove();
          waitingToast = null;
        }
      };

      const cleanup = () => {
        removeBackdrop();
        removeWaitingToast();
        try {
          chrome.runtime.onMessage.removeListener(onRuntimeMessage);
        } catch (e) {}
        try {
          window.removeEventListener?.('beforeunload', onPageUnload);
          window.removeEventListener?.('pagehide', onPageUnload);
        } catch (e) {}
        if (autoCancelTimer) {
          clearTimeout(autoCancelTimer);
          autoCancelTimer = null;
        }
      };

      const finish = (outcome, { unregister = false } = {}) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (uiSelf._activePermGuide === controller) {
          uiSelf._activePermGuide = null;
        }
        if (unregister) {
          sendUnregister();
        }
        resolve(outcome);
      };

      const onRuntimeMessage = (msg) => {
        if (msg && msg.type === 'GEMIBOOST_IMAGE_PERMISSION_GRANTED') {
          finish('granted', { unregister: false });
        }
      };

      const onKeyDown = (e) => {
        if (e.key === 'Escape' && !isWaitingMode && !settled) {
          e.preventDefault?.();
          e.stopPropagation?.();
          finish('cancelled', { unregister: true });
        }
      };

      const onPageUnload = () => {
        if (!settled) {
          finish('cancelled', { unregister: true });
        }
      };

      const controller = {
        cancel: (reason = 'cancelled') => finish(reason, { unregister: true }),
        isWaiting: () => !settled && isWaitingMode
      };
      uiSelf._activePermGuide = controller;

      try {
        chrome.runtime.onMessage.addListener(onRuntimeMessage);
        document.addEventListener?.('keydown', onKeyDown, true);
        window.addEventListener?.('beforeunload', onPageUnload);
        window.addEventListener?.('pagehide', onPageUnload);
      } catch (e) {
        finish('denied', { unregister: false });
        return;
      }

      autoCancelTimer = setTimeout(() => {
        finish('cancelled', { unregister: true });
      }, 300000);

      const getExtIconNode = (className, size = 16) => {
        try {
          if (typeof chrome.runtime.getURL === 'function') {
            return createEl('img', {
              className,
              attrs: {
                src: chrome.runtime.getURL('icons/icon48.png'),
                alt: '',
                width: String(size),
                height: String(size),
                'aria-hidden': 'true'
              }
            });
          }
        } catch (e) {}
        return createSvgIcon('image', {
          class: className,
          width: String(size),
          height: String(size)
        });
      };

      const buildBlurredRow = (iconName, titleText, descText, isSwitchOn) =>
        createEl('div', { className: 'gb-anim-pop-row is-blurred' }, [
          createEl('div', { className: 'gb-anim-pop-icon' }, createSvgIcon(iconName, { width: '16', height: '16' })),
          createEl('div', { className: 'gb-anim-pop-info' }, [
            createEl('span', { className: 'gb-anim-pop-title', text: titleText }),
            createEl('span', { className: 'gb-anim-pop-desc', text: descText })
          ]),
          createEl('div', { className: isSwitchOn ? 'gb-anim-switch is-on' : 'gb-anim-switch' }, [
            createEl('div', { className: 'gb-anim-switch-thumb' })
          ])
        ]);

      const enterWaitingMode = () => {
        if (settled || isWaitingMode) return;
        isWaitingMode = true;
        removeBackdrop();

        const toastCancelBtn = createEl('button', {
          className: 'gb-perm-waiting-cancel-btn',
          text: strings.permGuideWaitingCancelBtn,
          attrs: {
            type: 'button',
            title: strings.permGuideWaitingCancelTitle,
            'aria-label': strings.permGuideWaitingCancelTitle
          }
        });
        toastCancelBtn.addEventListener('click', () => finish('cancelled', { unregister: true }));

        waitingToast = createEl(
          'div',
          {
            id: 'gemiboost-img-perm-waiting-toast',
            className: 'gb-perm-waiting-toast',
            attrs: { role: 'status', 'aria-live': 'polite' }
          },
          [
            getExtIconNode('gb-perm-waiting-icon', 17),
            createEl('span', { className: 'gb-perm-waiting-text', text: strings.permGuideWaitingTitle }),
            createEl('span', { className: 'gb-perm-waiting-sep', attrs: { 'aria-hidden': 'true' } }),
            toastCancelBtn
          ]
        );
        document.body.appendChild(waitingToast);

        if (typeof onMinimizeToToast === 'function') {
          onMinimizeToToast();
        }
      };

      const closeBtn = createEl(
        'button',
        {
          id: 'gb-perm-close-btn',
          className: 'gb-perm-close',
          attrs: { type: 'button', title: strings.closeTitle, 'aria-label': strings.closeTitle }
        },
        createSvgIcon('close', { width: '16', height: '16' })
      );
      closeBtn.addEventListener('click', () => finish('cancelled', { unregister: true }));

      const denyBtn = createEl('button', {
        id: 'gb-perm-deny-btn',
        className: 'gb-perm-btn gb-perm-btn-deny',
        text: strings.permPromptDenyBtn,
        attrs: { type: 'button' }
      });
      denyBtn.addEventListener('click', () => finish('denied', { unregister: true }));

      const okBtn = createEl('button', {
        id: 'gb-perm-ok-btn',
        className: 'gb-perm-btn gb-perm-btn-ok',
        text: strings.permGuideOkBtn,
        attrs: { type: 'button' }
      });
      okBtn.addEventListener('click', enterWaitingMode);

      const extIconTarget = createEl('div', { className: 'gb-anim-ext-btn' }, [
        getExtIconNode('gb-anim-ext-img'),
        createEl('span', { className: 'gb-anim-badge', text: '!' })
      ]);

      const animAllowBtn = createEl('span', {
        className: 'gb-anim-allow-btn',
        text: strings.imagePermAllowBtn
      });

      const miniPopCard = createEl('div', { className: 'gb-anim-pop-card' }, [
        buildBlurredRow('link', 'Prompt numbers', 'Add sequence numbers (e.g., ## 1.) to prompt headings', false),
        createEl('div', { className: 'gb-anim-pop-divider' }),
        createEl('div', { className: 'gb-anim-pop-row has-sub' }, [
          createEl('div', { className: 'gb-anim-pop-icon' }, createSvgIcon('bundle', { width: '16', height: '16' })),
          createEl('div', { className: 'gb-anim-pop-info' }, [
            createEl('span', { className: 'gb-anim-pop-title', text: strings.settingBundleAssetsTitle }),
            createEl('span', { className: 'gb-anim-pop-desc', text: strings.settingBundleAssetsDescOn })
          ]),
          createEl('div', { className: 'gb-anim-switch is-on' }, [
            createEl('div', { className: 'gb-anim-switch-thumb' })
          ])
        ]),
        createEl('div', { className: 'gb-anim-perm-wrap' }, [
          createEl('div', { className: 'gb-anim-perm-sub' }, [
            createEl('div', { className: 'gb-anim-perm-text-wrap' }, [
              createEl('span', { className: 'gb-anim-perm-dot' }),
              createEl('span', { className: 'gb-anim-perm-text', text: strings.imagePermInlineNotice })
            ]),
            animAllowBtn
          ])
        ]),
        createEl('div', { className: 'gb-anim-pop-divider' }),
        buildBlurredRow('account', 'Desktop notifications', 'Notify when generation is complete (background only)', true)
      ]);

      const miniPopup = createEl('div', { className: 'gb-anim-pop' }, [
        createEl('div', { className: 'gb-anim-pop-header' }, [
          getExtIconNode('gb-anim-pop-brand-img'),
          createEl('span', { className: 'gb-anim-pop-brand-name', text: 'GemiBoost' })
        ]),
        createEl('div', { className: 'gb-anim-pop-section', text: strings.exportSectionTitle }),
        miniPopCard
      ]);

      const cleanDoneText = (strings.permGuideAnimDone || '').replace(/^✓\s*/, '');
      const animBox = createEl(
        'div',
        { className: 'gb-perm-anim-box', attrs: { 'aria-hidden': 'true' } },
        [
          createEl('div', { className: 'gb-anim-chrome-bar' }, [
            createEl('div', { className: 'gb-anim-url-pill', text: 'gemini.google.com' }),
            createEl('div', { className: 'gb-anim-bar-sep' }),
            extIconTarget,
            createEl('div', { className: 'gb-anim-chrome-icon' }, createSvgIcon('puzzle')),
            createEl('div', { className: 'gb-anim-chrome-icon' }, createSvgIcon('moreVert'))
          ]),
          createEl('div', { className: 'gb-anim-popup-anchor' }, miniPopup),
          createEl('div', { className: 'gb-anim-click-ring' }),
          createEl('div', { className: 'gb-anim-cursor' }, createSvgIcon('cursor')),
          createEl('div', { className: 'gb-anim-success-toast' }, [
            createSvgIcon('check', { width: '14', height: '14' }),
            createEl('span', { text: cleanDoneText })
          ])
        ]
      );

      const dialog = createEl(
        'div',
        {
          className: 'gb-perm-dialog',
          attrs: {
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'gb-perm-dialog-title'
          }
        },
        [
          createEl('div', { className: 'gb-perm-head' }, [
            createEl('div', { className: 'gb-perm-icon-circle', attrs: { 'aria-hidden': 'true' } },
              createSvgIcon('image', { width: '20', height: '20' })
            ),
            createEl('h2', {
              id: 'gb-perm-dialog-title',
              className: 'gb-perm-title',
              text: strings.permPromptTitle
            }),
            closeBtn
          ]),
          createEl('p', { className: 'gb-perm-desc', text: strings.permGuideBody }),
          animBox,
          createEl('div', { className: 'gb-perm-actions' }, [
            createEl('span', { className: 'gb-perm-actions-steps', text: strings.permGuideAnimSteps }),
            createEl('div', { className: 'gb-perm-actions-btns' }, [denyBtn, okBtn])
          ])
        ]
      );

      backdrop = createEl(
        'div',
        { id: 'gemiboost-img-perm-backdrop', className: 'gb-perm-backdrop' },
        dialog
      );
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          finish('cancelled', { unregister: true });
        }
      });

      document.body.appendChild(backdrop);

      // Measure resting un-animated target rects (immune to entrance scale transforms) and size container compactly
      if (typeof animBox.getBoundingClientRect === 'function' && animBox.style) {
        const boxRect = animBox.getBoundingClientRect();
        const iconRect = extIconTarget.getBoundingClientRect();
        const btnRect = animAllowBtn.getBoundingClientRect();
        const popRect = typeof miniPopup.getBoundingClientRect === 'function'
          ? miniPopup.getBoundingClientRect()
          : null;
        const scaleX = animBox.offsetWidth && boxRect.width ? boxRect.width / animBox.offsetWidth : 1;
        const scaleY = animBox.offsetHeight && boxRect.height ? boxRect.height / animBox.offsetHeight : scaleX;
        if (popRect && popRect.height > 0) {
          const scaledPopupHeight = popRect.height / (scaleY || 1);
          animBox.style.minHeight = `${Math.ceil(30 + scaledPopupHeight + 8)}px`;
        }
        if (boxRect.width > 0 && boxRect.height > 0 && btnRect.width > 0 && iconRect.width > 0 && animBox.style.setProperty) {
          const iconX = (iconRect.left - boxRect.left + iconRect.width / 2) / scaleX;
          const iconY = (iconRect.top - boxRect.top + iconRect.height / 2) / scaleY;
          const btnX = (btnRect.left - boxRect.left + btnRect.width / 2) / scaleX;
          const btnY = (btnRect.top - boxRect.top + btnRect.height / 2) / scaleY;
          animBox.style.setProperty('--gb-anim-icon-x', `${iconX.toFixed(1)}px`);
          animBox.style.setProperty('--gb-anim-icon-y', `${iconY.toFixed(1)}px`);
          animBox.style.setProperty('--gb-anim-btn-x', `${btnX.toFixed(1)}px`);
          animBox.style.setProperty('--gb-anim-btn-y', `${btnY.toFixed(1)}px`);
        }
      }
      void animBox.offsetWidth;
      animBox.classList.add('is-playing');

      try {
        chrome.runtime.sendMessage({ type: 'GEMIBOOST_REGISTER_IMAGE_PERM_WAITER' }, (reply) => {
          void chrome.runtime?.lastError;
          if (!settled && reply && reply.alreadyGranted) {
            finish('granted', { unregister: false });
          }
        });
      } catch (e) {}
    });
  },

  // Backwards-compatible standalone scroll method
  scrollToTargetElement: function (targetQuery, item) {
    const targetEl = this.findTargetElement(item) || targetQuery;
    if (!targetEl) return;
    this.navigateToItem(item);
  }
};
})();
