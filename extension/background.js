// ExamGuard Chrome extension (background).
// - Always: adds the header "X-ExamGuard-Client: extension/1.0.0" to requests to the ExamGuard API,
//   so exams that require the extension can be started.
// - During an exam: blocks AI websites, turns off AI extensions, and reports both to the exam page.
//   After the exam (or when the exam tab is closed) everything is put back.

const VERSION = chrome.runtime.getManifest().version;
const DEFAULTS = { apiUrl: 'http://localhost:5000', frontendUrl: 'http://localhost:5173' };
const HEADER_RULE_ID = 1;
const BLOCK_EMBEDDED_RULE_ID = 2;
const SITE_RULE_START = 100; // one redirect rule per banned website: 100, 101, ...

async function getSettings() {
  const saved = await chrome.storage.local.get(['apiUrl', 'frontendUrl']);
  return {
    apiUrl: (saved.apiUrl || DEFAULTS.apiUrl).replace(/\/$/, ''),
    frontendOrigin: new URL(saved.frontendUrl || DEFAULTS.frontendUrl).origin,
  };
}

// The running exam is kept in storage, so it survives a restart of the browser:
// { tabId, disabledExtensions: [ids], reported: ['ai_website:chatgpt.com', ...] }
async function getExam() {
  return (await chrome.storage.local.get('exam')).exam || null;
}

async function setExam(exam) {
  if (exam) await chrome.storage.local.set({ exam });
  else await chrome.storage.local.remove('exam');
}

// ---------- Header for the API ----------

async function setHeaderRule() {
  const { apiUrl } = await getSettings();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [HEADER_RULE_ID],
    addRules: [{
      id: HEADER_RULE_ID,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'X-ExamGuard-Client', operation: 'set', value: `extension/${VERSION}` }],
      },
      condition: { urlFilter: `|${apiUrl}/`, resourceTypes: ['xmlhttprequest', 'main_frame', 'sub_frame', 'websocket', 'other'] },
    }],
  });
}

// ---------- Reporting to the exam page ----------

// Send a finding to the exam tab. The page reports it to the server (see client-bridge).
async function report(type, detail) {
  const exam = await getExam();
  if (!exam) return;
  const key = `${type}:${detail}`;
  if (exam.reported.includes(key)) return; // report each finding once
  exam.reported.push(key);
  await setExam(exam);
  chrome.tabs.sendMessage(exam.tabId, { examguard: 'client', type: 'violation', violationType: type, detail }).catch(() => {});
}

// ---------- Exam start / end ----------

async function removeSiteRules() {
  const rules = await chrome.declarativeNetRequest.getDynamicRules();
  const ids = rules.map((r) => r.id).filter((id) => id !== HEADER_RULE_ID);
  if (ids.length) await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: ids });
}

function siteOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isBannedSite(host, bannedSites) {
  return bannedSites.some((site) => host === site || host.endsWith(`.${site}`));
}

async function startExam(tabId) {
  const { apiUrl } = await getSettings();
  let policy = { bannedSites: [], aiBrowserExtensionWords: [] };
  try {
    policy = await (await fetch(`${apiUrl}/api/client/policy`)).json();
  } catch (err) {
    console.log('ExamGuard: could not load the policy', err);
  }

  await endExam(); // clean up anything left from an earlier exam
  await setExam({ tabId, disabledExtensions: [], reported: [] });

  // 1) Block AI websites
  const sites = policy.bannedSites;
  const rules = [];
  // Opening the website in a tab shows blocked.html instead (one rule per website)
  for (let i = 0; i < sites.length; i++) {
    rules.push({
      id: SITE_RULE_START + i,
      priority: 2,
      action: { type: 'redirect', redirect: { extensionPath: `/blocked.html#${sites[i]}` } },
      condition: { requestDomains: [sites[i]], resourceTypes: ['main_frame'] },
    });
  }
  // The same websites inside other pages (frames, scripts, API calls) are simply blocked
  if (sites.length > 0) {
    rules.push({
      id: BLOCK_EMBEDDED_RULE_ID,
      priority: 2,
      action: { type: 'block' },
      condition: { requestDomains: sites, resourceTypes: ['sub_frame', 'xmlhttprequest', 'websocket', 'script'] },
    });
  }
  await chrome.declarativeNetRequest.updateDynamicRules({ addRules: rules });

  // AI websites that are already open in other tabs are replaced by the blocked page
  for (const tab of await chrome.tabs.query({})) {
    const host = siteOf(tab.url || '');
    if (tab.id !== tabId && host && isBannedSite(host, sites)) {
      await chrome.tabs.update(tab.id, { url: chrome.runtime.getURL(`blocked.html#${host}`) }).catch(() => {});
    }
  }

  // 2) Turn off AI extensions until the exam ends
  const words = policy.aiBrowserExtensionWords;
  const all = await chrome.management.getAll();
  const aiExtensions = all.filter((ext) => {
    if (ext.type !== 'extension' || !ext.enabled) return false;
    if (ext.id === chrome.runtime.id) return false; // not ExamGuard itself
    const name = ext.name.toLowerCase();
    return words.some((word) => name.includes(word)); // e.g. "ChatGPT Sidebar" contains "chatgpt"
  });

  const exam = await getExam();
  for (const ext of aiExtensions) {
    try {
      await chrome.management.setEnabled(ext.id, false);
      exam.disabledExtensions.push(ext.id);
      await setExam(exam);
      await report('ai_extension', `${ext.name} (turned off for the exam)`);
    } catch {
      await report('ai_extension', `${ext.name} (could not be turned off)`); // e.g. installed by the school
    }
  }
}

async function endExam() {
  const exam = await getExam();
  await removeSiteRules();
  if (exam) {
    for (const id of exam.disabledExtensions) {
      await chrome.management.setEnabled(id, true).catch(() => {}); // turn them back on
    }
  }
  await setExam(null);
}

// ---------- Messages from content.js and blocked.html ----------

chrome.runtime.onMessage.addListener((message, sender) => {
  (async () => {
    if (message.type === 'exam-start' || message.type === 'exam-end') {
      // Only the ExamGuard website may start or end exam mode
      const { frontendOrigin } = await getSettings();
      if (!sender.tab || sender.origin !== frontendOrigin) return;
      if (message.type === 'exam-start') await startExam(sender.tab.id);
      else await endExam();
    }

    if (message.type === 'blocked-site' && sender.id === chrome.runtime.id) {
      await report('ai_website', String(message.site).slice(0, 200));
    }
  })().catch((err) => console.log('ExamGuard:', err));
});

// Exam tab closed -> exam mode ends
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const exam = await getExam();
  if (exam && exam.tabId === tabId) await endExam();
});

// Setup on install, on browser start, and when the settings change
chrome.runtime.onInstalled.addListener(setHeaderRule);
chrome.runtime.onStartup.addListener(async () => {
  await setHeaderRule();
  await endExam(); // the browser was closed during an exam: put everything back
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.apiUrl || changes.frontendUrl)) setHeaderRule();
});
