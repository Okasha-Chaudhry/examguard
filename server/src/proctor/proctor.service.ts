// Teacher controls during an exam: block / resume a student, submit for them, and attendance
import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { EventsGateway } from '../common/events.gateway';
import { GradingService } from '../common/grading.service';
import { httpError } from '../common/http-error';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ProctorService {
  constructor(
    private db: DatabaseService,
    private access: AccessService,
    private grading: GradingService,
    private events: EventsGateway,
  ) {}

  // ---------- Block / resume ----------

  // Pause one student's exam: { reason }. Their timer stops until resumed.
  async blockAttempt(user: any, id: string, body: any) {
    const { attempt } = await this.access.getTeacherAttempt(user, id);
    const reason = String(body.reason || '').trim() || 'Paused by your teacher';

    const blocked = await this.db.queryOne(
      `UPDATE attempts SET status = 'blocked', blocked_at = now(), block_reason = $1
       WHERE id = $2 AND status = 'in_progress' AND ends_at > now() RETURNING *`,
      [reason, attempt.id],
    );
    if (!blocked) throw httpError(409, 'Only a running exam can be blocked');

    this.events.sendToStudent(attempt.id, 'attempt:blocked', { reason });
    this.events.sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'blocked', reason });
    await this.access.addAuditLog(user, `blocked attempt ${attempt.id}: ${reason}`);
    return { attemptId: blocked.id, status: blocked.status, blockReason: blocked.blockReason };
  }

  // Let the student continue. They get back the time they lost, but never past the exam closing time.
  async resumeAttempt(user: any, id: string) {
    const { attempt, exam } = await this.access.getTeacherAttempt(user, id);
    if (new Date() >= exam.closesAt) throw httpError(409, 'The exam has closed. Submit this attempt instead.');

    const resumed = await this.db.queryOne(
      `UPDATE attempts SET status = 'in_progress',
         ends_at = LEAST(ends_at + (now() - blocked_at), $1),
         blocked_at = NULL, block_reason = NULL
       WHERE id = $2 AND status = 'blocked' RETURNING *`,
      [exam.closesAt, attempt.id],
    );
    if (!resumed) throw httpError(409, 'This exam is not blocked');

    this.events.sendToStudent(attempt.id, 'attempt:resumed', { endsAt: resumed.endsAt });
    this.events.sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'active' });
    await this.access.addAuditLog(user, `resumed attempt ${attempt.id}`);
    return { attemptId: resumed.id, status: resumed.status, endsAt: resumed.endsAt };
  }

  // Teacher submits the exam for the student (running or blocked)
  async forceSubmit(user: any, id: string) {
    const { attempt } = await this.access.getTeacherAttempt(user, id);
    if (attempt.status === 'submitted') throw httpError(409, 'This attempt is already submitted');

    const result = await this.grading.submitAttempt(attempt.id, 'teacher');
    await this.access.addAuditLog(user, `submitted attempt ${attempt.id} for the student`);
    return { attemptId: result.id, status: result.status, totalScore: result.totalScore };
  }

  // ---------- Attendance ----------

  // Every student of the course, with present: true / false
  async getAttendance(user: any, id: string) {
    const exam = await this.access.getMyExam(user, id);
    const students = await this.db.query(
      `SELECT u.id, u.name, u.roll_no, (a.student_id IS NOT NULL) AS present, a.marked_at
       FROM enrollments e
       JOIN users u ON u.id = e.user_id
       LEFT JOIN exam_attendance a ON a.exam_id = $1 AND a.student_id = u.id
       WHERE e.course_id = $2
       ORDER BY u.roll_no`,
      [exam.id, exam.courseId],
    );
    return { attendanceRequired: exam.attendanceRequired, students };
  }

  // Mark students present or absent: { studentIds: [1, 2], present: true }
  async setAttendance(user: any, id: string, body: any) {
    const exam = await this.access.getMyExam(user, id);
    const { studentIds, present } = body;
    if (!Array.isArray(studentIds) || !studentIds.every(Number.isInteger)) {
      throw httpError(400, 'studentIds must be a list of student ids');
    }
    if (typeof present !== 'boolean') throw httpError(400, 'present must be true or false');

    if (present) {
      // Only students enrolled in this course are added. ANY($3) means "is in this list"
      await this.db.query(
        `INSERT INTO exam_attendance (exam_id, student_id, marked_by)
         SELECT $1, e.user_id, $4 FROM enrollments e
         WHERE e.course_id = $2 AND e.user_id = ANY($3::int[])
         ON CONFLICT (exam_id, student_id) DO NOTHING`,
        [exam.id, exam.courseId, studentIds, user.id],
      );
    } else {
      await this.db.query('DELETE FROM exam_attendance WHERE exam_id = $1 AND student_id = ANY($2::int[])', [exam.id, studentIds]);
    }

    await this.access.addAuditLog(user, `marked ${studentIds.length} student(s) ${present ? 'present' : 'absent'} for exam ${exam.title}`);
    return this.getAttendance(user, id);
  }
}
