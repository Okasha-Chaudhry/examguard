// Bridge between the exam web page and the desktop app.
// The page and the app talk with window.postMessage, the same way as with the Chrome extension,
// so the frontend needs only one piece of code for both (see client-bridge/examguard-client.js).
//
// Page -> app:  { examguard: 'page', type: 'ping' | 'exam-start' | 'exam-end', attemptId }
// App -> page:  { examguard: 'client', type: 'hello', client: 'desktop', version }
//               { examguard: 'client', type: 'violation', violationType, detail }
//               { examguard: 'client', type: 'precheck', problems: [{ type, detail }] }
const { ipcRenderer } = require('electron');

function toPage(message) {
  window.postMessage({ examguard: 'client', ...message }, window.location.origin);
}

async function sayHello() {
  const info = await ipcRenderer.invoke('examguard:info');
  toPage({ type: 'hello', client: info.client, version: info.version });
}

window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || event.data.examguard !== 'page') return;
  const { type, attemptId } = event.data;
  if (type === 'ping') sayHello();
  if (type === 'exam-start') ipcRenderer.send('examguard:exam-start', { attemptId });
  if (type === 'exam-end') ipcRenderer.send('examguard:exam-end');
});

ipcRenderer.on('examguard:violation', (event, v) => toPage({ type: 'violation', violationType: v.type, detail: v.detail }));
ipcRenderer.on('examguard:precheck', (event, problems) => toPage({ type: 'precheck', problems }));

window.addEventListener('DOMContentLoaded', sayHello);
