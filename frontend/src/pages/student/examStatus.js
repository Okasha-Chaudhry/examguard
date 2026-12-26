// What a student can do with an exam right now
export function examStatus(exam, now = new Date()) {
  if (exam.attemptStatus === 'submitted') return { key: 'submitted', label: 'Submitted', color: 'blue' };
  if (exam.attemptStatus === 'in_progress' || exam.attemptStatus === 'blocked') {
    return { key: 'continue', label: exam.attemptStatus === 'blocked' ? 'Paused' : 'In progress', color: 'amber', action: 'Continue exam' };
  }
  if (now < new Date(exam.opensAt)) return { key: 'upcoming', label: 'Upcoming', color: 'purple' };
  if (now >= new Date(exam.closesAt)) return { key: 'closed', label: 'Missed / closed', color: 'gray' };
  return { key: 'open', label: 'Open now', color: 'green', action: 'Start exam' };
}
