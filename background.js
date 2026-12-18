// background.js - LaTeX From Web v2.0.0 Background Service Worker / Event Page

const extApi = globalThis.browser ?? globalThis.chrome;

const DEFAULT_SETTINGS = {
  extensionEnabled: true,
  copyFormat: 'double',
  cleanDisplaystyle: true,
  clickToCopy: true
};

// Initialize defaults on install & preserve existing settings on update
extApi.runtime.onInstalled.addListener(async (details) => {
  try {
    if (details.reason === 'install') {
      await extApi.storage.sync.set({
        ...DEFAULT_SETTINGS,
        installDate: new Date().toISOString()
      });

      await extApi.tabs.create({
        url: 'https://en.wikipedia.org/wiki/Quadratic_formula',
        active: true
      });
    } else if (details.reason === 'update') {
      const existing = await extApi.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
      const toSet = {};
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        if (existing[key] === undefined) {
          toSet[key] = value;
        }
      }
      if (Object.keys(toSet).length > 0) {
        await extApi.storage.sync.set(toSet);
      }
    }
  } catch (_) {
    // Ignore storage/tab errors on install
  }
});

// Handle messages from popup and content scripts
extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.action === 'getStats') {
    (async () => {
      try {
        const result = await extApi.storage.local.get(null);
        const today = new Date().toDateString();
        const todayKey = `stats_${today}`;
        sendResponse({
          copiedToday: result[todayKey] || 0,
          sitesVisited: Object.keys(result.sitesVisited || {}).length
        });
      } catch (_) {
        sendResponse({ copiedToday: 0, sitesVisited: 0 });
      }
    })();
    return true;
  }
});

// Clean up stats older than 30 days on browser startup
if (extApi.runtime.onStartup) {
  extApi.runtime.onStartup.addListener(async () => {
    try {
      const result = await extApi.storage.local.get(null);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);

      const keysToRemove = [];
      for (const key of Object.keys(result)) {
        if (key.startsWith('stats_')) {
          const date = new Date(key.slice('stats_'.length));
          if (!Number.isNaN(date.getTime()) && date < cutoff) {
            keysToRemove.push(key);
          }
        }
      }

      if (keysToRemove.length > 0) {
        await extApi.storage.local.remove(keysToRemove);
      }
    } catch (_) {
      // Ignore cleanup errors
    }
  });
}
