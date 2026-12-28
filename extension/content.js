// Runs on every page, but only answers ExamGuard messages.
// Bridge between the exam page and the extension, the same messages as the desktop app:
// Page -> extension:  { examguard: 'page', type: 'ping' | 'exam-start' | 'exam-end', attemptId }
// Extension -> page:  { examguard: 'client', type: 'hello', client: 'extension', version }
//                     { examguard: 'client', type: 'violation', violationType, detail }

function toPage(message) {
  window.postMessage({ examguard: 'client', ...message }, window.location.origin);
}

function sayHello() {
  toPage({ type: 'hello', client: 'extension', version: chrome.runtime.getManifest().version });
}

window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || event.data.examguard !== 'page') return;
  const { type, attemptId, apiUrl } = event.data;
  if (type === 'ping') sayHello();
  if (type === 'exam-start' || type === 'exam-end') chrome.runtime.sendMessage({ type, attemptId, apiUrl });
});

// Findings from the background go to the page
chrome.runtime.onMessage.addListener((message) => {
  if (message.examguard === 'client') toPage(message);
});
