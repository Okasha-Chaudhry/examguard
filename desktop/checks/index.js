// Runs every check once and gives back what was found:
// [{ type: 'blocked_app', detail: 'chatgpt', pids: [..] }, { type: 'vm_detected', detail: '...' }, ...]
// "type" is the violation type the server knows (see server/utils/constants.js).
const { listProcesses, findBanned } = require('./processes');
const { detectVm } = require('./vm');
const { findLocalLlms } = require('./localLlm');
const { findAiExtensions, isBuiltInAiOn, isVsCodeRunning } = require('./editorAi');

// The VM check is slow (about 10 seconds on Windows) and cannot change while the app is open,
// so it runs once and the answer is kept
let vmCheck = null;
function checkVmOnce() {
  if (!vmCheck) vmCheck = detectVm().catch(() => ({ isVm: false }));
  return vmCheck;
}

async function runChecks(policy, { screenCount = 1 } = {}) {
  const findings = [];
  const processes = await listProcesses().catch(() => []);

  for (const app of findBanned(processes, policy.bannedApps)) {
    findings.push({ type: 'blocked_app', detail: app.name, pids: app.pids });
  }

  for (const llm of await findLocalLlms(policy.localLlmPorts)) {
    const models = llm.models.slice(0, 3).join(', ') || 'no models';
    findings.push({ type: 'local_llm', detail: `${llm.server} on port ${llm.port} (${models})` });
  }

  const vm = await checkVmOnce();
  if (vm.isVm) findings.push({ type: 'vm_detected', detail: vm.detail });

  if (isVsCodeRunning(processes)) {
    for (const ext of await findAiExtensions(policy.aiEditorExtensions)) {
      findings.push({ type: 'ai_in_editor', detail: `VS Code extension ${ext}` });
    }
    if (await isBuiltInAiOn()) {
      findings.push({ type: 'ai_in_editor', detail: 'VS Code built-in AI is on (set "chat.disableAIFeatures": true)' });
    }
  }

  if (screenCount > 1) findings.push({ type: 'second_screen', detail: `${screenCount} screens connected` });

  return findings;
}

module.exports = { runChecks, checkVmOnce };
