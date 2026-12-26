// Points added to the risk score for each kind of violation (default values)
export const VIOLATION_WEIGHTS: Record<string, number> = {
  // Reported by the exam page in any browser (weights from the proposal, Table 6)
  tab_switch: 3, // Page Visibility: high
  window_blur: 2, // window lost focus: medium
  fullscreen_exit: 3, // left full screen: high
  copy_paste: 2, // copy, cut or paste: medium
  right_click: 1, // context menu: low
  devtools_shortcut: 2, // F12, Ctrl+Shift+I, Ctrl+U, Ctrl+P: medium
  camera_off: 3, // webcam stopped or blocked: high

  // Found by the server itself
  long_disconnect: 1, // the exam page was not connected for more than 60 seconds: low

  // Reported by the ExamGuard desktop app
  blocked_app: 5, // a banned app was open (it is closed by the app)
  local_llm: 5, // an AI model is running on the student's PC (Ollama, LM Studio ...)
  vm_detected: 8, // the exam is running inside a virtual machine
  ai_in_editor: 5, // VS Code with an AI extension or its built-in AI turned on
  second_screen: 3, // more than one monitor connected

  // Reported by the ExamGuard Chrome extension
  ai_website: 4, // tried to open an AI website (it is blocked)
  ai_extension: 4, // an AI browser extension is installed (it is turned off during the exam)
};

// Risk levels from the proposal: Low 0-5, Medium 6-14, High 15+
export const DEFAULT_MEDIUM_RISK_SCORE = 6;
export const DEFAULT_HIGH_RISK_SCORE = 15;

// The exam page reports these itself. The other types come from the desktop app, the extension or the server.
export const PAGE_VIOLATIONS = [
  'tab_switch', 'window_blur', 'fullscreen_exit', 'copy_paste', 'right_click', 'devtools_shortcut', 'camera_off',
];

// Seconds without contact before a "long_disconnect" violation is logged
export const LONG_DISCONNECT_SEC = 60;

// Webcam snapshots are deleted this many days after the results are published (privacy, proposal 9.1)
export const SNAPSHOT_RETENTION_DAYS = Number(process.env.SNAPSHOT_RETENTION_DAYS || 30);

// A student counts as "online" if the exam page contacted the server in the last 30 seconds.
// The page auto-saves every 5 seconds, so a live page is always inside this window.
export const PRESENCE_TIMEOUT_SEC = 30;

// Which program an exam must be taken in. Each one also allows the stronger ones after it.
export const CLIENT_KINDS = ['browser', 'extension', 'desktop'];

// ---- Default lists. The admin can change the app and website lists in the security policy. ----

// Program names (without .exe) the desktop app closes during an exam
export const DEFAULT_BANNED_APPS = [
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
export const DEFAULT_BANNED_SITES = [
  'chatgpt.com', 'chat.openai.com', 'openai.com', 'claude.ai', 'gemini.google.com', 'bard.google.com',
  'copilot.microsoft.com', 'perplexity.ai', 'chat.deepseek.com', 'deepseek.com', 'poe.com', 'you.com',
  'character.ai', 'huggingface.co', 'chat.mistral.ai', 'grok.com', 'x.ai', 'meta.ai', 'phind.com',
  'blackbox.ai', 'quillbot.com', 'chegg.com', 'brainly.com', 'coursehero.com', 'notebooklm.google.com',
  'aistudio.google.com', 'kimi.com', 'chat.qwen.ai',
];

// Start of VS Code extension folder names that add AI (e.g. github.copilot-chat-0.20.1)
export const AI_EDITOR_EXTENSIONS = [
  'github.copilot', 'codeium.', 'tabnine.', 'continue.', 'saoudrizwan.claude-dev', 'rooveterinaryinc.roo-cline',
  'sourcegraph.cody-ai', 'supermaven.', 'amazonwebservices.amazon-q-vscode', 'google.geminicodeassist',
  'anthropic.claude-code', 'openai.chatgpt', 'blackboxapp.', 'kilocode.', 'danielsanmedium.dscodegpt',
];

// Words in a browser extension's name that show it is an AI helper
export const AI_BROWSER_EXTENSION_WORDS = [
  'chatgpt', 'gpt', 'openai', 'claude', 'gemini', 'copilot', 'ai assistant', 'ai chat', 'monica', 'merlin',
  'sider', 'harpa', 'maxai', 'perplexity', 'deepseek', 'grammarly', 'quillbot', 'wiseone', 'glasp',
];

// Ports where local AI servers usually listen (Ollama, LM Studio, GPT4All, Jan, KoboldCpp, llama.cpp ...)
export const LOCAL_LLM_PORTS = [11434, 1234, 4891, 1337, 5001, 8080, 8000];

