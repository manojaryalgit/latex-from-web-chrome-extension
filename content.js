// content.js - LaTeX From Web v2.0.0
// Shadow DOM floating UI + event delegation + MathJax v2/v3/v4, KaTeX, Wikipedia, arXiv, GitHub, AI chat support

(() => {
  'use strict';

  if (window.__lfwContentScriptLoaded) return;
  window.__lfwContentScriptLoaded = true;

  const extApi = globalThis.browser ?? globalThis.chrome;

  // --- Default Settings ---
  const DEFAULT_SETTINGS = {
    extensionEnabled: true,
    copyFormat: 'double',     // 'double' ($$...$$) | 'auto' | 'single' | 'latex' | 'raw'
    cleanDisplaystyle: true,
    clickToCopy: true
  };

  let settings = { ...DEFAULT_SETTINGS };

  // --- Load & Sync Settings ---
  async function loadSettings() {
    try {
      const result = await extApi.storage.sync.get([...Object.keys(DEFAULT_SETTINGS), 'copyFormatUserSet']);
      settings = {
        extensionEnabled: result.extensionEnabled !== false,
        copyFormat: result.copyFormatUserSet ? (result.copyFormat || DEFAULT_SETTINGS.copyFormat) : DEFAULT_SETTINGS.copyFormat,
        cleanDisplaystyle: result.cleanDisplaystyle !== false,
        clickToCopy: result.clickToCopy !== false
      };
    } catch (_) {
      try {
        const result = await extApi.storage.local.get([...Object.keys(DEFAULT_SETTINGS), 'copyFormatUserSet']);
        settings = {
          extensionEnabled: result.extensionEnabled !== false,
          copyFormat: result.copyFormatUserSet ? (result.copyFormat || DEFAULT_SETTINGS.copyFormat) : DEFAULT_SETTINGS.copyFormat,
          cleanDisplaystyle: result.cleanDisplaystyle !== false,
          clickToCopy: result.clickToCopy !== false
        };
      } catch (__) {
        settings = { ...DEFAULT_SETTINGS };
      }
    }

    if (!settings.extensionEnabled) {
      hideOverlay(true);
    }
  }

  loadSettings();

  // Live sync across all open tabs when settings change
  if (extApi?.storage?.onChanged) {
    extApi.storage.onChanged.addListener((changes) => {
      if (changes.extensionEnabled) {
        settings.extensionEnabled = changes.extensionEnabled.newValue !== false;
        if (!settings.extensionEnabled) hideOverlay(true);
      }
      if (changes.copyFormat) {
        settings.copyFormat = changes.copyFormat.newValue || DEFAULT_SETTINGS.copyFormat;
      }
      if (changes.cleanDisplaystyle) {
        settings.cleanDisplaystyle = changes.cleanDisplaystyle.newValue !== false;
      }
      if (changes.clickToCopy) {
        settings.clickToCopy = changes.clickToCopy.newValue !== false;
      }
    });
  }

  // Direct messages from popup
  if (extApi?.runtime?.onMessage) {
    extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message) return;
      if (message.action === 'toggleExtension') {
        settings.extensionEnabled = Boolean(message.enabled);
        if (!settings.extensionEnabled) hideOverlay(true);
        sendResponse?.({ success: true });
      } else if (message.action === 'updateSettings' && message.settings) {
        settings = { ...settings, ...message.settings };
        if (!settings.extensionEnabled) hideOverlay(true);
        sendResponse?.({ success: true });
      }
    });
  }

  // --- Stats Tracking ---
  async function updateStats() {
    try {
      const today = new Date().toDateString();
      const todayKey = `stats_${today}`;
      const hostname = window.location.hostname || 'local';
      const result = await extApi.storage.local.get([todayKey, 'sitesVisited']);
      const todayCount = (result[todayKey] || 0) + 1;
      const sitesVisited = result.sitesVisited || {};
      sitesVisited[hostname] = true;

      await extApi.storage.local.set({
        [todayKey]: todayCount,
        sitesVisited
      });

      try {
        extApi.runtime.sendMessage({
          action: 'updateStats',
          copiedToday: todayCount,
          sitesVisited: Object.keys(sitesVisited).length
        });
      } catch (_) {
        // Popup may not be open
      }
    } catch (_) {
      // Ignore storage errors (e.g., extension context invalidated after reload)
    }
  }

  // --- Math Container Selectors ---
  const MATH_SELECTORS = [
    // KaTeX (ChatGPT, Claude, Notion, Obsidian, Perplexity, etc.)
    '.katex-display',
    '.katex',
    // MathJax v3 & v4
    'mjx-container',
    // MathJax v2
    '.MathJax_Display',
    '.MathJax_SVG_Display',
    '.MathJax',
    '.MathJax_SVG',
    '.MathJax_CHTML',
    '.mjx-chtml',
    // Wikipedia / MediaWiki
    '.mwe-math-element',
    'img.mwe-math-fallback-image-inline',
    'img.mwe-math-fallback-image-display',
    // arXiv HTML (LaTeXML)
    'math.ltx_Math',
    '.ltx_equation',
    '.ltx_equationgroup',
    // GitHub Markdown math
    'math-renderer',
    '.js-inline-math',
    '.js-display-math',
    // Google Gemini
    '.math-block',
    '.math-inline',
    '[data-math]',
    // Notion
    '.notion-equation',
    // Known LaTeX image renderers
    'img.latex',
    'img.tex',
    'img.ql-img-inline-formula',
    'img.ql-img-displayed-equation',
    'img[src*="latex.codecogs.com"]',
    'img[src*="render.githubusercontent.com/render/math"]',
    'img[src*="math.vercel.app"]',
    // Standard MathML & explicit LaTeX data attributes
    'math',
    '[data-latex]',
    '[data-tex]',
    '[data-math-formula]',
    '[data-formula]',
    '[data-original-latex]'
  ];

  const COMBINED_SELECTOR = MATH_SELECTORS.join(',');

  const DATA_ATTRS = [
    'data-lfw-tex',
    'data-math',
    'data-latex',
    'data-tex',
    'data-math-formula',
    'data-formula',
    'data-original-latex',
    'data-original',
    'data-src-text'
  ];

  // --- LaTeX Validation & Formatting ---
  function isValidLatex(latex) {
    if (!latex || typeof latex !== 'string') return false;
    const trimmed = latex.trim();
    if (!trimmed) return false;
    // Reject raw MathML / HTML XML markup (e.g. <math xmlns="...">...</math>)
    if (/^<\s*(math|mrow|mi|mn|mo|span|div|svg)\b/i.test(trimmed)) return false;
    if (/<\/\s*(math|mrow|mstyle)\s*>/i.test(trimmed)) return false;
    if (/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/1998\/Math\/MathML["']/i.test(trimmed)) return false;
    if (/^[,\s$"'`]+$/.test(trimmed)) return false;
    if (!/[a-zA-Z0-9\\]/.test(trimmed)) return false;
    return true;
  }

  function stripOuterDelimiters(latex) {
    let s = latex.trim();
    if (s.startsWith('$$') && s.endsWith('$$') && s.length > 4) {
      s = s.slice(2, -2).trim();
    } else if (s.startsWith('\\[') && s.endsWith('\\]') && s.length > 4) {
      s = s.slice(2, -2).trim();
    } else if (s.startsWith('\\(') && s.endsWith('\\)') && s.length > 4) {
      s = s.slice(2, -2).trim();
    } else if (s.startsWith('$') && s.endsWith('$') && s.length > 2 && !s.startsWith('$$')) {
      s = s.slice(1, -1).trim();
    }
    return s;
  }

  function stripDisplayStyleWrapper(latex) {
    let s = latex.trim();
    // Safely strip Wikipedia's outer {\displaystyle ...} or {\textstyle ...} only when braces are balanced
    const openMatch = s.match(/^\{\s*\\(?:display|text|script|scriptscript)style\s+/);
    if (openMatch && s.endsWith('}')) {
      let depth = 0;
      let closesAtEnd = true;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '\\') {
          i++; // skip escaped brace like \{ or \}
          continue;
        }
        if (s[i] === '{') depth++;
        else if (s[i] === '}') {
          depth--;
          if (depth === 0 && i < s.length - 1) {
            closesAtEnd = false;
            break;
          }
        }
      }
      if (closesAtEnd && depth === 0) {
        return s.slice(openMatch[0].length, -1).trim();
      }
    }
    return s.replace(/^\\(?:display|text)style\s+/, '').trim();
  }

  function sanitizeLatexForOverleaf(latex) {
    return latex
      .replace(/\r\n?/g, '\n')
      .replace(/\u00A0/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF\u2061-\u2064]/g, '')
      .trim();
  }

  const TOP_LEVEL_MATH_ENV_RE = /^\\begin\{(equation|align|alignat|gather|multline|eqnarray|flalign)\*?\}/;

  function formatLatex(rawLatex, isDisplay) {
    let clean = sanitizeLatexForOverleaf(stripOuterDelimiters(rawLatex));
    if (settings.cleanDisplaystyle) {
      clean = stripDisplayStyleWrapper(clean);
    }

    // Do not wrap top-level LaTeX math environments in $ / $$ (avoids Overleaf compile errors)
    if (settings.copyFormat !== 'raw' && TOP_LEVEL_MATH_ENV_RE.test(clean)) {
      return clean;
    }

    switch (settings.copyFormat) {
      case 'raw':
        return clean;
      case 'single':
        return `$${clean}$`;
      case 'auto':
        return isDisplay ? `$$${clean}$$` : `$${clean}$`;
      case 'latex':
        return isDisplay ? `\\[${clean}\\]` : `\\(${clean}\\)`;
      case 'double':
      default:
        return `$$${clean}$$`;
    }
  }

  function detectDisplayMode(el, rawLatex) {
    if (!el) return false;
    if (el.getAttribute('data-lfw-display') === '1') return true;
    if (el.getAttribute('display') === 'true' || el.getAttribute('display') === 'block') return true;

    if (
      el.matches?.(
        '.katex-display, .MathJax_Display, .MathJax_SVG_Display, .math-block, .js-display-math, .ltx_equation, .ltx_equationgroup, img.mwe-math-fallback-image-display, img.ql-img-displayed-equation'
      )
    ) {
      return true;
    }

    if (el.querySelector?.('math[display="block"], mjx-container[display="true"], .katex-display, script[type*="mode=display"]')) {
      return true;
    }

    if (typeof rawLatex === 'string') {
      const trimmed = rawLatex.trim();
      if (
        trimmed.startsWith('$$') ||
        trimmed.startsWith('\\[') ||
        /\\begin\{(equation|align|gather|multline|eqnarray|cases|matrix|pmatrix|bmatrix)/.test(trimmed)
      ) {
        return true;
      }
    }

    try {
      const computed = window.getComputedStyle(el);
      if (computed.display === 'block' || computed.display === 'flex' || computed.display === 'table') {
        const rect = el.getBoundingClientRect();
        if (rect.height > 44) return true;
      }
    } catch (_) {
      // Ignore
    }

    return false;
  }

  // --- Extract LaTeX from Math Container ---
  function extractFromImageUrl(img) {
    const src = img.getAttribute('src') || '';
    if (!src) return '';

    try {
      // CodeCogs: https://latex.codecogs.com/svg.image?E=mc^2 or gif.latex?...
      if (src.includes('latex.codecogs.com')) {
        const qIdx = src.indexOf('?');
        if (qIdx !== -1) {
          return decodeURIComponent(src.slice(qIdx + 1)).trim();
        }
      }
      // GitHub / Vercel math renderers: ?math=... or ?from=...
      if (src.includes('render.githubusercontent.com/render/math') || src.includes('math.vercel.app')) {
        const url = new URL(src, window.location.href);
        const param = url.searchParams.get('math') || url.searchParams.get('from');
        if (param) return param.trim();
      }
    } catch (_) {
      // Ignore malformed URLs
    }
    return '';
  }

  // Extract LaTeX from MediaWiki / Wikipedia Parsoid data-mw JSON attribute
  function extractFromDataMw(el) {
    const candidates = [
      el,
      el.querySelector?.('[data-mw]'),
      el.closest?.('[data-mw]')
    ];
    for (const node of candidates) {
      if (!node || !node.getAttribute) continue;
      const rawAttr = node.getAttribute('data-mw');
      if (!rawAttr || !rawAttr.includes('extsrc')) continue;
      try {
        const parsed = JSON.parse(rawAttr);
        const extsrc = parsed?.body?.extsrc;
        if (typeof extsrc === 'string' && isValidLatex(extsrc)) {
          return extsrc.trim();
        }
      } catch (_) {
        // Fallback regex if JSON is malformed
        const m = rawAttr.match(/"extsrc"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        if (m) {
          try {
            const unescaped = JSON.parse(`"${m[1]}"`);
            if (isValidLatex(unescaped)) return unescaped.trim();
          } catch (__) {}
        }
      }
    }
    return '';
  }

  function extractLatex(el) {
    if (!el || !(el instanceof Element)) return null;

    // 0. Wikipedia / MediaWiki Parsoid Native MathML (data-mw JSON -> body.extsrc)
    const fromDataMw = extractFromDataMw(el);
    if (isValidLatex(fromDataMw)) {
      return { latex: fromDataMw, isDisplay: detectDisplayMode(el, fromDataMw) };
    }

    // 1. Cached value from MathJax MAIN-world bridge
    const cached = el.getAttribute('data-lfw-tex');
    if (isValidLatex(cached)) {
      return { latex: cached.trim(), isDisplay: detectDisplayMode(el, cached) };
    }

    // 2. <annotation encoding="application/x-tex"> (KaTeX, Wikipedia, arXiv LaTeXML, MathML)
    const annotation = el.querySelector?.('annotation[encoding*="tex" i], annotation[encoding*="TeX"]');
    if (annotation?.textContent && isValidLatex(annotation.textContent)) {
      const raw = annotation.textContent.trim();
      return { latex: raw, isDisplay: detectDisplayMode(el, raw) };
    }

    // 3. Explicit LaTeX data attributes on element or math child
    for (const attr of DATA_ATTRS) {
      const val = el.getAttribute(attr);
      if (isValidLatex(val)) {
        return { latex: val.trim(), isDisplay: detectDisplayMode(el, val) };
      }
    }
    for (const attr of DATA_ATTRS) {
      const child = el.querySelector?.(`[${attr}]`);
      if (child) {
        const val = child.getAttribute(attr);
        if (isValidLatex(val)) {
          return { latex: val.trim(), isDisplay: detectDisplayMode(el, val) };
        }
      }
    }

    // 4. MathJax v2 <script type="math/tex"> as child or sibling
    const scriptChild = el.querySelector?.('script[type^="math/tex"]');
    if (scriptChild?.textContent && isValidLatex(scriptChild.textContent)) {
      const isDisp = (scriptChild.getAttribute('type') || '').includes('mode=display') || detectDisplayMode(el, scriptChild.textContent);
      return { latex: scriptChild.textContent.trim(), isDisplay: isDisp };
    }
    const siblings = [el.nextElementSibling, el.previousElementSibling];
    for (const sib of siblings) {
      if (sib && sib.tagName === 'SCRIPT' && (sib.getAttribute('type') || '').startsWith('math/tex')) {
        if (isValidLatex(sib.textContent)) {
          const isDisp = (sib.getAttribute('type') || '').includes('mode=display') || detectDisplayMode(el, sib.textContent);
          return { latex: sib.textContent.trim(), isDisplay: isDisp };
        }
      }
    }

    // 5. Query MathJax v2/v3/v4 in MAIN world via CSP-safe CustomEvent bridge
    if (
      el.matches?.('mjx-container, .MathJax, .MathJax_Display, .MathJax_SVG, .MathJax_SVG_Display, .MathJax_CHTML, .mjx-chtml, math-renderer') ||
      el.querySelector?.('mjx-container, .MathJax')
    ) {
      const probeTarget = el.matches?.('mjx-container, .MathJax, .MathJax_Display, .MathJax_SVG')
        ? el
        : el.querySelector('mjx-container, .MathJax') || el;

      probeTarget.dispatchEvent(new CustomEvent('lfw-query-mathjax', { bubbles: true, composed: true }));

      const bridged = probeTarget.getAttribute('data-lfw-tex');
      if (isValidLatex(bridged)) {
        const isDisp = probeTarget.getAttribute('data-lfw-display') === '1' || detectDisplayMode(el, bridged);
        return { latex: bridged.trim(), isDisplay: isDisp };
      }
    }

    // 6. MathML alttext attribute (arXiv LaTeXML, Wikipedia, MathML3)
    const ownAltText = el.getAttribute('alttext');
    if (isValidLatex(ownAltText)) {
      return { latex: ownAltText.trim(), isDisplay: detectDisplayMode(el, ownAltText) };
    }
    const mathWithAlt = el.querySelector?.('math[alttext]');
    if (mathWithAlt) {
      const altVal = mathWithAlt.getAttribute('alttext');
      if (isValidLatex(altVal)) {
        return { latex: altVal.trim(), isDisplay: detectDisplayMode(el, altVal) };
      }
    }

    // 7. Math-specific <img> alt attribute or URL query
    const img = el.tagName === 'IMG' ? el : el.querySelector?.('img[alt], img[src*="codecogs"], img[src*="render/math"]');
    if (img) {
      const alt = img.getAttribute('alt');
      if (isValidLatex(alt)) {
        return { latex: alt.trim(), isDisplay: detectDisplayMode(el, alt) };
      }
      const fromUrl = extractFromImageUrl(img);
      if (isValidLatex(fromUrl)) {
        return { latex: fromUrl, isDisplay: detectDisplayMode(el, fromUrl) };
      }
    }

    return null;
  }

  // --- Helper: Check if Event Originated Inside Our Floating Overlay ---
  function isEventOnOverlay(event) {
    if (!hostEl) return false;
    if (event.target === hostEl) return true;
    if (typeof event.composedPath === 'function') {
      return event.composedPath().includes(hostEl);
    }
    return false;
  }

  // --- Find Outermost Math Container from Pointer Event ---
  function findMathContainer(event) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
    let outermost = null;

    for (const node of path) {
      if (!(node instanceof Element)) continue;
      if (node.id === 'latex-from-web-host') return null;
      if (node.matches && node.matches(COMBINED_SELECTOR)) {
        outermost = node;
      }
    }

    // Fallback using closest() in case composedPath didn't include a match
    if (!outermost && event.target instanceof Element) {
      let cur = event.target.closest(COMBINED_SELECTOR);
      while (cur) {
        outermost = cur;
        cur = cur.parentElement ? cur.parentElement.closest(COMBINED_SELECTOR) : null;
      }
    }

    return outermost;
  }

  // --- Clipboard Helper with Synchronous Fallback ---
  function copyViaTextarea(text) {
    try {
      const prevActive = document.activeElement;
      const selection = window.getSelection();
      const savedRanges = [];
      if (selection) {
        for (let i = 0; i < selection.rangeCount; i++) {
          savedRanges.push(selection.getRangeAt(i));
        }
      }

      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.cssText =
        'position:fixed;top:0;left:0;width:2em;height:2em;padding:0;border:none;outline:none;box-shadow:none;background:transparent;opacity:0;z-index:-1;';
      (document.body || document.documentElement).appendChild(textarea);
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);

      const ok = document.execCommand('copy');
      textarea.remove();

      if (selection) {
        selection.removeAllRanges();
        for (const r of savedRanges) {
          try {
            selection.addRange(r);
          } catch (_) {}
        }
      }
      if (prevActive && typeof prevActive.focus === 'function') {
        try {
          prevActive.focus({ preventScroll: true });
        } catch (_) {}
      }
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function copyToClipboard(text) {
    if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        // Fall through to execCommand fallback
      }
    }
    return copyViaTextarea(text);
  }

  // --- Shadow DOM Floating Overlay ---
  let hostEl = null;
  let shadowRoot = null;
  let highlightEl = null;
  let btnEl = null;

  let activeTarget = null;
  let activeLatexData = null;
  let hideTimer = null;
  let resetTimer = null;
  let isHoveringButton = false;
  let isCopiedState = false;

  const ICON_COPY = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
    </svg>
  `;

  const ICON_CHECK = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
  `;

  const ICON_ERROR = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10"></circle>
      <line x1="15" y1="9" x2="9" y2="15"></line>
      <line x1="9" y1="9" x2="15" y2="15"></line>
    </svg>
  `;

  function ensureOverlay() {
    if (hostEl && hostEl.isConnected) return;

    hostEl = document.createElement('div');
    hostEl.id = 'latex-from-web-host';
    hostEl.style.cssText =
      'position:fixed !important;top:0 !important;left:0 !important;width:0 !important;height:0 !important;z-index:2147483647 !important;pointer-events:none !important;display:block !important;';

    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
      }
      .lfw-highlight {
        position: fixed;
        pointer-events: none;
        border-radius: 6px;
        border: 1.5px solid rgba(0, 194, 212, 0.55);
        background: rgba(0, 194, 212, 0.06);
        box-sizing: border-box;
        opacity: 0;
        transition: opacity 0.14s ease, top 0.1s ease, left 0.1s ease, width 0.1s ease, height 0.1s ease;
      }
      .lfw-highlight.visible {
        opacity: 1;
      }
      .lfw-btn {
        position: fixed;
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 5px 10px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(15, 23, 30, 0.94);
        color: #f8fafc;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
        font-size: 11.5px;
        font-weight: 600;
        line-height: 1;
        letter-spacing: 0.01em;
        white-space: nowrap;
        cursor: pointer;
        user-select: none;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.32), 0 1px 3px rgba(0, 0, 0, 0.22);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        opacity: 0;
        transform: translateY(3px) scale(0.97);
        transition: opacity 0.15s cubic-bezier(0.4, 0, 0.2, 1),
                    transform 0.15s cubic-bezier(0.4, 0, 0.2, 1),
                    background-color 0.15s ease,
                    border-color 0.15s ease;
      }
      /* Invisible hover bridge so moving cursor across the gap never hides the button */
      .lfw-btn::after {
        content: "";
        position: absolute;
        inset: -10px;
      }
      .lfw-btn.visible {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      .lfw-btn:hover {
        background: rgba(0, 80, 96, 0.98);
        border-color: rgba(0, 225, 255, 0.45);
      }
      .lfw-btn:active {
        transform: translateY(1px) scale(0.98);
      }
      .lfw-btn.copied {
        background: rgba(22, 163, 74, 0.96);
        border-color: rgba(74, 222, 128, 0.5);
        color: #ffffff;
      }
      .lfw-btn.error {
        background: rgba(220, 38, 38, 0.96);
        border-color: rgba(248, 113, 113, 0.5);
        color: #ffffff;
      }
    `;

    highlightEl = document.createElement('div');
    highlightEl.className = 'lfw-highlight';

    btnEl = document.createElement('button');
    btnEl.type = 'button';
    btnEl.className = 'lfw-btn';
    btnEl.innerHTML = `${ICON_COPY}<span>Copy LaTeX</span>`;
    btnEl.title = 'Copy LaTeX code (Tip: Alt+Click any equation to quick-copy)';

    btnEl.addEventListener('pointerenter', () => {
      isHoveringButton = true;
      clearTimeout(hideTimer);
    });

    btnEl.addEventListener('pointerleave', () => {
      isHoveringButton = false;
      scheduleHide();
    });

    btnEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    btnEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerCopy();
    });

    shadowRoot.appendChild(style);
    shadowRoot.appendChild(highlightEl);
    shadowRoot.appendChild(btnEl);

    (document.documentElement || document.body).appendChild(hostEl);
  }

  function positionOverlay(el) {
    if (!el || !btnEl || !highlightEl) return;
    const rect = el.getBoundingClientRect();

    // Hide if element is detached or invisible
    if (rect.width === 0 && rect.height === 0) {
      hideOverlay(true);
      return;
    }

    const pad = 3;
    highlightEl.style.top = `${rect.top - pad}px`;
    highlightEl.style.left = `${rect.left - pad}px`;
    highlightEl.style.width = `${rect.width + pad * 2}px`;
    highlightEl.style.height = `${rect.height + pad * 2}px`;

    // Measure button size
    const btnWidth = btnEl.offsetWidth || 106;
    const btnHeight = btnEl.offsetHeight || 28;
    const gap = 6;

    // Prefer placing above the top-right edge so it never covers the equation
    let top = rect.top - btnHeight - gap;
    if (top < 8) {
      top = rect.bottom + gap;
    }
    if (top + btnHeight > window.innerHeight - 8) {
      top = Math.max(8, rect.top + 4);
    }

    let left = rect.right - btnWidth;
    if (left < 8) left = Math.max(8, rect.left);
    if (left + btnWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - btnWidth - 8);
    }

    btnEl.style.top = `${Math.round(top)}px`;
    btnEl.style.left = `${Math.round(left)}px`;
  }

  function showOverlay(el, latexData) {
    ensureOverlay();
    clearTimeout(hideTimer);

    const changedTarget = activeTarget !== el;
    activeTarget = el;
    activeLatexData = latexData;

    if (changedTarget && !isCopiedState) {
      btnEl.classList.remove('copied', 'error');
      btnEl.innerHTML = `${ICON_COPY}<span>Copy LaTeX</span>`;
    }

    positionOverlay(el);
    highlightEl.classList.add('visible');
    btnEl.classList.add('visible');
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!isHoveringButton && !isCopiedState) {
        hideOverlay(false);
      }
    }, 350);
  }

  function hideOverlay(immediate) {
    clearTimeout(hideTimer);
    if (immediate) {
      clearTimeout(resetTimer);
      isCopiedState = false;
      isHoveringButton = false;
    }
    if (btnEl) {
      btnEl.classList.remove('visible');
      if (immediate) {
        btnEl.classList.remove('copied', 'error');
        btnEl.innerHTML = `${ICON_COPY}<span>Copy LaTeX</span>`;
      }
    }
    if (highlightEl) {
      highlightEl.classList.remove('visible');
    }
    activeTarget = null;
    activeLatexData = null;
  }

  async function triggerCopy() {
    if (!settings.extensionEnabled || !activeLatexData) return;

    const formatted = formatLatex(activeLatexData.latex, activeLatexData.isDisplay);
    const ok = await copyToClipboard(formatted);

    clearTimeout(resetTimer);
    isCopiedState = true;

    if (ok) {
      btnEl.classList.remove('error');
      btnEl.classList.add('copied');
      btnEl.innerHTML = `${ICON_CHECK}<span>Copied!</span>`;
      updateStats();
    } else {
      btnEl.classList.remove('copied');
      btnEl.classList.add('error');
      btnEl.innerHTML = `${ICON_ERROR}<span>Copy failed</span>`;
    }

    resetTimer = setTimeout(() => {
      isCopiedState = false;
      if (btnEl) {
        btnEl.classList.remove('copied', 'error');
        btnEl.innerHTML = `${ICON_COPY}<span>Copy LaTeX</span>`;
      }
      if (!isHoveringButton) {
        scheduleHide();
      }
    }, 1300);
  }

  // --- Event Delegation (Works Instantly on Dynamic & Streamed Content) ---
  let lastMoveTime = 0;

  document.addEventListener(
    'pointerover',
    (event) => {
      if (!settings.extensionEnabled) return;
      if (isEventOnOverlay(event)) {
        clearTimeout(hideTimer);
        return;
      }
      const container = findMathContainer(event);
      if (container) {
        if (container === activeTarget) {
          clearTimeout(hideTimer);
          positionOverlay(container);
          return;
        }
        const latexData = extractLatex(container);
        if (latexData && isValidLatex(latexData.latex)) {
          showOverlay(container, latexData);
        }
      } else if (activeTarget && !isHoveringButton) {
        scheduleHide();
      }
    },
    true
  );

  // Fallback for pages where pointerover fires on inner text nodes or fast cursor motion
  document.addEventListener(
    'pointermove',
    (event) => {
      if (!settings.extensionEnabled) return;
      if (isEventOnOverlay(event) || isHoveringButton) {
        clearTimeout(hideTimer);
        return;
      }
      const now = performance.now();
      if (now - lastMoveTime < 60) return;
      lastMoveTime = now;

      const container = findMathContainer(event);
      if (container) {
        if (container === activeTarget) {
          clearTimeout(hideTimer);
          return;
        }
        const latexData = extractLatex(container);
        if (latexData && isValidLatex(latexData.latex)) {
          showOverlay(container, latexData);
        }
      } else if (activeTarget) {
        scheduleHide();
      }
    },
    { passive: true, capture: true }
  );

  // Click directly on a hovered equation to copy immediately
  document.addEventListener(
    'click',
    (event) => {
      if (!settings.extensionEnabled || !settings.clickToCopy) return;
      if (event.button !== 0) return;
      if (isEventOnOverlay(event)) return;

      // Do not hijack navigation if the equation is inside a clickable link (unless Alt is held)
      if (!event.altKey && event.target instanceof Element && event.target.closest('a[href]')) {
        return;
      }

      // Do not hijack text selection drags
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
        return;
      }

      const container = findMathContainer(event);
      if (!container) return;

      const latexData = extractLatex(container);
      if (!latexData || !isValidLatex(latexData.latex)) return;

      event.preventDefault();
      event.stopPropagation();
      showOverlay(container, latexData);
      triggerCopy();
    },
    true
  );

  // Keep overlay aligned on scroll / resize
  window.addEventListener(
    'scroll',
    () => {
      if (activeTarget) {
        if (!activeTarget.isConnected) {
          hideOverlay(true);
        } else {
          positionOverlay(activeTarget);
        }
      }
    },
    { passive: true, capture: true }
  );

  window.addEventListener(
    'resize',
    () => {
      if (activeTarget) {
        positionOverlay(activeTarget);
      }
    },
    { passive: true }
  );
})();
