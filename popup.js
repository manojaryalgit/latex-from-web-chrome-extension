// popup.js - LaTeX From Web v2.0.0 Popup Controller

const extApi = globalThis.browser ?? globalThis.chrome;

const DEFAULT_SETTINGS = {
  extensionEnabled: true,
  copyFormat: 'double',
  cleanDisplaystyle: true,
  clickToCopy: true
};

class PopupController {
  constructor() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.stats = { copiedToday: 0, sitesVisited: 0 };
    this.settingsOpen = false;
    this.init();
  }

  async init() {
    await this.loadSettings();
    this.setupEventListeners();
    this.setupMessageListener();
    this.updateUI();
    await this.loadStats();
  }

  async loadSettings() {
    try {
      const result = await extApi.storage.sync.get([...Object.keys(DEFAULT_SETTINGS), 'copyFormatUserSet']);
      this.settings = {
        extensionEnabled: result.extensionEnabled !== false,
        copyFormat: result.copyFormatUserSet ? (result.copyFormat || DEFAULT_SETTINGS.copyFormat) : DEFAULT_SETTINGS.copyFormat,
        cleanDisplaystyle: result.cleanDisplaystyle !== false,
        clickToCopy: result.clickToCopy !== false
      };
    } catch (_) {
      try {
        const result = await extApi.storage.local.get([...Object.keys(DEFAULT_SETTINGS), 'copyFormatUserSet']);
        this.settings = {
          extensionEnabled: result.extensionEnabled !== false,
          copyFormat: result.copyFormatUserSet ? (result.copyFormat || DEFAULT_SETTINGS.copyFormat) : DEFAULT_SETTINGS.copyFormat,
          cleanDisplaystyle: result.cleanDisplaystyle !== false,
          clickToCopy: result.clickToCopy !== false
        };
      } catch (__) {
        this.settings = { ...DEFAULT_SETTINGS };
      }
    }
  }

  async saveSettings(extra = {}) {
    const payload = { ...this.settings, ...extra };
    try {
      await extApi.storage.sync.set(payload);
    } catch (_) {
      try {
        await extApi.storage.local.set(payload);
      } catch (__) {
        // Ignore storage write errors
      }
    }

    // Also notify the active tab directly for immediate response
    try {
      const [tab] = await extApi.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        await extApi.tabs.sendMessage(tab.id, {
          action: 'updateSettings',
          settings: this.settings
        });
      }
    } catch (_) {
      // Content script may not be injected on special pages (chrome://, about:, etc.)
    }
  }

  setupEventListeners() {
    const toggleSwitch = document.getElementById('toggleSwitch');
    const testBtn = document.getElementById('testBtn');
    const settingsBtn = document.getElementById('settingsBtn');
    const copyFormatSelect = document.getElementById('copyFormatSelect');
    const cleanDisplaystyleCheck = document.getElementById('cleanDisplaystyleCheck');
    const clickToCopyCheck = document.getElementById('clickToCopyCheck');
    const resetStatsBtn = document.getElementById('resetStatsBtn');

    toggleSwitch?.addEventListener('click', () => this.toggleExtension());
    toggleSwitch?.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.toggleExtension();
      }
    });

    testBtn?.addEventListener('click', () => this.openTestPage());
    settingsBtn?.addEventListener('click', () => this.toggleSettingsPanel());

    copyFormatSelect?.addEventListener('change', async (e) => {
      this.settings.copyFormat = e.target.value;
      await this.saveSettings({ copyFormatUserSet: true });
    });

    cleanDisplaystyleCheck?.addEventListener('change', async (e) => {
      this.settings.cleanDisplaystyle = e.target.checked;
      await this.saveSettings();
    });

    clickToCopyCheck?.addEventListener('change', async (e) => {
      this.settings.clickToCopy = e.target.checked;
      await this.saveSettings();
    });

    resetStatsBtn?.addEventListener('click', () => this.resetStats());
  }

  async toggleExtension() {
    this.settings.extensionEnabled = !this.settings.extensionEnabled;
    this.updateUI();
    await this.saveSettings();
  }

  toggleSettingsPanel() {
    this.settingsOpen = !this.settingsOpen;
    const panel = document.getElementById('settingsPanel');
    const features = document.getElementById('featuresList');
    const settingsBtn = document.getElementById('settingsBtn');

    panel?.classList.toggle('open', this.settingsOpen);
    if (features) {
      features.style.display = this.settingsOpen ? 'none' : 'block';
    }
    settingsBtn?.classList.toggle('active', this.settingsOpen);
    if (settingsBtn) {
      settingsBtn.textContent = this.settingsOpen ? 'Done' : 'Settings';
    }
  }

  updateUI() {
    const toggleSwitch = document.getElementById('toggleSwitch');
    const status = document.getElementById('status');
    const statusText = document.getElementById('statusText');
    const copyFormatSelect = document.getElementById('copyFormatSelect');
    const cleanDisplaystyleCheck = document.getElementById('cleanDisplaystyleCheck');
    const clickToCopyCheck = document.getElementById('clickToCopyCheck');

    const enabled = this.settings.extensionEnabled;
    toggleSwitch?.classList.toggle('active', enabled);
    toggleSwitch?.setAttribute('aria-checked', String(enabled));
    status?.classList.toggle('active', enabled);
    if (statusText) {
      statusText.textContent = enabled ? 'Active' : 'Disabled';
    }

    if (copyFormatSelect) copyFormatSelect.value = this.settings.copyFormat;
    if (cleanDisplaystyleCheck) cleanDisplaystyleCheck.checked = this.settings.cleanDisplaystyle;
    if (clickToCopyCheck) clickToCopyCheck.checked = this.settings.clickToCopy;

    const copiedEl = document.getElementById('copiedCount');
    const sitesEl = document.getElementById('sitesCount');
    if (copiedEl) copiedEl.textContent = String(this.stats.copiedToday);
    if (sitesEl) sitesEl.textContent = String(this.stats.sitesVisited);
  }

  async loadStats() {
    try {
      const today = new Date().toDateString();
      const todayKey = `stats_${today}`;
      const result = await extApi.storage.local.get([todayKey, 'sitesVisited']);
      this.stats.copiedToday = result[todayKey] || 0;
      this.stats.sitesVisited = Object.keys(result.sitesVisited || {}).length;
      this.updateUI();
    } catch (_) {
      // Ignore stats errors
    }
  }

  async resetStats() {
    const resetBtn = document.getElementById('resetStatsBtn');
    try {
      const all = await extApi.storage.local.get(null);
      const keysToRemove = Object.keys(all).filter(
        (k) => k.startsWith('stats_') || k === 'sitesVisited'
      );
      if (keysToRemove.length > 0) {
        await extApi.storage.local.remove(keysToRemove);
      }
      this.stats = { copiedToday: 0, sitesVisited: 0 };
      this.updateUI();
      if (resetBtn) {
        resetBtn.textContent = 'Cleared!';
        setTimeout(() => {
          resetBtn.textContent = 'Reset';
        }, 1200);
      }
    } catch (_) {
      // Ignore
    }
  }

  async openTestPage() {
    const testBtn = document.getElementById('testBtn');
    const originalText = testBtn?.textContent || 'Test Page';

    if (testBtn) {
      testBtn.textContent = 'Opening...';
      testBtn.disabled = true;
    }

    try {
      await extApi.tabs.create({
        url: 'https://en.wikipedia.org/wiki/Quadratic_formula',
        active: true
      });
      setTimeout(() => window.close(), 100);
    } catch (_) {
      if (testBtn) {
        testBtn.textContent = 'Error';
        setTimeout(() => {
          testBtn.textContent = originalText;
          testBtn.disabled = false;
        }, 1500);
      }
    }
  }

  setupMessageListener() {
    extApi.runtime.onMessage.addListener((message) => {
      if (message?.action === 'updateStats') {
        if (typeof message.copiedToday === 'number') {
          this.stats.copiedToday = message.copiedToday;
        }
        if (typeof message.sitesVisited === 'number') {
          this.stats.sitesVisited = message.sitesVisited;
        }
        this.updateUI();
      }
    });
  }
}

let popupController = null;

document.addEventListener('DOMContentLoaded', () => {
  popupController = new PopupController();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && popupController) {
    popupController.loadStats();
  }
});
