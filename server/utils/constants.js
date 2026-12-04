// Points added to the risk score for each kind of violation (default values)
const VIOLATION_WEIGHTS = {
  tab_switch: 5,
  window_blur: 3,
  fullscreen_exit: 5,
  copy_paste: 4,
  right_click: 1,
  camera_off: 8,
};

// A student counts as "online" if the exam page contacted the server in the last 30 seconds.
// The page auto-saves every 5 seconds, so a live page is always inside this window.
const PRESENCE_TIMEOUT_SEC = 30;

module.exports = { VIOLATION_WEIGHTS, PRESENCE_TIMEOUT_SEC };
