// Assignments: teacher creates, student submits, AI grades, teacher approves the marks
const { query, queryOne } = require('../config/db');
const { gradeWithAI } = require('../services/aiGrader');
const { httpError, getMyCourse, isEnrolled, addAuditLog } = require('../utils/helpers');

// Get an assignment only if it belongs to this teacher's course
async function getMyAssignment(user, assignmentId) {
  const assignment = await queryOne('SELECT * FROM assignments WHERE id = $1', [assignmentId]);
  if (!assignment) throw httpError(404, 'Assignment not found');
  await getMyCourse(user, assignment.courseId);
  return assignment;
}

// Get a submission only if it belongs to this teacher's assignment
async function getTeacherSubmission(user, submissionId) {
  const submission = await queryOne('SELECT * FROM submissions WHERE id = $1', [submissionId]);
  if (!submission) throw httpError(404, 'Submission not found');
  const assignment = await getMyAssignment(user, submission.assignmentId);
  return { submission, assignment };
}

// Ask the AI for a score and save it. Errors are saved too, so the teacher can retry.
async function runAIGrading(submission, assignment) {
  let sql;
  let params;
  try {
    const { score, reason } = await gradeWithAI(assignment, submission.text);
    sql = "UPDATE submissions SET ai_score = $1, ai_reason = $2, ai_error = NULL, status = 'ai_graded'";
    params = [score, reason];
  } catch (err) {
    console.log('AI grading failed:', err.message);
    sql = 'UPDATE submissions SET ai_error = $1';
    params = [err.message];
  }

  // Save only if the student did not re-submit and the teacher did not approve while the AI was working
  const n = params.length;
  const saved = await queryOne(
    `${sql} WHERE id = $${n + 1} AND submitted_at = $${n + 2} AND status <> 'approved' RETURNING *`,
    [...params, submission.id, submission.submittedAt],
  );
  return saved || queryOne('SELECT * FROM submissions WHERE id = $1', [submission.id]);
}

// ---------- Teacher ----------

async function createAssignment(req, res) {
  const { courseId, title, description, rubric, maxMarks, dueAt } = req.body;
  const course = await getMyCourse(req.user, courseId);
  const assignment = await queryOne(
    `INSERT INTO assignments (course_id, title, description, rubric, max_marks, due_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [course.id, title, description, rubric, maxMarks, dueAt],
  );
  await addAuditLog(req.user, `created assignment ${assignment.title}`);
  res.status(201).json(assignment);
}

async function updateAssignment(req, res) {
  const assignment = await getMyAssignment(req.user, req.params.id);
  const { title, description, rubric, maxMarks, dueAt } = req.body;
  // COALESCE keeps the old value when a field is not sent
  const updated = await queryOne(
    `UPDATE assignments SET title = COALESCE($1, title), description = COALESCE($2, description),
       rubric = COALESCE($3, rubric), max_marks = COALESCE($4, max_marks), due_at = COALESCE($5, due_at)
     WHERE id = $6 RETURNING *`,
    [title, description, rubric, maxMarks, dueAt, assignment.id],
  );
  res.json(updated);
}

async function deleteAssignment(req, res) {
  const assignment = await getMyAssignment(req.user, req.params.id);
  // Its submissions are deleted too (ON DELETE CASCADE in schema.sql)
  await query('DELETE FROM assignments WHERE id = $1', [assignment.id]);
  await addAuditLog(req.user, `deleted assignment ${assignment.title}`);
  res.json({ message: 'Assignment deleted' });
}

async function publishAssignment(req, res) {
  const assignment = await getMyAssignment(req.user, req.params.id);
  res.json(await queryOne('UPDATE assignments SET is_published = TRUE WHERE id = $1 RETURNING *', [assignment.id]));
}

// All submissions of one assignment, with the AI score and reason
async function getSubmissions(req, res) {
  const assignment = await getMyAssignment(req.user, req.params.id);
  const rows = await query(
    `SELECT s.*, u.name AS student_name, u.email AS student_email, u.roll_no AS student_roll_no
     FROM submissions s JOIN users u ON u.id = s.student_id
     WHERE s.assignment_id = $1 ORDER BY s.submitted_at`,
    [assignment.id],
  );
  const submissions = rows.map(({ studentName, studentEmail, studentRollNo, ...submission }) => ({
    ...submission,
    student: { id: submission.studentId, name: studentName, email: studentEmail, rollNo: studentRollNo },
  }));
  res.json(submissions);
}

// Run the AI again on one submission (e.g. after an error or a rubric change)
async function aiGradeSubmission(req, res) {
  const { submission, assignment } = await getTeacherSubmission(req.user, req.params.id);
  if (submission.status === 'approved') throw httpError(409, 'Marks are already approved');
  res.json(await runAIGrading(submission, assignment));
}

// Teacher approves the marks: { score, feedback }. Leave score out to accept the AI score.
async function approveSubmission(req, res) {
  const { submission, assignment } = await getTeacherSubmission(req.user, req.params.id);

  const score = req.body.score !== undefined ? req.body.score : submission.aiScore;
  if (typeof score !== 'number' || score < 0 || score > assignment.maxMarks) {
    throw httpError(400, `Score must be a number between 0 and ${assignment.maxMarks}`);
  }
  const feedback = req.body.feedback !== undefined ? req.body.feedback : submission.aiReason;

  const saved = await queryOne(
    `UPDATE submissions SET final_score = $1, feedback = $2, status = 'approved', approved_by = $3, approved_at = now()
     WHERE id = $4 RETURNING *`,
    [score, feedback, req.user.id, submission.id],
  );

  const changed = submission.aiScore !== null && score !== submission.aiScore;
  await addAuditLog(req.user, `approved submission ${submission.id} with ${score}${changed ? ` (AI gave ${submission.aiScore})` : ''}`);
  res.json(saved);
}

// Students see their marks only after this, and only approved ones
async function publishResults(req, res) {
  const assignment = await getMyAssignment(req.user, req.params.id);
  const { notApproved } = await queryOne(
    "SELECT COUNT(*)::int AS not_approved FROM submissions WHERE assignment_id = $1 AND status <> 'approved'",
    [assignment.id],
  );
  if (notApproved > 0) throw httpError(409, `${notApproved} submission(s) still need your approval`);

  res.json(await queryOne('UPDATE assignments SET results_published = TRUE WHERE id = $1 RETURNING *', [assignment.id]));
}

// ---------- Both ----------

// Teacher: assignments of own courses. Student: published assignments of joined courses.
async function getAssignments(req, res) {
  const courseId = req.query.courseId || null; // null = all courses

  if (req.user.role === 'student') {
    // The rubric is for the teacher and the AI only, so it is not selected here
    const assignments = await query(
      `SELECT a.id, a.course_id, a.title, a.description, a.max_marks, a.due_at, a.results_published
       FROM assignments a JOIN enrollments e ON e.course_id = a.course_id
       WHERE e.user_id = $1 AND a.is_published = TRUE AND ($2::int IS NULL OR a.course_id = $2)
       ORDER BY a.due_at`,
      [req.user.id, courseId],
    );
    return res.json(assignments);
  }

  if (courseId) await getMyCourse(req.user, courseId); // teacher must own this course
  const assignments = await query(
    `SELECT a.* FROM assignments a JOIN courses c ON c.id = a.course_id
     WHERE ($1::text = 'admin' OR c.teacher_id = $2) AND ($3::int IS NULL OR a.course_id = $3)
     ORDER BY a.due_at`,
    [req.user.role, req.user.id, courseId],
  );
  res.json(assignments);
}

// ---------- Student ----------

// Submit or re-submit before the due date: { text }
async function submitAssignment(req, res) {
  const assignment = await queryOne('SELECT * FROM assignments WHERE id = $1', [req.params.id]);
  if (!assignment || !assignment.isPublished) throw httpError(404, 'Assignment not found');
  if (!(await isEnrolled(req.user.id, assignment.courseId))) throw httpError(403, 'You are not in this course');
  if (new Date() > assignment.dueAt) throw httpError(403, 'The due date has passed');

  const text = String(req.body.text || '').trim();
  if (!text) throw httpError(400, 'Answer text is required');

  // Insert, or replace the old answer. The WHERE stops a change after the teacher approved it.
  const submission = await queryOne(
    `INSERT INTO submissions (assignment_id, student_id, text) VALUES ($1, $2, $3)
     ON CONFLICT (assignment_id, student_id) DO UPDATE
       SET text = EXCLUDED.text, submitted_at = now(), status = 'submitted',
           ai_score = NULL, ai_reason = NULL, ai_error = NULL
       WHERE submissions.status <> 'approved'
     RETURNING *`,
    [assignment.id, req.user.id, text],
  );
  if (!submission) throw httpError(409, 'This submission is already graded');

  // AI grades in the background, the student does not wait for it
  runAIGrading(submission, assignment).catch((err) => console.log(err));

  res.status(201).json({ message: 'Assignment submitted', submittedAt: submission.submittedAt });
}

// Student's own submission. Marks appear only after the teacher approves and publishes.
async function getMySubmission(req, res) {
  const assignment = await queryOne('SELECT * FROM assignments WHERE id = $1', [req.params.id]);
  if (!assignment) throw httpError(404, 'Assignment not found');
  const submission = await queryOne(
    'SELECT * FROM submissions WHERE assignment_id = $1 AND student_id = $2',
    [assignment.id, req.user.id],
  );
  if (!submission) return res.json(null);

  const showMarks = assignment.resultsPublished && submission.status === 'approved';
  res.json({
    text: submission.text,
    submittedAt: submission.submittedAt,
    graded: showMarks,
    score: showMarks ? submission.finalScore : undefined,
    maxMarks: assignment.maxMarks,
    feedback: showMarks ? submission.feedback : undefined,
  });
}

module.exports = {
  createAssignment, updateAssignment, deleteAssignment, publishAssignment,
  getSubmissions, aiGradeSubmission, approveSubmission, publishResults,
  getAssignments, submitAssignment, getMySubmission,
};
