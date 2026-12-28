// ExamGuard Chrome extension (background).
// - Always: adds the header "X-ExamGuard-Client: extension/1.0.0" to requests to the ExamGuard API,
//   so exams that require the extension can be started.
// - During an exam: blocks AI websites, turns off AI extensions, and reports both to the exam page.
//   After the exam (or when the exam tab is closed) everything is put back.

const VERSION = chrome.runtime.getManifest().version;
// Works with the live ExamGuard site out of the box (Render + Vercel) and with a local copy.
// A link saved in the options page is used as well.
const DEFAULTS = { apiUrl: 'https://examguard-server-ir7x.onrender.com', frontendUrl: 'https://examguard-web-qbn4.onrender.com' };
const KNOWN_APIS = ['https://examguard-server-ir7x.onrender.com', 'http://localhost:5000'];
const KNOWN_FRONTENDS = ['https://examguard-web-qbn4.onrender.com', 'https://examguard-lime.vercel.app', 'http://localhost:5173'];
const HEADER_RULE_ID = 1;
const HEADER_RULE_MAX = 9; // header rules use ids 1, 3..9 (2 is the embedded-site block rule)
const BLOCK_EMBEDDED_RULE_ID = 2;
const SITE_RULE_START = 100; // one redirect rule per banned website: 100, 101, ...

async function getSettings() {
  const saved = await chrome.storage.local.get(['apiUrl', 'frontendUrl']);
  const apiUrl = (saved.apiUrl || DEFAULTS.apiUrl).replace(/\/$/, '');
  const apiUrls = [...new Set([apiUrl, ...KNOWN_APIS])];
  const frontendOrigins = [...new Set([...(saved.frontendUrl ? [new URL(saved.frontendUrl).origin] : []), ...KNOWN_FRONTENDS])];
  return { apiUrl, apiUrls, frontendOrigins };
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

function headerRuleIds() {
  const ids = [HEADER_RULE_ID];
  for (let id = 3; id <= HEADER_RULE_MAX; id++) ids.push(id);
  return ids;
}

// One header rule per ExamGuard server, so exams that require the extension can be started
async function setHeaderRule() {
  const { apiUrls } = await getSettings();
  const ids = headerRuleIds();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: ids,
    addRules: apiUrls.slice(0, ids.length).map((url, i) => ({
      id: ids[i],
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'X-ExamGuard-Client', operation: 'set', value: `extension/${VERSION}` }],
      },
      condition: { urlFilter: `|${url}/`, resourceTypes: ['xmlhttprequest', 'main_frame', 'sub_frame', 'websocket', 'other'] },
    })),
  });
}

// The banned lists come from the first ExamGuard server that answers
async function loadPolicy(preferredApi) {
  const { apiUrls } = await getSettings();
  const urls = preferredApi ? [preferredApi, ...apiUrls.filter((u) => u !== preferredApi)] : apiUrls;
  for (const url of urls) {
    try {
      const res = await fetch(`${url}/api/client/policy`);
      if (res.ok) return await res.json();
    } catch (err) {
      console.log('ExamGuard: could not load the policy from', url, err);
    }
  }
  return { bannedSites: [], aiBrowserExtensionWords: [] };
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
  const keep = headerRuleIds();
  const ids = rules.map((r) => r.id).filter((id) => !keep.includes(id));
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

async function startExam(tabId, apiUrl) {
  const { apiUrls } = await getSettings();
  // The exam page says which server it uses; only known ExamGuard servers are trusted
  const preferred = apiUrl && apiUrls.includes(apiUrl) ? apiUrl : null;
  const policy = await loadPolicy(preferred);
  policy.bannedSites = policy.bannedSites || [];
  policy.aiBrowserExtensionWords = policy.aiBrowserExtensionWords || [];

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
      const { frontendOrigins } = await getSettings();
      if (!sender.tab || !frontendOrigins.includes(sender.origin)) return;
      if (message.type === 'exam-start') await startExam(sender.tab.id, message.apiUrl);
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
