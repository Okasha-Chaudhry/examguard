// Application blocker: finds banned programs that are running, and can close them
const path = require('path');
const { run } = require('./run');

// Every running program: [{ pid, name, path }]. name is lowercase, without ".exe"
async function listProcesses() {
  if (process.platform === 'win32') {
    // tasklist prints lines like: "chrome.exe","1234","Console","1","120,000 K"
    const out = await run('tasklist', ['/fo', 'csv', '/nh']);
    const list = [];
    for (const line of out.split(/\r?\n/)) {
      const match = /^"([^"]+)","(\d+)"/.exec(line);
      if (match) list.push({ pid: Number(match[2]), name: cleanName(match[1]), path: match[1].toLowerCase() });
    }
    return list;
  }

  // macOS and Linux: "1234 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT"
  const out = await run('ps', ['-axo', 'pid=,comm=']);
  const list = [];
  for (const line of out.split('\n')) {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line);
    if (match) list.push({ pid: Number(match[1]), name: cleanName(path.basename(match[2])), path: match[2].toLowerCase() });
  }
  return list;
}

function cleanName(name) {
  return name.toLowerCase().replace(/\.exe$/, '').trim();
}

// "ollama" bans "ollama" and "ollama app", but not "ollamax"
function isBanned(name, bannedApps) {
  return bannedApps.some((banned) => name === banned || name.startsWith(`${banned} `));
}

// Banned programs that are running, grouped by name: [{ name, pids: [..] }]
function findBanned(processes, bannedApps) {
  const found = new Map();
  for (const proc of processes) {
    if (proc.pid === process.pid || !isBanned(proc.name, bannedApps)) continue;
    if (!found.has(proc.name)) found.set(proc.name, { name: proc.name, pids: [] });
    found.get(proc.name).pids.push(proc.pid);
  }
  return [...found.values()];
}

// Close programs by their process ids. Gives back how many could be closed.
function closeProcesses(pids) {
  let closed = 0;
  for (const pid of pids) {
    try {
      process.kill(pid); // on Windows this ends the program
      closed++;
    } catch {
      // already closed, or needs admin rights (it is still reported to the teacher)
    }
  }
  return closed;
}

module.exports = { listProcesses, findBanned, closeProcesses, isBanned };
