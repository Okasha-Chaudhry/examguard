// US-02: courses and join codes
import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { httpError } from '../common/http-error';
import { DatabaseService } from '../database/database.service';

// 6 random characters like K7PQ2M
function createJoinCode() {
  const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += characters[Math.floor(Math.random() * characters.length)];
  }
  return code;
}

@Injectable()
export class CoursesService {
  constructor(private db: DatabaseService, private access: AccessService) {}

  async createCourse(user: any, body: any) {
    const { title, code, departmentId, semester } = body;
    if (!title || !String(title).trim() || !code || !String(code).trim()) throw httpError(400, 'title and code are required');
    const course = await this.db.queryOne(
      `INSERT INTO courses (title, code, department_id, teacher_id, join_code, semester)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [String(title).trim(), String(code).trim(), departmentId || null, user.id, createJoinCode(), semester || null],
    );
    await this.access.addAuditLog(user, `created course ${course.code}`);
    return course;
  }

  // Teacher sees own courses, student sees joined courses, admin sees all
  getMyCourses(user: any) {
    if (user.role === 'student') {
      // Archived courses are hidden from students
      return this.db.query(
        `SELECT c.id, c.title, c.code, c.semester, e.section, e.joined_at, t.name AS teacher_name
         FROM courses c
         JOIN enrollments e ON e.course_id = c.id
         JOIN users t ON t.id = c.teacher_id
         WHERE e.user_id = $1 AND c.archived = FALSE ORDER BY c.id`,
        [user.id],
      );
    }
    const counts = `(SELECT COUNT(*)::int FROM enrollments e WHERE e.course_id = c.id) AS student_count,
      (SELECT COUNT(*)::int FROM exams x WHERE x.course_id = c.id) AS exam_count`;
    if (user.role === 'teacher') {
      return this.db.query(`SELECT c.*, ${counts} FROM courses c WHERE c.teacher_id = $1 ORDER BY c.archived, c.id`, [user.id]);
    }
    return this.db.query(`SELECT c.*, ${counts} FROM courses c ORDER BY c.archived, c.id`);
  }

  async updateCourse(user: any, id: string, body: any) {
    const course = await this.access.getMyCourse(user, id);
    const { title, code, semester, archived } = body;
    if (archived !== undefined && typeof archived !== 'boolean') throw httpError(400, 'archived must be true or false');
    const saved = await this.db.queryOne(
      `UPDATE courses SET title = COALESCE($1, title), code = COALESCE($2, code),
         semester = COALESCE($3, semester), archived = COALESCE($4, archived)
       WHERE id = $5 RETURNING *`,
      [title || null, code || null, semester ?? null, archived ?? null, course.id],
    );
    if (archived !== undefined && archived !== course.archived) {
      await this.access.addAuditLog(user, `${archived ? 'archived' : 'restored'} course ${course.code}`);
    }
    return saved;
  }

  // Only an empty course can be deleted (no exams, banks or assignments)
  async deleteCourse(user: any, id: string) {
    const course = await this.access.getMyCourse(user, id);
    try {
      await this.db.query('DELETE FROM courses WHERE id = $1', [course.id]);
    } catch (err) {
      if (err.code === '23503') throw httpError(409, 'Delete the exams, question banks and assignments of this course first');
      throw err;
    }
    await this.access.addAuditLog(user, `deleted course ${course.code}`);
    return { message: 'Course deleted' };
  }

  async joinCourse(user: any, body: any) {
    const joinCode = String(body.joinCode || '').toUpperCase();
    const course = await this.db.queryOne('SELECT * FROM courses WHERE join_code = $1', [joinCode]);
    if (!course || course.archived) throw httpError(404, 'Wrong join code');

    if (await this.access.isEnrolled(user.id, course.id)) throw httpError(409, 'You already joined this course');

    await this.db.query('INSERT INTO enrollments (user_id, course_id) VALUES ($1, $2)', [user.id, course.id]);
    return { message: `Joined ${course.title}`, courseId: course.id };
  }

  // List of students in a course
  async getRoster(user: any, id: string) {
    const course = await this.access.getMyCourse(user, id);
    return this.db.query(
      `SELECT u.id, u.name, u.email, u.roll_no, e.section, e.joined_at
       FROM enrollments e JOIN users u ON u.id = e.user_id
       WHERE e.course_id = $1 ORDER BY u.roll_no`,
      [course.id],
    );
  }

  // Teacher puts a student in a section: { section }
  async setSection(user: any, id: string, studentId: string, body: any) {
    const course = await this.access.getMyCourse(user, id);
    const section = body.section ? String(body.section).trim() : null;
    const saved = await this.db.queryOne(
      'UPDATE enrollments SET section = $1 WHERE course_id = $2 AND user_id = $3 RETURNING user_id, section',
      [section, course.id, studentId],
    );
    if (!saved) throw httpError(404, 'This student is not in the course');
    return { studentId: saved.userId, section: saved.section };
  }

  // Teacher removes a student from the course. Their old exam attempts and submissions are kept.
  async removeStudent(user: any, id: string, studentId: string) {
    const course = await this.access.getMyCourse(user, id);
    const removed = await this.db.queryOne(
      'DELETE FROM enrollments WHERE course_id = $1 AND user_id = $2 RETURNING user_id',
      [course.id, studentId],
    );
    if (!removed) throw httpError(404, 'This student is not in the course');
    await this.access.addAuditLog(user, `removed student ${studentId} from ${course.title}`);
    return { message: 'Student removed from the course' };
  }
}
