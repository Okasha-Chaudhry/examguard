// US-05 to US-08: everything a student does during an exam
import { Injectable } from '@nestjs/common';
import { Request } from 'express';
import { AccessService, isOnline } from '../common/access.service';
import { CLIENT_KINDS, VIOLATION_WEIGHTS } from '../common/constants';
import { EventsGateway } from '../common/events.gateway';
import { GradingService } from '../common/grading.service';
import { httpError } from '../common/http-error';
import { PaperService } from '../common/paper.service';
import { StorageService } from '../common/storage.service';
import { ViolationsService } from '../common/violations.service';
import { DatabaseService } from '../database/database.service';

// Which program sent this request: 'browser', 'extension' or 'desktop'.
// The desktop app and the Chrome extension add the header "X-ExamGuard-Client: desktop/1.0.0"
// (or extension/1.0.0) to every request to the API. A normal browser does not send it.
// Note: a skilled student could fake this header. It stops normal students from simply
// opening the exam in a plain browser; the real protection is in the app's own checks.
function getClientKind(req: Request) {
  const header = String(req.get('X-ExamGuard-Client') || '');
  const kind = header.split('/')[0].toLowerCase();
  if (CLIENT_KINDS.includes(kind)) return kind;
  return 'browser';
}

// Some exams must be taken in the ExamGuard desktop app or with the Chrome extension.
// The order is browser < extension < desktop, so the desktop app is also fine when the extension is required.
function checkClient(req: Request, requiredClient: string) {
  const usedClient = getClientKind(req);
  if (CLIENT_KINDS.indexOf(usedClient) >= CLIENT_KINDS.indexOf(requiredClient)) return;

  if (requiredClient === 'desktop') throw httpError(403, 'This exam must be taken in the ExamGuard desktop app');
  throw httpError(403, 'This exam must be taken in the ExamGuard Chrome extension');
}

function secondsLeft(attempt: any) {
  if (attempt.status === 'submitted') return 0;
  // While blocked the clock is stopped at the moment of blocking
  const now = attempt.status === 'blocked' ? attempt.blockedAt : new Date();
  return Math.max(0, Math.round((attempt.endsAt - now) / 1000));
}

@Injectable()
export class AttemptsService {
  constructor(
    private db: DatabaseService,
    private access: AccessService,
    private papers: PaperService,
    private grading: GradingService,
    private events: EventsGateway,
    private violations: ViolationsService,
    private storage: StorageService,
  ) {}

  private async checkClientForAttempt(req: Request, attempt: any) {
    const exam = await this.db.queryOne('SELECT required_client FROM exams WHERE id = $1', [attempt.examId]);
    checkClient(req, exam.requiredClient);
  }

  // Get an attempt only if it belongs to the logged in student
  private async getOwnAttempt(user: any, attemptId: any) {
    const attempt = await this.db.queryOne('SELECT * FROM attempts WHERE id = $1 AND student_id = $2', [attemptId, user.id]);
    if (!attempt) throw httpError(404, 'Attempt not found');
    return attempt;
  }

  // Same, but the exam must still be running according to the server clock
  private async getRunningAttempt(user: any, attemptId: any) {
    const attempt = await this.getOwnAttempt(user, attemptId);
    if (attempt.status === 'submitted') throw httpError(409, 'This attempt is already submitted');
    // 423 = "Locked": nothing can be saved or submitted while the teacher has paused the exam
    if (attempt.status === 'blocked') throw httpError(423, 'Your exam is paused by your teacher');

    if (new Date() >= attempt.endsAt) {
      await this.grading.submitAttempt(attempt.id, 'time_expired');
      throw httpError(409, 'Time is over, your exam was submitted');
    }
    return attempt;
  }

  // What the student is allowed to see. correctAnswer is NOT included
  private async studentView(attempt: any) {
    const answers = await this.db.query('SELECT question_id, response FROM answers WHERE attempt_id = $1', [attempt.id]);
    const exam = await this.db.queryOne(
      `SELECT e.id, e.title, e.max_violations, e.webcam_required, e.fullscreen_required, e.block_clipboard,
         e.log_only, e.required_client, c.title AS course_title
       FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.id = $1`,
      [attempt.examId],
    );
    return {
      exam, // title and the anti-cheating rules the exam page must follow
      attemptId: attempt.id,
      submitReason: attempt.submitReason,
      violationCount: attempt.violationCount,
      currentQuestion: attempt.currentQuestion,
      status: attempt.status,
      startedAt: attempt.startedAt,
      endsAt: attempt.endsAt,
      secondsLeft: secondsLeft(attempt),
      blockReason: attempt.status === 'blocked' ? attempt.blockReason : undefined,
      questions: attempt.paper.map((q: any) => ({
        questionId: q.questionId, type: q.type, text: q.text, options: q.options, marks: q.marks, topic: q.topic,
      })),
      answers,
    };
  }

  // Start the exam. If it was already started, give back the same paper and saved answers (resume)
  async startExam(user: any, examId: string, req: Request) {
    const exam = await this.db.queryOne('SELECT * FROM exams WHERE id = $1', [examId]);
    if (!exam || !exam.isPublished) throw httpError(404, 'Exam not found');
    if (!(await this.access.isEnrolled(user.id, exam.courseId))) throw httpError(403, 'You are not in this course');
    checkClient(req, exam.requiredClient);

    let attempt = await this.db.queryOne('SELECT * FROM attempts WHERE exam_id = $1 AND student_id = $2', [exam.id, user.id]);
    if (!attempt) {
      const now = new Date();
      if (now < exam.opensAt) throw httpError(403, 'Exam is not open yet');
      if (now >= exam.closesAt) throw httpError(403, 'Exam is closed');
      if (exam.attendanceRequired && !(await this.access.isMarkedPresent(exam.id, user.id))) {
        throw httpError(403, 'Your teacher has not marked you present for this exam');
      }

      // End time = start + duration, but never after the closing time
      let endsAt = new Date(now.getTime() + exam.durationMin * 60 * 1000);
      if (endsAt > exam.closesAt) endsAt = exam.closesAt;

      const paper = await this.papers.generatePaper(exam);
      // ON CONFLICT: if the student double-clicked "Start", the second request gets the first attempt
      attempt = await this.db.queryOne(
        `INSERT INTO attempts (exam_id, student_id, paper, started_at, ends_at, client)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (exam_id, student_id) DO NOTHING RETURNING *`,
        [exam.id, user.id, JSON.stringify(paper), now, endsAt, getClientKind(req)],
      );
      if (attempt) this.events.sendToTeacher(exam.id, 'attempt:status', { attemptId: attempt.id, status: 'active' });
      else attempt = await this.db.queryOne('SELECT * FROM attempts WHERE exam_id = $1 AND student_id = $2', [exam.id, user.id]);
    } else if (attempt.status === 'in_progress' && new Date() >= attempt.endsAt) {
      attempt = await this.grading.submitAttempt(attempt.id, 'time_expired');
    }
    if (attempt.status !== 'submitted') await this.access.markSeen(attempt.id);
    return this.studentView(attempt);
  }

  async getAttempt(user: any, attemptId: string) {
    const attempt = await this.getOwnAttempt(user, attemptId);
    if (attempt.status !== 'submitted') await this.access.markSeen(attempt.id);
    return this.studentView(attempt);
  }

  // The frontend calls this every 5 seconds
  async autoSave(user: any, attemptId: string, body: any, req: Request) {
    const attempt = await this.getRunningAttempt(user, attemptId);
    await this.checkClientForAttempt(req, attempt);
    await this.access.markSeen(attempt.id); // auto-save every 5 seconds also shows the page is live
    const { answers = [], currentQuestion } = body;
    if (!Array.isArray(answers)) throw httpError(400, 'answers must be a list');
    const paperIds = attempt.paper.map((q: any) => String(q.questionId));

    // Read what is already saved, so that only changed answers are written
    const saved = await this.db.query('SELECT question_id, response FROM answers WHERE attempt_id = $1', [attempt.id]);

    for (const answer of answers) {
      if (!paperIds.includes(String(answer.questionId))) throw httpError(400, 'Question is not in your paper');

      const response = String(answer.response ?? '');
      const old = saved.find((s) => String(s.questionId) === String(answer.questionId));
      if (old && old.response === response) continue;

      // "upsert": insert the answer, or update it if this question already has one
      await this.db.query(
        `INSERT INTO answers (attempt_id, question_id, response) VALUES ($1, $2, $3)
         ON CONFLICT (attempt_id, question_id) DO UPDATE SET response = EXCLUDED.response, updated_at = now()`,
        [attempt.id, answer.questionId, response],
      );
    }

    if (currentQuestion !== undefined && currentQuestion !== attempt.currentQuestion) {
      await this.db.query('UPDATE attempts SET current_question = $1 WHERE id = $2', [currentQuestion, attempt.id]);
      this.events.sendToTeacher(attempt.examId, 'attempt:progress', { attemptId: attempt.id, currentQuestion });
    }
    return { message: 'Saved', secondsLeft: secondsLeft(attempt) };
  }

  async submitExam(user: any, attemptId: string, req: Request) {
    const attempt = await this.getRunningAttempt(user, attemptId);
    await this.checkClientForAttempt(req, attempt);

    // Only a student who is present can submit (teacher's attendance + live exam page)
    const exam = await this.db.queryOne('SELECT attendance_required FROM exams WHERE id = $1', [attempt.examId]);
    if (exam.attendanceRequired && !(await this.access.isMarkedPresent(attempt.examId, user.id))) {
      throw httpError(403, 'Your teacher has not marked you present for this exam');
    }
    if (!isOnline(attempt)) {
      throw httpError(403, 'Your exam page is not connected. Keep the exam page open and try again.');
    }

    const result = await this.grading.submitAttempt(attempt.id, 'manual');
    return { message: 'Exam submitted', objectiveScore: result.objectiveScore };
  }

  // US-07: save a violation, add its weight to the risk score and auto-submit at the limit.
  // The page only reports the type (and a detail such as "ChatGPT.exe"). The server decides the weight.
  async reportViolation(user: any, body: any) {
    const attempt = await this.getRunningAttempt(user, body.attemptId);
    await this.access.markSeen(attempt.id);

    const type = body.type;
    // long_disconnect is only logged by the server itself
    if (!(type in VIOLATION_WEIGHTS) || type === 'long_disconnect') throw httpError(400, 'Unknown violation type');
    let detail = null;
    if (body.detail) detail = String(body.detail).slice(0, 300);
    return this.violations.record(attempt, type, detail);
  }

  // Webcam picture sent as a base64 data URL. Stored in Cloudinary (or on this server without Cloudinary)
  async uploadSnapshot(user: any, attemptId: string, body: any, req: Request) {
    const attempt = await this.getOwnAttempt(user, attemptId);
    if (attempt.status === 'submitted') throw httpError(409, 'This attempt is already submitted');
    await this.access.markSeen(attempt.id);

    const { image, violationId } = body;
    if (!image || !/^data:image\/(jpeg|png);base64,/.test(image)) throw httpError(400, 'Send a JPEG or PNG image');

    if (violationId) {
      const violation = await this.db.queryOne('SELECT id FROM violations WHERE id = $1 AND attempt_id = $2', [violationId, attempt.id]);
      if (!violation) throw httpError(404, 'Violation not found');
    }

    const saved = await this.storage.saveImage(image, req);
    const snapshot = await this.db.queryOne(
      `INSERT INTO snapshots (attempt_id, violation_id, image_url, source, storage_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [attempt.id, violationId || null, saved.url, violationId ? 'violation' : 'interval', saved.storageId],
    );
    this.events.sendToTeacher(attempt.examId, 'snapshot', { attemptId: attempt.id, imageUrl: snapshot.imageUrl, source: snapshot.source });
    return snapshot;
  }
}
