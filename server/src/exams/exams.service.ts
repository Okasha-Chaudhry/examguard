// US-04 exam builder, US-09 live monitor
import { Injectable } from '@nestjs/common';
import { AccessService, isOnline } from '../common/access.service';
import { CLIENT_KINDS } from '../common/constants';
import { httpError } from '../common/http-error';
import { PaperService } from '../common/paper.service';
import { getRiskLevel, PolicyService } from '../common/policy.service';
import { DatabaseService } from '../database/database.service';

const EXAM_FIELDS = [
  'title', 'bankId', 'durationMin', 'opensAt', 'closesAt', 'maxViolations', 'distribution', 'attendanceRequired',
  'requiredClient',
];

@Injectable()
export class ExamsService {
  constructor(
    private db: DatabaseService,
    private access: AccessService,
    private policies: PolicyService,
    private papers: PaperService,
  ) {}

  // Check every field before saving. Gives back a clean copy of the exam.
  private async checkExam(exam: any) {
    if (!exam.title) throw httpError(400, 'title is required');
    if (!Number.isInteger(exam.durationMin) || exam.durationMin < 1) throw httpError(400, 'durationMin must be a whole number of at least 1');
    if (!Number.isInteger(exam.maxViolations) || exam.maxViolations < 1) throw httpError(400, 'maxViolations must be a whole number of at least 1');
    if (typeof exam.attendanceRequired !== 'boolean') throw httpError(400, 'attendanceRequired must be true or false');
    if (!CLIENT_KINDS.includes(exam.requiredClient)) throw httpError(400, 'requiredClient must be browser, extension or desktop');

    const opensAt = new Date(exam.opensAt);
    const closesAt = new Date(exam.closesAt);
    if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) throw httpError(400, 'opensAt and closesAt must be dates');
    if (closesAt <= opensAt) throw httpError(400, 'closesAt must be after opensAt');

    // Each rule: { topic?, difficulty?, type?, count }
    if (!Array.isArray(exam.distribution) || exam.distribution.length === 0) throw httpError(400, 'distribution is required');
    const distribution = exam.distribution.map((rule: any) => {
      if (!Number.isInteger(rule.count) || rule.count < 1) throw httpError(400, 'Every rule needs a count of at least 1');
      return {
        topic: rule.topic ? String(rule.topic).trim().toLowerCase() : undefined,
        difficulty: rule.difficulty || undefined,
        type: rule.type || undefined,
        count: rule.count,
      };
    });

    const bank = await this.db.queryOne('SELECT * FROM question_banks WHERE id = $1', [exam.bankId]);
    if (!bank || bank.courseId !== exam.courseId) throw httpError(400, 'Choose a question bank of this course');

    return { ...exam, opensAt, closesAt, distribution };
  }

  async createExam(user: any, body: any) {
    const course = await this.access.getMyCourse(user, body.courseId);
    const policy = await this.policies.getPolicy();

    let exam: any = {
      courseId: course.id, maxViolations: policy.defaultMaxViolations, attendanceRequired: false, requiredClient: 'browser',
    };
    for (const field of EXAM_FIELDS) {
      if (body[field] !== undefined) exam[field] = body[field];
    }
    exam = await this.checkExam(exam);

    const saved = await this.db.queryOne(
      `INSERT INTO exams (course_id, bank_id, title, duration_min, opens_at, closes_at, max_violations, distribution,
         attendance_required, required_client)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [exam.courseId, exam.bankId, exam.title, exam.durationMin, exam.opensAt, exam.closesAt,
        exam.maxViolations, JSON.stringify(exam.distribution), exam.attendanceRequired, exam.requiredClient],
    );
    await this.access.addAuditLog(user, `created exam ${saved.title}`);
    return saved;
  }

  async updateExam(user: any, id: string, body: any) {
    let exam = await this.access.getMyExam(user, id);
    const started = await this.db.queryOne('SELECT id FROM attempts WHERE exam_id = $1 LIMIT 1', [exam.id]);

    // After students started, only attendance and the closing time can change (e.g. keep the exam open longer)
    if (started) {
      const changed = EXAM_FIELDS.filter((field) => body[field] !== undefined);
      if (changed.some((field) => !['attendanceRequired', 'closesAt'].includes(field))) {
        throw httpError(409, 'Students have already started this exam. Only attendanceRequired and closesAt can be changed.');
      }
    }

    for (const field of EXAM_FIELDS) {
      if (body[field] !== undefined) exam[field] = body[field];
    }
    exam = await this.checkExam(exam);
    if (exam.isPublished) await this.papers.generatePaper(exam); // make sure enough questions exist

    return this.db.queryOne(
      `UPDATE exams SET bank_id = $1, title = $2, duration_min = $3, opens_at = $4, closes_at = $5,
         max_violations = $6, distribution = $7, attendance_required = $8, required_client = $9
       WHERE id = $10 RETURNING *`,
      [exam.bankId, exam.title, exam.durationMin, exam.opensAt, exam.closesAt,
        exam.maxViolations, JSON.stringify(exam.distribution), exam.attendanceRequired, exam.requiredClient, exam.id],
    );
  }

  // Only an exam nobody has started can be deleted
  async deleteExam(user: any, id: string) {
    const exam = await this.access.getMyExam(user, id);
    const started = await this.db.queryOne('SELECT id FROM attempts WHERE exam_id = $1 LIMIT 1', [exam.id]);
    if (started) throw httpError(409, 'Students have already started this exam');

    await this.db.query('DELETE FROM exams WHERE id = $1', [exam.id]);
    await this.access.addAuditLog(user, `deleted exam ${exam.title}`);
    return { message: 'Exam deleted' };
  }

  // Students can only see an exam after it is published
  async publishExam(user: any, id: string) {
    const exam = await this.access.getMyExam(user, id);
    await this.papers.generatePaper(exam); // gives an error if the bank does not have enough questions
    const saved = await this.db.queryOne('UPDATE exams SET is_published = TRUE WHERE id = $1 RETURNING *', [exam.id]);
    await this.access.addAuditLog(user, `published exam ${exam.title}`);
    return saved;
  }

  async getExams(user: any, courseId: any) {
    if (user.role !== 'student') {
      const course = await this.access.getMyCourse(user, courseId);
      return this.db.query('SELECT * FROM exams WHERE course_id = $1 ORDER BY opens_at', [course.id]);
    }

    // Student: published exams of the joined courses
    return this.db.query(
      `SELECT e.id, e.title, e.course_id, e.duration_min, e.opens_at, e.closes_at, e.max_violations,
         e.attendance_required, e.required_client
       FROM exams e JOIN enrollments en ON en.course_id = e.course_id
       WHERE en.user_id = $1 AND e.is_published = TRUE
       ORDER BY e.opens_at`,
      [user.id],
    );
  }

  // Current state of every student. Later changes arrive through Socket.io
  async getMonitor(user: any, id: string) {
    const exam = await this.access.getMyExam(user, id);
    const policy = await this.policies.getPolicy();
    const attempts = await this.db.query(
      `SELECT a.*, u.name AS student_name, u.roll_no AS student_roll_no,
         (p.student_id IS NOT NULL) AS marked_present
       FROM attempts a JOIN users u ON u.id = a.student_id
       LEFT JOIN exam_attendance p ON p.exam_id = a.exam_id AND p.student_id = a.student_id
       WHERE a.exam_id = $1 ORDER BY u.roll_no`,
      [exam.id],
    );

    const students = attempts.map((attempt) => ({
      attemptId: attempt.id,
      student: { id: attempt.studentId, name: attempt.studentName, rollNo: attempt.studentRollNo },
      status: attempt.status, // in_progress, blocked or submitted
      blockReason: attempt.blockReason,
      online: attempt.status !== 'submitted' && isOnline(attempt), // exam page is open right now
      lastSeenAt: attempt.lastSeenAt,
      markedPresent: attempt.markedPresent,
      client: attempt.client, // browser, extension or desktop
      endsAt: attempt.endsAt,
      currentQuestion: attempt.currentQuestion,
      violationCount: attempt.violationCount,
      riskScore: attempt.riskScore,
      riskLevel: attempt.riskOverride || getRiskLevel(attempt.riskScore, policy),
    }));
    return { exam: exam.title, attendanceRequired: exam.attendanceRequired, requiredClient: exam.requiredClient, students };
  }

  async publishResults(user: any, id: string) {
    const exam = await this.access.getMyExam(user, id);
    const pending = await this.db.queryOne('SELECT id FROM attempts WHERE exam_id = $1 AND grading_complete = FALSE LIMIT 1', [exam.id]);
    if (pending) throw httpError(409, 'Some attempts are still running or not fully graded');

    const saved = await this.db.queryOne('UPDATE exams SET results_published = TRUE WHERE id = $1 RETURNING *', [exam.id]);
    await this.access.addAuditLog(user, `published results of ${exam.title}`);
    return saved;
  }
}
