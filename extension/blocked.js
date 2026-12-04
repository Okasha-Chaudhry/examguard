// Shown instead of an AI website during the exam. Tells the background to report it.
const site = decodeURIComponent(location.hash.slice(1));
document.getElementById('site').textContent = site;
chrome.runtime.sendMessage({ type: 'blocked-site', site });
