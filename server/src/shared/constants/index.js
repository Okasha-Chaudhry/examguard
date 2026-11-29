const ROLES = { ADMIN: 'admin', TEACHER: 'teacher', STUDENT: 'student' };
const QUESTION_TYPES = ['mcq', 'true_false', 'short_answer'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];

// Weights live on the server only: "the browser reports, the server decides"
const VIOLATION_WEIGHTS = {
  tab_switch: 5,
  window_blur: 3,
  fullscreen_exit: 5,
  copy_paste: 4,
  right_click: 1,
  camera_off: 8,
};

const riskLevel = (score) => (score >= 25 ? 'high' : score >= 10 ? 'medium' : 'low');

module.exports = { ROLES, QUESTION_TYPES, DIFFICULTIES, VIOLATION_WEIGHTS, riskLevel };
