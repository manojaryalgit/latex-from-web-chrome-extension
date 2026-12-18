# LaTeX From Web - Installation Guide (v2.0.0)

## Browser Installation

### Chrome / Edge / Brave / Chromium Browsers (Manifest V3, Chrome 111+)
1. Open `chrome://extensions/` (or `edge://extensions/`).
2. Toggle **Developer mode** ON in the top-right corner.
3. Click **Load unpacked** and choose the `latex-from-web-chrome-extension` folder.

### Firefox (Manifest V3, Firefox 128+)
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...**.
3. Select `manifest.json` from the `latex-from-web-firefox-extension` folder.

## Quick Start
1. Click the **LaTeX From Web** icon in your browser toolbar.
2. Make sure the extension toggle is **Active** (it is enabled by default).
3. Click **Test Page** to open Wikipedia's Quadratic Formula article, or visit ChatGPT, Claude, Gemini, arXiv, Stack Exchange, or GitHub.
4. Hover over any equation and click **Copy LaTeX**, or hold `Alt` and click the equation directly.
5. Open **Settings** in the popup to choose your preferred delimiter format (`$ / $$`, `$$...$$`, `$...$`, `\(...\) / \[...\]`, or Raw).

## Permissions Used
- `storage`: Saves your preferences and local daily copy counts.
- `clipboardWrite`: Copies extracted LaTeX equations to your clipboard.
- `<all_urls>`: Allows detecting and copying equations on any website you visit.

---

**Version:** 2.0.0 (Manifest V3)  
**Developed by Manoj Aryal**
