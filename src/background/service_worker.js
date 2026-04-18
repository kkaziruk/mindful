// service_worker.js — Prompt Guardian v2.0
// No external API calls. Handles storage, stats, profile, enabled state.

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    chrome.storage.local.set({
      enabled: true,
      stats: { total: 0, improved: 0, sentAnyway: 0, cancelled: 0 }
    });
    chrome.tabs.create({
      url: chrome.runtime.getURL('src/onboarding/onboarding.html')
    });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  switch (msg.type) {

    case 'GET_PROFILE':
      chrome.storage.local.get(['userProfile', 'enabled'], d => {
        reply({ profile: d.userProfile || null, enabled: d.enabled !== false });
      });
      return true;

    case 'SAVE_PROFILE':
      chrome.storage.local.set({ userProfile: msg.payload }, () => reply({ ok: true }));
      return true;

    case 'SET_ENABLED':
      chrome.storage.local.set({ enabled: msg.enabled }, () => reply({ ok: true }));
      return true;

    case 'GET_STATS':
      chrome.storage.local.get('stats', d => reply({ stats: d.stats || {} }));
      return true;

    case 'RECORD_ACTION': {
      chrome.storage.local.get('stats', d => {
        const s = d.stats || { total: 0, improved: 0, sentAnyway: 0, cancelled: 0 };
        s.total = (s.total || 0) + 1;
        const key = msg.action;
        if (s[key] !== undefined) s[key]++;
        chrome.storage.local.set({ stats: s }, () => reply({ ok: true }));
      });
      return true;
    }
  }
});
