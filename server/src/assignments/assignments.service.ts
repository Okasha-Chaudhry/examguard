// Assignments: teacher creates, student submits, AI grades, teacher approves the marks
import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { httpError } from '../common/http-error';
import { DatabaseService } from '../database/database.service';
import { gradeWithAI } from './ai-grader';

@Injectable()
export class AssignmentsService {
  constructor(private db: DatabaseService, private access: AccessService) {}

  // Get an assignment only if it belongs to this teacher's course
  private async getMyAssignment(user: any, assignmentId: any) {
    const assignment = await this.db.queryOne('SELECT * FROM assignments WHERE id = $1', [assignmentId]);
    if (!assignment) throw httpError(404, 'Assignment not found');
    await this.access.getMyCourse(user, assignment.courseId);
    return assignment;
  }

  // Get a submission only if it belongs to this teacher's assignment
  private async getTeacherSubmission(user: any, submissionId: any) {
    const submission = await this.db.queryOne('SELECT * FROM submissions WHERE id = $1', [submissionId]);
    if (!submission) throw httpError(404, 'Submission not found');
    const assignment = await this.getMyAssignment(user, submission.assignmentId);
    return { submission, assignment };
  }

  // Ask the AI for a score and save it. Errors are saved too, so the teacher can retry.
  // "submitted_at = $" and "status <> 'approved'": save only if the student did not re-submit
  // and the teacher did not approve while the AI was working.
  private async runAIGrading(submission: any, assignment: any) {
    try {
      const result = await gradeWithAI(assignment, submission.text);
      await this.db.query(
        `UPDATE submissions SET ai_score = $1, ai_reason = $2, ai_error = NULL, status = 'ai_graded'
         WHERE id = $3 AND submitted_at = $4 AND status <> 'approved'`,
        [result.score, result.reason, submission.id, submission.submittedAt],
      );
    } catch (err) {
      console.log('AI grading failed:', err.message);
      await this.db.query(
        `UPDATE submissions SET ai_error = $1
         WHERE id = $2 AND submitted_at = $3 AND status <> 'approved'`,
        [err.message, submission.id, submission.submittedAt],
      );
    }
    return this.db.queryOne('SELECT * FROM submissions WHERE id = $1', [submission.id]);
  }

  // ---------- Teacher ----------

  async createAssignment(user: any, body: any) {
    const { courseId, title, description, rubric, maxMarks, dueAt } = body;
    const course = await this.access.getMyCourse(user, courseId);
    const assignment = await this.db.queryOne(
      `INSERT INTO assignments (course_id, title, description, rubric, max_marks, due_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [course.id, title, description, rubric, maxMarks, dueAt],
    );
    await this.access.addAuditLog(user, `created assignment ${assignment.title}`);
    return assignment;
  }

  async updateAssignment(user: any, id: string, body: any) {
    const assignment = await this.getMyAssignment(user, id);
    const { title, description, rubric, maxMarks, dueAt } = body;
    // COALESCE keeps the old value when a field is not sent
    return this.db.queryOne(
      `UPDATE assignments SET title = COALESCE($1, title), description = COALESCE($2, description),
         rubric = COALESCE($3, rubric), max_marks = COALESCE($4, max_marks), due_at = COALESCE($5, due_at)
       WHERE id = $6 RETURNING *`,
      [title, description, rubric, maxMarks, dueAt, assignment.id],
    );
  }

  async deleteAssignment(user: any, id: string) {
    const assignment = await this.getMyAssignment(user, id);
    // Its submissions are deleted too (ON DELETE CASCADE in schema.sql)
    await this.db.query('DELETE FROM assignments WHERE id = $1', [assignment.id]);
    await this.access.addAuditLog(user, `deleted assignment ${assignment.title}`);
    return { message: 'Assignment deleted' };
  }

  async publishAssignment(user: any, id: string) {
    const assignment = await this.getMyAssignment(user, id);
    return this.db.queryOne('UPDATE assignments SET is_published = TRUE WHERE id = $1 RETURNING *', [assignment.id]);
  }

  // All submissions of one assignment, with the AI score and reason
  async getSubmissions(user: any, id: string) {
    const assignment = await this.getMyAssignment(user, id);
    const rows = await this.db.query(
      `SELECT s.*, u.name AS student_name, u.email AS student_email, u.roll_no AS student_roll_no
       FROM submissions s JOIN users u ON u.id = s.student_id
       WHERE s.assignment_id = $1 ORDER BY s.submitted_at`,
      [assignment.id],
    );
    // Put the student's details together in one "student" object
    for (const row of rows) {
      row.student = { id: row.studentId, name: row.studentName, email: row.studentEmail, rollNo: row.studentRollNo };
      delete row.studentName;
      delete row.studentEmail;
      delete row.studentRollNo;
    }
    return rows;
  }

  // Run the AI again on one submission (e.g. after an error or a rubric change)
  async aiGradeSubmission(user: any, id: string) {
    const { submission, assignment } = await this.getTeacherSubmission(user, id);
    if (submission.status === 'approved') throw httpError(409, 'Marks are already approved');
    return this.runAIGrading(submission, assignment);
  }

  // Teacher approves the marks: { score, feedback }. Leave score out to accept the AI score.
  async approveSubmission(user: any, id: string, body: any) {
    const { submission, assignment } = await this.getTeacherSubmission(user, id);

    const score = body.score !== undefined ? body.score : submission.aiScore;
    if (typeof score !== 'number' || score < 0 || score > assignment.maxMarks) {
      throw httpError(400, `Score must be a number between 0 and ${assignment.maxMarks}`);
    }
    const feedback = body.feedback !== undefined ? body.feedback : submission.aiReason;

    const saved = await this.db.queryOne(
      `UPDATE submissions SET final_score = $1, feedback = $2, status = 'approved', approved_by = $3, approved_at = now()
       WHERE id = $4 RETURNING *`,
      [score, feedback, user.id, submission.id],
    );

    // The audit log notes when the teacher changed the AI's score
    let logText = `approved submission ${submission.id} with ${score}`;
    if (submission.aiScore !== null && score !== submission.aiScore) logText += ` (AI gave ${submission.aiScore})`;
    await this.access.addAuditLog(user, logText);
    return saved;
  }

  // Students see their marks only after this, and only approved ones
  async publishResults(user: any, id: string) {
    const assignment = await this.getMyAssignment(user, id);
    const count = await this.db.queryOne(
      "SELECT COUNT(*)::int AS not_approved FROM submissions WHERE assignment_id = $1 AND status <> 'approved'",
      [assignment.id],
    );
    const notApproved = count.notApproved;
    if (notApproved > 0) throw httpError(409, `${notApproved} submission(s) still need your approval`);

    return this.db.queryOne('UPDATE assignments SET results_published = TRUE WHERE id = $1 RETURNING *', [assignment.id]);
  }

  // ---------- Both ----------

  // Teacher: assignments of own courses. Student: published assignments of joined courses.
  async getAssignments(user: any, courseIdParam: any) {
    const courseId = courseIdParam || null; // null = all courses

    if (user.role === 'student') {
      // The rubric is for the teacher and the AI only, so it is not selected here
      return this.db.query(
        `SELECT a.id, a.course_id, a.title, a.description, a.max_marks, a.due_at, a.results_published
         FROM assignments a JOIN enrollments e ON e.course_id = a.course_id
         WHERE e.user_id = $1 AND a.is_published = TRUE AND ($2::int IS NULL OR a.course_id = $2)
         ORDER BY a.due_at`,
        [user.id, courseId],
      );
    }

    if (courseId) await this.access.getMyCourse(user, courseId); // teacher must own this course
    return this.db.query(
      `SELECT a.* FROM assignments a JOIN courses c ON c.id = a.course_id
       WHERE ($1::text = 'admin' OR c.teacher_id = $2) AND ($3::int IS NULL OR a.course_id = $3)
       ORDER BY a.due_at`,
      [user.role, user.id, courseId],
    );
  }

  // ---------- Student ----------

  // Submit or re-submit before the due date: { text }
  async submitAssignment(user: any, id: string, body: any) {
    const assignment = await this.db.queryOne('SELECT * FROM assignments WHERE id = $1', [id]);
    if (!assignment || !assignment.isPublished) throw httpError(404, 'Assignment not found');
    if (!(await this.access.isEnrolled(user.id, assignment.courseId))) throw httpError(403, 'You are not in this course');
    if (new Date() > assignment.dueAt) throw httpError(403, 'The due date has passed');

    const text = String(body.text || '').trim();
    if (!text) throw httpError(400, 'Answer text is required');

    // Insert, or replace the old answer. The WHERE stops a change after the teacher approved it.
    const submission = await this.db.queryOne(
      `INSERT INTO submissions (assignment_id, student_id, text) VALUES ($1, $2, $3)
       ON CONFLICT (assignment_id, student_id) DO UPDATE
         SET text = EXCLUDED.text, submitted_at = now(), status = 'submitted',
             ai_score = NULL, ai_reason = NULL, ai_error = NULL
         WHERE submissions.status <> 'approved'
       RETURNING *`,
      [assignment.id, user.id, text],
    );
    if (!submission) throw httpError(409, 'This submission is already graded');

    // AI grades in the background, the student does not wait for it
    this.runAIGrading(submission, assignment).catch((err) => console.log(err));

    return { message: 'Assignment submitted', submittedAt: submission.submittedAt };
  }

  // Student's own submission. Marks appear only after the teacher approves and publishes.
  async getMySubmission(user: any, id: string) {
    const assignment = await this.db.queryOne('SELECT * FROM assignments WHERE id = $1', [id]);
    if (!assignment) throw httpError(404, 'Assignment not found');
    const submission = await this.db.queryOne(
      'SELECT * FROM submissions WHERE assignment_id = $1 AND student_id = $2',
      [assignment.id, user.id],
    );
    if (!submission) return null;

    const showMarks = assignment.resultsPublished && submission.status === 'approved';
    return {
      text: submission.text,
      submittedAt: submission.submittedAt,
      graded: showMarks,
      score: showMarks ? submission.finalScore : undefined,
      maxMarks: assignment.maxMarks,
      feedback: showMarks ? submission.feedback : undefined,
    };
  }
}
