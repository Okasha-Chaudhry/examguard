const ROLES = { ADMIN: 'admin', TEACHER: 'teacher', STUDENT: 'student' };
const QUESTION_TYPES = ['mcq', 'true_false', 'short_answer'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];

// Default policy; an admin can change it through /api/admin/security-policy.
// Weights live on the server only: "the browser reports, the server decides"
const VIOLATION_WEIGHTS = {
  tab_switch: 5,
  window_blur: 3,
  fullscreen_exit: 5,
  copy_paste: 4,
  right_click: 1,
  camera_off: 8,
};

const RISK_THRESHOLDS = { medium: 10, high: 25 };
const DEFAULT_MAX_VIOLATIONS = 5;

const riskLevel = (score, t = RISK_THRESHOLDS) => (score >= t.high ? 'high' : score >= t.medium ? 'medium' : 'low');

module.exports = { ROLES, QUESTION_TYPES, DIFFICULTIES, VIOLATION_WEIGHTS, RISK_THRESHOLDS, DEFAULT_MAX_VIOLATIONS, riskLevel };
