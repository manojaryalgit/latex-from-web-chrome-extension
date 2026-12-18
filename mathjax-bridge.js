// mathjax-bridge.js - Runs in the page MAIN world to read MathJax v2/v3/v4 source TeX
// CSP-safe: declared via manifest.json content_scripts with "world": "MAIN"

(() => {
  'use strict';

  if (window.__lfwMathJaxBridgeInstalled) return;
  window.__lfwMathJaxBridgeInstalled = true;

  function findMathJaxTeX(target) {
    const MJ = window.MathJax;
    if (!MJ) return null;

    // MathJax v3 & v4: MathJax.startup.document.math
    try {
      const mathList = MJ.startup?.document?.math;
      if (mathList) {
        for (const item of mathList) {
          const root = item?.typesetRoot;
          if (!root) continue;
          if (
            root === target ||
            root.contains(target) ||
            target.contains(root) ||
            (target.shadowRoot && target.shadowRoot.contains(root))
          ) {
            const inputName = (item.inputJax?.name || '').toLowerCase();
            if (
              inputName !== 'mathml' &&
              typeof item.math === 'string' &&
              item.math.trim() &&
              !item.math.trim().startsWith('<math')
            ) {
              return {
                tex: item.math.trim(),
                display: Boolean(item.display)
              };
            }
          }
        }
      }
    } catch (_) {
      // Ignore MathJax v3/v4 inspection errors
    }

    // MathJax v2: MathJax.Hub.getAllJax()
    try {
      if (MJ.Hub && typeof MJ.Hub.getAllJax === 'function') {
        const jaxList = MJ.Hub.getAllJax();
        for (const jax of jaxList) {
          const src = typeof jax.SourceElement === 'function' ? jax.SourceElement() : null;
          if (!src) continue;
          const id = src.id || '';
          const frame = id ? document.getElementById(`${id}-Frame`) : null;
          const isMatch =
            (frame && (frame === target || frame.contains(target) || target.contains(frame))) ||
            target.contains(src) ||
            target.nextElementSibling === src ||
            target.previousElementSibling === src;

          if (isMatch && typeof jax.originalText === 'string' && jax.originalText.trim()) {
            const typeAttr = (src.getAttribute('type') || '').toLowerCase();
            return {
              tex: jax.originalText.trim(),
              display: typeAttr.includes('mode=display')
            };
          }
        }
      }
    } catch (_) {
      // Ignore MathJax v2 inspection errors
    }

    return null;
  }

  document.addEventListener(
    'lfw-query-mathjax',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const result = findMathJaxTeX(target);
      if (result && result.tex) {
        target.setAttribute('data-lfw-tex', result.tex);
        target.setAttribute('data-lfw-display', result.display ? '1' : '0');
      }
    },
    true
  );
})();
