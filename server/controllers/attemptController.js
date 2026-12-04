// US-05 to US-08: everything a student does during an exam
const { query, queryOne } = require('../config/db');
const cloudinary = require('../config/cloudinary');
const generatePaper = require('../services/paperGenerator');
const { submitAttempt } = require('../services/grading');
const recordViolation = require('../services/violation');
const { sendToTeacher } = require('../socket');
const {
  httpError, isEnrolled, isMarkedPresent, isOnline, markSeen, getClientKind, clientAllowed,
} = require('../utils/helpers');

const CLIENT_NAMES = { extension: 'the ExamGuard Chrome extension', desktop: 'the ExamGuard desktop app' };

// Some exams must be taken in the ExamGuard desktop app or with the Chrome extension
function checkClient(req, requiredClient) {
  if (!clientAllowed(requiredClient, getClientKind(req))) {
    throw httpError(403, `This exam must be taken in ${CLIENT_NAMES[requiredClient]}`);
  }
}

async function checkClientForAttempt(req, attempt) {
  const exam = await queryOne('SELECT required_client FROM exams WHERE id = $1', [attempt.examId]);
  checkClient(req, exam.requiredClient);
}

// Get an attempt only if it belongs to the logged in student
async function getOwnAttempt(user, attemptId) {
  const attempt = await queryOne('SELECT * FROM attempts WHERE id = $1 AND student_id = $2', [attemptId, user.id]);
  if (!attempt) throw httpError(404, 'Attempt not found');
  return attempt;
}

// Same, but the exam must still be running according to the server clock
async function getRunningAttempt(user, attemptId) {
  const attempt = await getOwnAttempt(user, attemptId);
  if (attempt.status === 'submitted') throw httpError(409, 'This attempt is already submitted');
  // 423 = "Locked": nothing can be saved or submitted while the teacher has paused the exam
  if (attempt.status === 'blocked') throw httpError(423, 'Your exam is paused by your teacher');

  if (new Date() >= attempt.endsAt) {
    await submitAttempt(attempt.id, 'time_expired');
    throw httpError(409, 'Time is over, your exam was submitted');
  }
  return attempt;
}

function secondsLeft(attempt) {
  if (attempt.status === 'submitted') return 0;
  // While blocked the clock is stopped at the moment of blocking
  const now = attempt.status === 'blocked' ? attempt.blockedAt : new Date();
  return Math.max(0, Math.round((attempt.endsAt - now) / 1000));
}

// What the student is allowed to see. correctAnswer is NOT included
async function studentView(attempt) {
  const answers = await query('SELECT question_id, response FROM answers WHERE attempt_id = $1', [attempt.id]);
  return {
    attemptId: attempt.id,
    status: attempt.status,
    startedAt: attempt.startedAt,
    endsAt: attempt.endsAt,
    secondsLeft: secondsLeft(attempt),
    blockReason: attempt.status === 'blocked' ? attempt.blockReason : undefined,
    questions: attempt.paper.map((q) => ({
      questionId: q.questionId, type: q.type, text: q.text, options: q.options, marks: q.marks,
    })),
    answers,
  };
}

// Start the exam. If it was already started, give back the same paper and saved answers (resume)
async function startExam(req, res) {
  const exam = await queryOne('SELECT * FROM exams WHERE id = $1', [req.params.id]);
  if (!exam || !exam.isPublished) throw httpError(404, 'Exam not found');
  if (!(await isEnrolled(req.user.id, exam.courseId))) throw httpError(403, 'You are not in this course');
  checkClient(req, exam.requiredClient);

  let attempt = await queryOne('SELECT * FROM attempts WHERE exam_id = $1 AND student_id = $2', [exam.id, req.user.id]);
  if (!attempt) {
    const now = new Date();
    if (now < exam.opensAt) throw httpError(403, 'Exam is not open yet');
    if (now >= exam.closesAt) throw httpError(403, 'Exam is closed');
    if (exam.attendanceRequired && !(await isMarkedPresent(exam.id, req.user.id))) {
      throw httpError(403, 'Your teacher has not marked you present for this exam');
    }

    // End time = start + duration, but never after the closing time
    let endsAt = new Date(now.getTime() + exam.durationMin * 60 * 1000);
    if (endsAt > exam.closesAt) endsAt = exam.closesAt;

    const paper = await generatePaper(exam);
    // ON CONFLICT: if the student double-clicked "Start", the second request gets the first attempt
    attempt = await queryOne(
      `INSERT INTO attempts (exam_id, student_id, paper, started_at, ends_at, client)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (exam_id, student_id) DO NOTHING RETURNING *`,
      [exam.id, req.user.id, JSON.stringify(paper), now, endsAt, getClientKind(req)],
    );
    if (attempt) sendToTeacher(exam.id, 'attempt:status', { attemptId: attempt.id, status: 'active' });
    else attempt = await queryOne('SELECT * FROM attempts WHERE exam_id = $1 AND student_id = $2', [exam.id, req.user.id]);
  } else if (attempt.status === 'in_progress' && new Date() >= attempt.endsAt) {
    attempt = await submitAttempt(attempt.id, 'time_expired');
  }
  if (attempt.status !== 'submitted') await markSeen(attempt.id);
  res.json(await studentView(attempt));
}

async function getAttempt(req, res) {
  const attempt = await getOwnAttempt(req.user, req.params.id);
  if (attempt.status !== 'submitted') await markSeen(attempt.id);
  res.json(await studentView(attempt));
}

// The frontend calls this every 5 seconds
async function autoSave(req, res) {
  const attempt = await getRunningAttempt(req.user, req.params.id);
  await checkClientForAttempt(req, attempt);
  await markSeen(attempt.id); // auto-save every 5 seconds also shows the page is live
  const { answers = [], currentQuestion } = req.body;
  if (!Array.isArray(answers)) throw httpError(400, 'answers must be a list');
  const paperIds = attempt.paper.map((q) => String(q.questionId));

  // Read what is already saved, so that only changed answers are written
  const saved = await query('SELECT question_id, response FROM answers WHERE attempt_id = $1', [attempt.id]);

  for (const answer of answers) {
    if (!paperIds.includes(String(answer.questionId))) throw httpError(400, 'Question is not in your paper');

    const response = String(answer.response ?? '');
    const old = saved.find((s) => String(s.questionId) === String(answer.questionId));
    if (old && old.response === response) continue;

    // "upsert": insert the answer, or update it if this question already has one
    await query(
      `INSERT INTO answers (attempt_id, question_id, response) VALUES ($1, $2, $3)
       ON CONFLICT (attempt_id, question_id) DO UPDATE SET response = EXCLUDED.response, updated_at = now()`,
      [attempt.id, answer.questionId, response],
    );
  }

  if (currentQuestion !== undefined && currentQuestion !== attempt.currentQuestion) {
    await query('UPDATE attempts SET current_question = $1 WHERE id = $2', [currentQuestion, attempt.id]);
    sendToTeacher(attempt.examId, 'attempt:progress', { attemptId: attempt.id, currentQuestion });
  }
  res.json({ message: 'Saved', secondsLeft: secondsLeft(attempt) });
}

async function submitExam(req, res) {
  const attempt = await getRunningAttempt(req.user, req.params.id);
  await checkClientForAttempt(req, attempt);

  // Only a student who is present can submit (teacher's attendance + live exam page)
  const exam = await queryOne('SELECT attendance_required FROM exams WHERE id = $1', [attempt.examId]);
  if (exam.attendanceRequired && !(await isMarkedPresent(attempt.examId, req.user.id))) {
    throw httpError(403, 'Your teacher has not marked you present for this exam');
  }
  if (!isOnline(attempt)) {
    throw httpError(403, 'Your exam page is not connected. Keep the exam page open and try again.');
  }

  const result = await submitAttempt(attempt.id, 'manual');
  res.json({ message: 'Exam submitted', objectiveScore: result.objectiveScore });
}

// The page only reports the type (and a detail such as "ChatGPT.exe"). The server decides the weight
async function reportViolation(req, res) {
  const attempt = await getRunningAttempt(req.user, req.body.attemptId);
  await markSeen(attempt.id);
  const detail = req.body.detail ? String(req.body.detail).slice(0, 300) : null;
  const result = await recordViolation(attempt, req.body.type, detail);
  res.status(201).json(result);
}

// Webcam picture sent as a base64 data URL
async function uploadSnapshot(req, res) {
  const attempt = await getOwnAttempt(req.user, req.params.id);
  if (attempt.status === 'submitted') throw httpError(409, 'This attempt is already submitted');
  await markSeen(attempt.id);

  const { image, violationId } = req.body;
  if (!image || !/^data:image\/(jpeg|png);base64,/.test(image)) throw httpError(400, 'Send a JPEG or PNG image');

  if (violationId) {
    const violation = await queryOne('SELECT id FROM violations WHERE id = $1 AND attempt_id = $2', [violationId, attempt.id]);
    if (!violation) throw httpError(404, 'Violation not found');
  }

  const uploaded = await cloudinary.uploader.upload(image, { folder: 'examguard' });
  const snapshot = await queryOne(
    'INSERT INTO snapshots (attempt_id, violation_id, image_url) VALUES ($1, $2, $3) RETURNING *',
    [attempt.id, violationId || null, uploaded.secure_url],
  );
  sendToTeacher(attempt.examId, 'snapshot', { attemptId: attempt.id, imageUrl: snapshot.imageUrl });
  res.status(201).json(snapshot);
}

module.exports = { startExam, getAttempt, autoSave, submitExam, reportViolation, uploadSnapshot };
