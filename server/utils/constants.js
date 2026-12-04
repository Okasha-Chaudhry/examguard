// Points added to the risk score for each kind of violation (default values)
const VIOLATION_WEIGHTS = {
  // Reported by the exam page in any browser
  tab_switch: 5,
  window_blur: 3,
  fullscreen_exit: 5,
  copy_paste: 4,
  right_click: 1,
  camera_off: 8,

  // Reported by the ExamGuard desktop app
  blocked_app: 10, // a banned app was open (it is closed by the app)
  local_llm: 10, // an AI model is running on the student's PC (Ollama, LM Studio ...)
  vm_detected: 15, // the exam is running inside a virtual machine
  ai_in_editor: 10, // VS Code with an AI extension or its built-in AI turned on
  second_screen: 6, // more than one monitor connected

  // Reported by the ExamGuard Chrome extension
  ai_website: 8, // tried to open an AI website (it is blocked)
  ai_extension: 8, // an AI browser extension is installed (it is turned off during the exam)
};

// A student counts as "online" if the exam page contacted the server in the last 30 seconds.
// The page auto-saves every 5 seconds, so a live page is always inside this window.
const PRESENCE_TIMEOUT_SEC = 30;

// Which program an exam must be taken in. Each one also allows the stronger ones after it.
const CLIENT_KINDS = ['browser', 'extension', 'desktop'];

// ---- Default lists. The admin can change the app and website lists in the security policy. ----

// Program names (without .exe) the desktop app closes during an exam
const DEFAULT_BANNED_APPS = [
  // AI chat apps
  'chatgpt', 'claude', 'copilot', 'perplexity', 'gemini',
  // Local AI models
  'ollama', 'ollama app', 'lm studio', 'lmstudio', 'gpt4all', 'jan', 'koboldcpp', 'llama-server', 'msty',
  // AI code editors
  'cursor', 'windsurf', 'zed',
  // Remote control and screen sharing
  'anydesk', 'teamviewer', 'rustdesk', 'parsec', 'obs64', 'obs',
  // Chat apps
  'discord', 'whatsapp', 'telegram', 'slack', 'skype', 'zoom',
];

// Websites the Chrome extension blocks during an exam (subdomains are blocked too)
const DEFAULT_BANNED_SITES = [
  'chatgpt.com', 'chat.openai.com', 'openai.com', 'claude.ai', 'gemini.google.com', 'bard.google.com',
  'copilot.microsoft.com', 'perplexity.ai', 'chat.deepseek.com', 'deepseek.com', 'poe.com', 'you.com',
  'character.ai', 'huggingface.co', 'chat.mistral.ai', 'grok.com', 'x.ai', 'meta.ai', 'phind.com',
  'blackbox.ai', 'quillbot.com', 'chegg.com', 'brainly.com', 'coursehero.com', 'notebooklm.google.com',
  'aistudio.google.com', 'kimi.com', 'chat.qwen.ai',
];

// Start of VS Code extension folder names that add AI (e.g. github.copilot-chat-0.20.1)
const AI_EDITOR_EXTENSIONS = [
  'github.copilot', 'codeium.', 'tabnine.', 'continue.', 'saoudrizwan.claude-dev', 'rooveterinaryinc.roo-cline',
  'sourcegraph.cody-ai', 'supermaven.', 'amazonwebservices.amazon-q-vscode', 'google.geminicodeassist',
  'anthropic.claude-code', 'openai.chatgpt', 'blackboxapp.', 'kilocode.', 'danielsanmedium.dscodegpt',
];

// Words in a browser extension's name that show it is an AI helper
const AI_BROWSER_EXTENSION_WORDS = [
  'chatgpt', 'gpt', 'openai', 'claude', 'gemini', 'copilot', 'ai assistant', 'ai chat', 'monica', 'merlin',
  'sider', 'harpa', 'maxai', 'perplexity', 'deepseek', 'grammarly', 'quillbot', 'wiseone', 'glasp',
];

// Ports where local AI servers usually listen (Ollama, LM Studio, GPT4All, Jan, KoboldCpp, llama.cpp ...)
const LOCAL_LLM_PORTS = [11434, 1234, 4891, 1337, 5001, 8080, 8000];

module.exports = {
  VIOLATION_WEIGHTS, PRESENCE_TIMEOUT_SEC, CLIENT_KINDS,
  DEFAULT_BANNED_APPS, DEFAULT_BANNED_SITES, AI_EDITOR_EXTENSIONS, AI_BROWSER_EXTENSION_WORDS, LOCAL_LLM_PORTS,
};
