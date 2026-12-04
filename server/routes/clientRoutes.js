// Settings for the ExamGuard desktop app and Chrome extension.
// Public on purpose: the apps download it before anyone logs in, and the lists are not secret.
const router = require('express').Router();
const { getPolicy } = require('../utils/helpers');
const { AI_EDITOR_EXTENSIONS, AI_BROWSER_EXTENSION_WORDS, LOCAL_LLM_PORTS } = require('../utils/constants');

router.get('/client/policy', async (req, res) => {
  const policy = await getPolicy();
  res.json({
    bannedApps: policy.bannedApps,
    bannedSites: policy.bannedSites,
    closeBannedApps: policy.closeBannedApps,
    aiEditorExtensions: AI_EDITOR_EXTENSIONS,
    aiBrowserExtensionWords: AI_BROWSER_EXTENSION_WORDS,
    localLlmPorts: LOCAL_LLM_PORTS,
    checkEverySeconds: 10,
  });
});

module.exports = router;
