const { Course, Exam, Attempt } = require('../models');
const { ApiError, findOr404 } = require('../shared/utils');

const isOwner = (user, course) => user.role === 'admin' || String(course.teacherId) === String(user._id);

async function ownedCourse(user, courseId) {
  const course = await findOr404(Course, courseId);
  if (!isOwner(user, course)) throw new ApiError(403, 'This is not your course');
  return course;
}

async function ownedExam(user, examId) {
  const exam = await findOr404(Exam, examId);
  await ownedCourse(user, exam.courseId);
  return exam;
}

// Attempt plus exam, for the teacher who owns the exam
async function teacherAttempt(user, attemptId) {
  const attempt = await findOr404(Attempt, attemptId);
  const exam = await ownedExam(user, attempt.examId);
  return { attempt, exam };
}

// Attempt that belongs to the logged-in student
async function studentAttempt(user, attemptId) {
  const attempt = await findOr404(Attempt, attemptId);
  if (String(attempt.studentId) !== String(user._id)) throw new ApiError(404, 'Attempt not found');
  return attempt;
}

module.exports = { ownedCourse, ownedExam, teacherAttempt, studentAttempt };
