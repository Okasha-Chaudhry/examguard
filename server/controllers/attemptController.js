// US-05 to US-08: everything a student does during an exam
const Exam = require('../models/Exam');
const Attempt = require('../models/Attempt');
const Answer = require('../models/Answer');
const Enrollment = require('../models/Enrollment');
const Violation = require('../models/Violation');
const Snapshot = require('../models/Snapshot');
const cloudinary = require('../config/cloudinary');
const generatePaper = require('../services/paperGenerator');
const { submitAttempt } = require('../services/grading');
const recordViolation = require('../services/violation');
const { sendToTeacher } = require('../socket');
const { httpError } = require('../utils/helpers');

// Get an attempt only if it belongs to the logged in student
async function getOwnAttempt(user, attemptId) {
  const attempt = await Attempt.findById(attemptId);
  if (!attempt || String(attempt.studentId) !== String(user._id)) throw httpError(404, 'Attempt not found');
  return attempt;
}

// Same, but the exam must still be running according to the server clock
async function getRunningAttempt(user, attemptId) {
  const attempt = await getOwnAttempt(user, attemptId);
  if (attempt.status === 'submitted') throw httpError(409, 'This attempt is already submitted');

  if (new Date() >= attempt.endsAt) {
    await submitAttempt(attempt._id, 'time_expired');
    throw httpError(409, 'Time is over, your exam was submitted');
  }
  return attempt;
}

function secondsLeft(attempt) {
  if (attempt.status === 'submitted') return 0;
  return Math.max(0, Math.round((attempt.endsAt - new Date()) / 1000));
}

// What the student is allowed to see. correctAnswer is NOT included
async function studentView(attempt) {
  const answers = await Answer.find({ attemptId: attempt._id });
  return {
    attemptId: attempt._id,
    status: attempt.status,
    startedAt: attempt.startedAt,
    endsAt: attempt.endsAt,
    secondsLeft: secondsLeft(attempt),
    questions: attempt.paper.map((q) => ({
      questionId: q.questionId, type: q.type, text: q.text, options: q.options, marks: q.marks,
    })),
    answers: answers.map((a) => ({ questionId: a.questionId, response: a.response })),
  };
}

// Start the exam. If it was already started, give back the same paper and saved answers (resume)
async function startExam(req, res) {
  const exam = await Exam.findById(req.params.id);
  if (!exam || !exam.isPublished) throw httpError(404, 'Exam not found');
  const enrolled = await Enrollment.findOne({ userId: req.user._id, courseId: exam.courseId });
  if (!enrolled) throw httpError(403, 'You are not in this course');

  let attempt = await Attempt.findOne({ examId: exam._id, studentId: req.user._id });
  if (!attempt) {
    const now = new Date();
    if (now < exam.opensAt) throw httpError(403, 'Exam is not open yet');
    if (now >= exam.closesAt) throw httpError(403, 'Exam is closed');

    // End time = start + duration, but never after the closing time
    let endsAt = new Date(now.getTime() + exam.durationMin * 60 * 1000);
    if (endsAt > exam.closesAt) endsAt = exam.closesAt;

    const paper = await generatePaper(exam);
    attempt = await Attempt.create({ examId: exam._id, studentId: req.user._id, paper, startedAt: now, endsAt });
    sendToTeacher(exam._id, 'attempt:status', { attemptId: attempt._id, status: 'active' });
  } else if (attempt.status === 'in_progress' && new Date() >= attempt.endsAt) {
    attempt = await submitAttempt(attempt._id, 'time_expired');
  }
  res.json(await studentView(attempt));
}

async function getAttempt(req, res) {
  const attempt = await getOwnAttempt(req.user, req.params.id);
  res.json(await studentView(attempt));
}

// The frontend calls this every 5 seconds
async function autoSave(req, res) {
  const attempt = await getRunningAttempt(req.user, req.params.id);
  const { answers = [], currentQuestion } = req.body;
  if (!Array.isArray(answers)) throw httpError(400, 'answers must be a list');
  const paperIds = attempt.paper.map((q) => String(q.questionId));

  // Read what is already saved, so that only changed answers are written
  const saved = await Answer.find({ attemptId: attempt._id });

  for (const answer of answers) {
    if (!paperIds.includes(String(answer.questionId))) throw httpError(400, 'Question is not in your paper');

    const old = saved.find((s) => String(s.questionId) === String(answer.questionId));
    if (old && old.response === answer.response) continue;

    // upsert: update the answer, or create it if it does not exist
    await Answer.updateOne(
      { attemptId: attempt._id, questionId: answer.questionId },
      { response: String(answer.response) },
      { upsert: true },
    );
  }

  if (currentQuestion !== undefined && currentQuestion !== attempt.currentQuestion) {
    attempt.currentQuestion = currentQuestion;
    await Attempt.updateOne({ _id: attempt._id }, { currentQuestion });
    sendToTeacher(attempt.examId, 'attempt:progress', { attemptId: attempt._id, currentQuestion });
  }
  res.json({ message: 'Saved', secondsLeft: secondsLeft(attempt) });
}

async function submitExam(req, res) {
  const attempt = await getRunningAttempt(req.user, req.params.id);
  const result = await submitAttempt(attempt._id, 'manual');
  res.json({ message: 'Exam submitted', objectiveScore: result.objectiveScore });
}

// The browser only reports the type. The server decides the weight
async function reportViolation(req, res) {
  const attempt = await getRunningAttempt(req.user, req.body.attemptId);
  const result = await recordViolation(attempt, req.body.type);
  res.status(201).json(result);
}

// Webcam picture sent as a base64 data URL
async function uploadSnapshot(req, res) {
  const attempt = await getOwnAttempt(req.user, req.params.id);
  if (attempt.status === 'submitted') throw httpError(409, 'This attempt is already submitted');

  const { image, violationId } = req.body;
  if (!image || !/^data:image\/(jpeg|png);base64,/.test(image)) throw httpError(400, 'Send a JPEG or PNG image');

  if (violationId) {
    const violation = await Violation.findOne({ _id: violationId, attemptId: attempt._id });
    if (!violation) throw httpError(404, 'Violation not found');
  }

  const uploaded = await cloudinary.uploader.upload(image, { folder: 'examguard' });
  const snapshot = await Snapshot.create({ attemptId: attempt._id, violationId, imageUrl: uploaded.secure_url });
  sendToTeacher(attempt.examId, 'snapshot', { attemptId: attempt._id, imageUrl: snapshot.imageUrl });
  res.status(201).json(snapshot);
}

module.exports = { startExam, getAttempt, autoSave, submitExam, reportViolation, uploadSnapshot };
