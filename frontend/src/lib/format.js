// Small formatting helpers

export function formatDate(value) {
  if (!value) return '-';
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatTime(value) {
  if (!value) return '-';
  return new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// seconds -> "01:05:09" or "05:09"
export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

// "2026-12-10T09:00:00Z" -> value for <input type="datetime-local"> in local time
export function toLocalInput(value) {
  if (!value) return '';
  const d = new Date(value);
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function initials(name = '') {
  return name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

export function percent(score, max) {
  if (!max) return 0;
  return Math.round((score / max) * 1000) / 10;
}

export function grade(pct) {
  if (pct >= 85) return 'A';
  if (pct >= 80) return 'A-';
  if (pct >= 75) return 'B+';
  if (pct >= 70) return 'B';
  if (pct >= 65) return 'B-';
  if (pct >= 60) return 'C+';
  if (pct >= 55) return 'C';
  if (pct >= 50) return 'D';
  return 'F';
}

export const VIOLATION_LABELS = {
  tab_switch: 'Tab switch',
  window_blur: 'Window lost focus',
  fullscreen_exit: 'Exited full-screen',
  copy_paste: 'Copy / paste blocked',
  right_click: 'Right-click blocked',
  devtools_shortcut: 'DevTools / print shortcut',
  camera_off: 'Webcam off or blocked',
  long_disconnect: 'Long disconnect',
  blocked_app: 'Banned app open',
  local_llm: 'Local AI model running',
  vm_detected: 'Virtual machine',
  ai_in_editor: 'AI in code editor',
  second_screen: 'Second screen',
  ai_website: 'AI website blocked',
  ai_extension: 'AI browser extension',
};

export const SUBMIT_REASONS = {
  manual: 'Submitted by student',
  time_expired: 'Time over (auto-submitted)',
  violation_limit: 'Violation limit (auto-submitted)',
  teacher: 'Submitted by teacher',
  exam_closed: 'Exam closed',
};

export const CLIENT_LABELS = { browser: 'Web (any browser)', extension: 'Chrome extension', desktop: 'Lab lockdown app' };
