// ExamGuard desktop app (Electron).
// Opens the ExamGuard website in a locked, full-screen window and checks the PC during the exam:
// banned apps (closed + reported), local AI models, virtual machine, AI in VS Code, second screen.
// Findings go to the exam page, which reports them to the server with the student's login.
const path = require('path');
const { app, BrowserWindow, dialog, ipcMain, screen, session } = require('electron');
const { runChecks, checkVmOnce } = require('./checks');
const { closeProcesses } = require('./checks/processes');
const config = require('./config.json');
const { version } = require('./package.json');

// The website and server links are set in config.json
// (EXAMGUARD_FRONTEND_URL / EXAMGUARD_API_URL override them, e.g. to test against a local copy)
const FRONTEND_URL = process.env.EXAMGUARD_FRONTEND_URL || config.frontendUrl;
const API_URL = (process.env.EXAMGUARD_API_URL || config.apiUrl).replace(/\/$/, ''); // without a "/" at the end
// Dev mode (npm run dev): normal window and DevTools, for building the frontend. Never use it in a real exam.
const DEV_MODE = process.argv.includes('--dev');

let win;
let policy = null;
let examActive = false;
let checkTimer = null;
let checking = false;
const reported = new Set(); // each finding is reported once per exam

// ---------- Settings from the server (ban lists) ----------

async function loadPolicy() {
  try {
    const res = await fetch(`${API_URL}/api/client/policy`, { signal: AbortSignal.timeout(5000) });
    policy = await res.json();
  } catch (err) {
    console.log('Could not load the policy from the server:', err.message);
  }
  return policy;
}

// ---------- Checks ----------

function sendToPage(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

async function checkNow() {
  if (checking || !policy) return;
  checking = true;
  try {
    const findings = await runChecks(policy, { screenCount: screen.getAllDisplays().length });

    if (!examActive) {
      // Before the exam: tell the page what must be fixed first (it can show a list to the student)
      sendToPage('examguard:precheck', findings.map(({ type, detail }) => ({ type, detail })));
      return;
    }

    for (const finding of findings) {
      if (finding.type === 'blocked_app' && policy.closeBannedApps) closeProcesses(finding.pids);

      const key = `${finding.type}:${finding.detail}`;
      if (reported.has(key)) continue;
      reported.add(key);
      sendToPage('examguard:violation', { type: finding.type, detail: finding.detail });
    }
  } catch (err) {
    console.log('Check failed:', err.message);
  } finally {
    checking = false;
  }
}

function startChecks() {
  clearInterval(checkTimer);
  const seconds = (policy && policy.checkEverySeconds) || 10;
  checkTimer = setInterval(checkNow, seconds * 1000);
  checkNow();
}

// ---------- Exam start / end (sent by the exam page through preload.js) ----------

ipcMain.on('examguard:exam-start', async () => {
  examActive = true;
  reported.clear();
  await loadPolicy(); // get the newest ban lists
  win.setKiosk(!DEV_MODE);
  win.setAlwaysOnTop(!DEV_MODE, 'screen-saver');
  startChecks();
});

ipcMain.on('examguard:exam-end', () => {
  examActive = false;
  win.setAlwaysOnTop(false);
  startChecks(); // keep showing the pre-check list
});

ipcMain.handle('examguard:info', () => ({ client: 'desktop', version }));

// ---------- The window ----------

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    kiosk: !DEV_MODE, // full screen, no taskbar, no title bar
    autoHideMenuBar: true,
    title: 'ExamGuard Secure',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#0b1020',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: DEV_MODE,
    },
  });
  win.setContentProtection(true); // screenshots and screen sharing show a black window

  const frontendOrigin = new URL(FRONTEND_URL).origin;

  // Stay on the ExamGuard website: no other sites, no pop-up windows
  win.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== frontendOrigin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Block keys that open DevTools (F12, Ctrl+Shift+I/J/C), view source (Ctrl+U), print (Ctrl+P) or save (Ctrl+S)
  win.webContents.on('before-input-event', (event, input) => {
    if (DEV_MODE) return;
    const key = input.key.toLowerCase();
    const ctrl = input.control || input.meta; // meta = Cmd key on Mac
    let blocked = false;
    if (key === 'f12') blocked = true;
    if (ctrl && input.shift && ['i', 'j', 'c'].includes(key)) blocked = true;
    if (ctrl && ['u', 'p', 's'].includes(key)) blocked = true;
    if (blocked) event.preventDefault();
  });

  // The window cannot be closed while an exam is running
  win.on('close', (event) => {
    if (!examActive) return;
    event.preventDefault();
    dialog.showMessageBox(win, {
      type: 'warning',
      message: 'Submit your exam before closing ExamGuard.',
    });
  });

  // Keep the exam window in front during the exam
  win.on('blur', () => {
    if (!examActive || DEV_MODE) return;
    setTimeout(() => {
      if (!win.isDestroyed()) win.focus();
    }, 200);
  });

  win.webContents.on('did-fail-load', (event, code, description, url, isMainFrame) => {
    // -3 = the load was stopped on purpose (e.g. a blocked link), not a network problem
    if (isMainFrame && code !== -3 && url && url.startsWith(frontendOrigin)) {
      win.loadFile(path.join(__dirname, 'offline.html'), { query: { url: FRONTEND_URL } });
    }
  });

  win.loadURL(FRONTEND_URL);
}

app.whenReady().then(async () => {
  // Tell the server that requests come from the desktop app. Some exams allow only this app.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['<all_urls>'] }, (details, callback) => {
    if (details.url.startsWith(`${API_URL}/`)) details.requestHeaders['X-ExamGuard-Client'] = `desktop/${version}`;
    callback({ requestHeaders: details.requestHeaders });
  });

  // A new monitor plugged in during the exam is checked at once
  screen.on('display-added', () => checkNow());

  checkVmOnce(); // slow, so start it early
  await loadPolicy();
  createWindow();
  startChecks();
});

app.on('window-all-closed', () => app.quit());
