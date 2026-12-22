// Announcements: the teacher posts news to a course, students read them on the course feed
import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { httpError } from '../common/http-error';
import { DatabaseService } from '../database/database.service';

function checkText(body: any) {
  const title = String(body.title || '').trim();
  const text = String(body.body || '').trim();
  if (!title) throw httpError(400, 'title is required');
  if (!text) throw httpError(400, 'body is required');
  if (title.length > 200) throw httpError(400, 'title is too long (max 200 characters)');
  return { title, text };
}

const SELECT = `SELECT a.*, c.title AS course_title, c.code AS course_code, u.name AS teacher_name
  FROM announcements a JOIN courses c ON c.id = a.course_id LEFT JOIN users u ON u.id = a.teacher_id`;

@Injectable()
export class AnnouncementsService {
  constructor(private db: DatabaseService, private access: AccessService) {}

  // courseId is optional: without it, the feed of every course the user can see
  async getAnnouncements(user: any, courseId?: string) {
    if (courseId) {
      if (user.role === 'student') {
        if (!(await this.access.isEnrolled(user.id, Number(courseId)))) throw httpError(403, 'You are not in this course');
      } else {
        await this.access.getMyCourse(user, courseId);
      }
      return this.db.query(`${SELECT} WHERE a.course_id = $1 ORDER BY a.created_at DESC`, [courseId]);
    }

    if (user.role === 'student') {
      return this.db.query(
        `${SELECT} JOIN enrollments e ON e.course_id = a.course_id
         WHERE e.user_id = $1 AND c.archived = FALSE ORDER BY a.created_at DESC LIMIT 50`,
        [user.id],
      );
    }
    if (user.role === 'teacher') {
      return this.db.query(`${SELECT} WHERE c.teacher_id = $1 ORDER BY a.created_at DESC LIMIT 50`, [user.id]);
    }
    return this.db.query(`${SELECT} ORDER BY a.created_at DESC LIMIT 50`);
  }

  async createAnnouncement(user: any, body: any) {
    const course = await this.access.getMyCourse(user, body.courseId);
    const { title, text } = checkText(body);
    const saved = await this.db.queryOne(
      'INSERT INTO announcements (course_id, teacher_id, title, body) VALUES ($1, $2, $3, $4) RETURNING *',
      [course.id, user.id, title, text],
    );
    await this.access.addAuditLog(user, `posted announcement "${title}" in ${course.code}`);
    return saved;
  }

  private async getMyAnnouncement(user: any, id: string) {
    const announcement = await this.db.queryOne('SELECT * FROM announcements WHERE id = $1', [id]);
    if (!announcement) throw httpError(404, 'Announcement not found');
    await this.access.getMyCourse(user, announcement.courseId); // only the course teacher or admin
    return announcement;
  }

  async updateAnnouncement(user: any, id: string, body: any) {
    const announcement = await this.getMyAnnouncement(user, id);
    const { title, text } = checkText({ title: body.title ?? announcement.title, body: body.body ?? announcement.body });
    return this.db.queryOne(
      'UPDATE announcements SET title = $1, body = $2, updated_at = now() WHERE id = $3 RETURNING *',
      [title, text, announcement.id],
    );
  }

  async deleteAnnouncement(user: any, id: string) {
    const announcement = await this.getMyAnnouncement(user, id);
    await this.db.query('DELETE FROM announcements WHERE id = $1', [announcement.id]);
    await this.access.addAuditLog(user, `deleted announcement "${announcement.title}"`);
    return { message: 'Announcement deleted' };
  }
}
