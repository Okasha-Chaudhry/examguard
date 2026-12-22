// Small checks used by many modules: "is this my course / exam?", attendance, presence, audit log
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PRESENCE_TIMEOUT_SEC } from './constants';
import { httpError } from './http-error';

// Is the student's exam page live? (it contacted the server a few seconds ago)
export function isOnline(attempt: any) {
  if (!attempt.lastSeenAt) return false;
  return Date.now() - attempt.lastSeenAt.getTime() <= PRESENCE_TIMEOUT_SEC * 1000;
}

@Injectable()
export class AccessService {
  constructor(private db: DatabaseService) {}

  // Get a course only if this teacher owns it (admin can open any course)
  async getMyCourse(user: any, courseId: any) {
    const course = await this.db.queryOne('SELECT * FROM courses WHERE id = $1', [courseId]);
    if (!course) throw httpError(404, 'Course not found');
    if (user.role !== 'admin' && course.teacherId !== user.id) {
      throw httpError(403, 'This is not your course');
    }
    return course;
  }

  // Get an exam only if it belongs to this teacher's course
  async getMyExam(user: any, examId: any) {
    const exam = await this.db.queryOne('SELECT * FROM exams WHERE id = $1', [examId]);
    if (!exam) throw httpError(404, 'Exam not found');
    await this.getMyCourse(user, exam.courseId);
    return exam;
  }

  // Attempt of an exam that belongs to this teacher
  async getTeacherAttempt(user: any, attemptId: any) {
    const attempt = await this.db.queryOne('SELECT * FROM attempts WHERE id = $1', [attemptId]);
    if (!attempt) throw httpError(404, 'Attempt not found');
    const exam = await this.getMyExam(user, attempt.examId);
    return { attempt, exam };
  }

  // Did the teacher mark this student present for this exam?
  async isMarkedPresent(examId: number, studentId: number) {
    const row = await this.db.queryOne('SELECT 1 FROM exam_attendance WHERE exam_id = $1 AND student_id = $2', [examId, studentId]);
    return row !== null;
  }

  // The student's exam page just contacted the server
  async markSeen(attemptId: number) {
    await this.db.query('UPDATE attempts SET last_seen_at = now(), offline_reported = FALSE WHERE id = $1', [attemptId]);
  }

  // Is this student in this course?
  async isEnrolled(userId: number, courseId: number) {
    const row = await this.db.queryOne('SELECT id FROM enrollments WHERE user_id = $1 AND course_id = $2', [userId, courseId]);
    return row !== null;
  }

  async addAuditLog(user: any, action: string) {
    await this.db.query('INSERT INTO audit_logs (user_id, action) VALUES ($1, $2)', [user.id, action]);
  }
}
