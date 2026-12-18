# LaTeX From Web (v2.0.0)

A modern Manifest V3 cross-browser extension that lets you copy LaTeX formulas from any web page with a simple hover and click — or `Alt + Click` for instant copying.

## Features

- **Modern Web & AI Support**: Works seamlessly on Wikipedia, arXiv (HTML/LaTeXML), Stack Exchange, MathOverflow, GitHub, Notion, ChatGPT, Claude, Gemini, Perplexity, and any site using KaTeX, MathJax v2/v3/v4, or MathML.
- **Zero-Mutation Shadow DOM UI**: Floating copy button and highlight ring live in an isolated Shadow DOM overlay — never breaks React/Next.js apps, never gets clipped by `overflow: hidden`, and works on `<img>`, `<math>`, `<svg>`, and `<mjx-container>` equations.
- **Instant Detection on Dynamic Content**: Event-delegated hover detection works immediately on streamed AI responses and single-page apps with no page reloads or delays.
- **Customizable Copy Formats**: Choose between Smart Auto (`$...$` / `$$...$$`), Block (`$$...$$`), Inline (`$...$`), LaTeX (`\(...\)` / `\[...\]`), or Raw LaTeX right from the popup Settings.
- **Wikipedia Cleanup**: Automatically strips outer `{\displaystyle ...}` wrappers (configurable).
- **Alt + Click Quick Copy**: Hold `Alt` and click any equation to copy it immediately.
- **Manifest V3 Ready**: Both Chrome/Chromium and Firefox builds use modern Manifest V3 with minimal permissions and zero external requests.

## Installation

### Chrome, Edge, Brave, Arc, Vivaldi, Opera (Manifest V3)
1. Open your browser's extensions page (`chrome://extensions/` or `edge://extensions/`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `latex-from-web-chrome-extension` folder.

### Firefox (Manifest V3, Firefox 128+)
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...**.
3. Select `manifest.json` inside the `latex-from-web-firefox-extension` folder.

## Usage

1. Visit any webpage containing mathematical equations (e.g. Wikipedia, ChatGPT, arXiv, Stack Exchange).
2. Hover over an equation — a subtle highlight and **Copy LaTeX** button will appear above it.
3. Click **Copy LaTeX** (or `Alt + Click` directly on any equation) to copy the LaTeX source to your clipboard.
4. Click the extension toolbar icon to toggle ON/OFF, view local stats, or customize your copy format in **Settings**.

## Privacy & Security

- **100% Local**: No telemetry, no analytics, no remote fonts, and no external network requests.
- **Minimal Permissions**: Only requests `storage`, `clipboardWrite`, and host access (`<all_urls>`) to detect equations on pages you visit.

## License

MIT License — Developed by Manoj Aryal.
