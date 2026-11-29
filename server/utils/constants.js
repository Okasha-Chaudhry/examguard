// Points added to the risk score for each kind of violation (default values)
const VIOLATION_WEIGHTS = {
  tab_switch: 5,
  window_blur: 3,
  fullscreen_exit: 5,
  copy_paste: 4,
  right_click: 1,
  camera_off: 8,
};

module.exports = { VIOLATION_WEIGHTS };
