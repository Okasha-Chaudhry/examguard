const { Exam, Attempt, Answer, Enrollment, Violation, Snapshot } = require('../models');
const { ApiError, findOr404 } = require('../shared/utils');
const { studentAttempt } = require('../services/access');
const { generatePaper } = require('../services/paperGen');
const { submitAttempt } = require('../services/gradingEngine');
const { recordViolation } = require('../services/violationEngine');
const { storeSnapshot } = require('../services/storage');
const realtime = require('../services/realtime');

const remaining = (a) => (a.status === 'in_progress' ? Math.max(0, Math.round((a.endsAt - Date.now()) / 1000)) : 0);

// Student view of an attempt: correct answers are never included (NFR-02)
async function studentView(attempt) {
  const exam = await Exam.findById(attempt.examId);
  const answers = await Answer.find({ attemptId: attempt._id }).lean();
  return {
    attemptId: attempt._id,
    exam: { id: exam._id, title: exam.title, maxViolations: exam.maxViolations, requireWebcam: exam.requireWebcam },
    status: attempt.status,
    startedAt: attempt.startedAt,
    endsAt: attempt.endsAt,
    serverTime: new Date(),
    remainingSeconds: remaining(attempt),
    currentQuestion: attempt.currentQuestion,
    violationCount: attempt.violationCount,
    questions: attempt.status === 'in_progress'
      ? attempt.paper.map((q) => ({ questionId: q.questionId, type: q.type, text: q.text, options: q.options, marks: q.marks }))
      : [],
    answers: answers.map((a) => ({ questionId: a.questionId, response: a.response, savedAt: a.savedAt })),
  };
}

// Loads the student's attempt and closes it if the server clock says time is up
async function liveAttempt(req, id = req.params.id) {
  const attempt = await studentAttempt(req.user, id);
  if (attempt.status !== 'in_progress') throw new ApiError(409, 'Attempt has already been submitted');
  if (Date.now() >= attempt.endsAt.getTime()) {
    await submitAttempt(attempt._id, 'time_expired');
    throw new ApiError(409, 'Time is over; the attempt was submitted automatically');
  }
  return attempt;
}

// Start a new attempt, or resume the existing one (US-05, US-06)
exports.start = async (req, res) => {
  const exam = await findOr404(Exam, req.params.examId);
  const enrolled = await Enrollment.exists({ userId: req.user._id, courseId: exam.courseId });
  if (!exam.isPublished || !enrolled) throw new ApiError(404, 'Exam not found');

  const key = { examId: exam._id, studentId: req.user._id };
  let attempt = await Attempt.findOne(key);
  let status = 200;

  if (!attempt) {
    const now = new Date();
    if (now < exam.opensAt) throw new ApiError(403, 'This exam is not open yet');
    if (now >= exam.closesAt) throw new ApiError(403, 'This exam is closed');
    const paper = await generatePaper(exam);
    try {
      attempt = await Attempt.create({
        ...key,
        paper,
        startedAt: now,
        endsAt: new Date(Math.min(now.getTime() + exam.durationMin * 60000, exam.closesAt.getTime())),
        maxScore: paper.reduce((sum, q) => sum + q.marks, 0),
      });
      status = 201;
      realtime.toExam(exam._id, 'attempt:status', {
        attemptId: String(attempt._id), studentId: String(req.user._id), status: 'active',
      });
    } catch (err) {
      if (err.code !== 11000) throw err; // double click: the unique index kept only one attempt
      attempt = await Attempt.findOne(key);
    }
  }

  if (attempt.status === 'in_progress' && Date.now() >= attempt.endsAt.getTime()) {
    attempt = await submitAttempt(attempt._id, 'time_expired');
  }
  res.status(status).json(await studentView(attempt));
};

exports.get = async (req, res) => res.json(await studentView(await studentAttempt(req.user, req.params.id)));

// Called by the client every 5 seconds
exports.autosave = async (req, res) => {
  const attempt = await liveAttempt(req);
  const { answers = [], currentQuestion } = req.body || {};
  if (!Array.isArray(answers) || answers.length > attempt.paper.length) throw new ApiError(400, 'answers must be a list');

  const allowed = new Set(attempt.paper.map((q) => String(q.questionId)));
  const savedAt = new Date();
  const ops = answers.map((a) => {
    if (!a || !allowed.has(String(a.questionId))) throw new ApiError(400, 'Answer refers to a question not in your paper');
    if (typeof a.response !== 'string' || a.response.length > 5000) throw new ApiError(400, 'response must be text (max 5000)');
    return {
      updateOne: {
        filter: { attemptId: attempt._id, questionId: a.questionId },
        update: { $set: { response: a.response, savedAt } },
        upsert: true,
      },
    };
  });
  // The client resends answers every 5 seconds, so write only the ones that actually changed
  const stored = await Answer.find({ attemptId: attempt._id }).select('questionId response').lean();
  const current = new Map(stored.map((a) => [String(a.questionId), a.response]));
  const changed = ops.filter(({ updateOne: { filter, update } }) =>
    current.get(String(filter.questionId)) !== update.$set.response);
  if (changed.length) await Answer.bulkWrite(changed);

  if (Number.isInteger(currentQuestion) && currentQuestion >= 0 && currentQuestion < attempt.paper.length
      && currentQuestion !== attempt.currentQuestion) {
    await Attempt.updateOne({ _id: attempt._id }, { currentQuestion });
    realtime.toExam(attempt.examId, 'attempt:progress', {
      attemptId: String(attempt._id), studentId: String(req.user._id), currentQuestion,
    });
  }
  res.json({ savedAt, remainingSeconds: remaining(attempt), serverTime: new Date() });
};

exports.submit = async (req, res) => {
  const attempt = await liveAttempt(req);
  const done = await submitAttempt(attempt._id, 'manual');
  res.json({
    attemptId: done._id,
    status: done.status,
    objectiveScore: done.objectiveScore,
    maxScore: done.maxScore,
    gradingComplete: done.gradingComplete,
  });
};

exports.violation = async (req, res) => {
  const attempt = await liveAttempt(req, req.params.id || req.body?.attemptId);
  res.status(201).json(await recordViolation(attempt, req.body?.type));
};

// Periodic or violation-triggered webcam capture (US-08)
exports.snapshot = async (req, res) => {
  const attempt = await studentAttempt(req.user, req.params.id);
  // A violation snapshot may arrive just after that violation auto-submitted the attempt
  const justClosed = attempt.submittedAt && Date.now() - attempt.submittedAt.getTime() < 15000;
  if (attempt.status !== 'in_progress' && !justClosed) throw new ApiError(409, 'Attempt has already been submitted');

  let violationId;
  if (req.body?.violationId) {
    const violation = await findOr404(Violation, req.body.violationId);
    if (String(violation.attemptId) !== String(attempt._id)) throw new ApiError(404, 'Violation not found');
    violationId = violation._id;
  }
  const stored = await storeSnapshot(req.body?.image);
  const snapshot = new Snapshot({ attemptId: attempt._id, violationId, ...stored });
  if (stored.localFile) snapshot.imageUrl = `/api/snapshots/${snapshot._id}/image`;
  await snapshot.save();

  const payload = {
    snapshotId: String(snapshot._id), attemptId: String(attempt._id),
    imageUrl: snapshot.imageUrl, capturedAt: snapshot.capturedAt,
  };
  realtime.toExam(attempt.examId, 'snapshot', payload);
  res.status(201).json(payload);
};
