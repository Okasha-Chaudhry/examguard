// AI in VS Code: AI extensions (Copilot, Codeium, Cline ...) and VS Code's own built-in AI chat
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const EXTENSION_FOLDERS = ['.vscode/extensions', '.vscode-insiders/extensions', '.vscode-oss/extensions'];

// Installed AI extensions, e.g. ["github.copilot-chat-0.20.1"]
async function findAiExtensions(aiExtensionPrefixes) {
  const found = [];
  for (const folder of EXTENSION_FOLDERS) {
    const names = await fs.readdir(path.join(os.homedir(), folder)).catch(() => []);
    for (const name of names) {
      if (aiExtensionPrefixes.some((prefix) => name.toLowerCase().startsWith(prefix))) found.push(name);
    }
  }
  return found;
}

function settingsFile() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || '', 'Code', 'User', 'settings.json');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Code', 'User', 'settings.json');
  return path.join(os.homedir(), '.config', 'Code', 'User', 'settings.json');
}

// New VS Code versions have AI chat built in. It is off only with "chat.disableAIFeatures": true
async function isBuiltInAiOn() {
  const settings = await fs.readFile(settingsFile(), 'utf8').catch(() => '');
  return !/"chat\.disableAIFeatures"\s*:\s*true/.test(settings);
}

// Is VS Code open right now? (Code.exe on Windows, "Visual Studio Code.app" on Mac)
function isVsCodeRunning(processes) {
  return processes.some((p) => p.name === 'code' || p.name === 'code - insiders' || p.path.includes('visual studio code'));
}

module.exports = { findAiExtensions, isBuiltInAiOn, isVsCodeRunning };
