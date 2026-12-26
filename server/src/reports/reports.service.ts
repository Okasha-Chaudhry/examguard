// US-10: integrity report, manual grading, PDF / Excel export and student results
import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { Response } from 'express';
import PDFDocument from 'pdfkit';
import { AccessService } from '../common/access.service';
import { EventsGateway } from '../common/events.gateway';
import { GradingService } from '../common/grading.service';
import { httpError } from '../common/http-error';
import { getRiskLevel, PolicyService } from '../common/policy.service';
import { StorageService } from '../common/storage.service';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ReportsService {
  constructor(
    private db: DatabaseService,
    private access: AccessService,
    private policies: PolicyService,
    private grading: GradingService,
    private storage: StorageService,
    private events: EventsGateway,
  ) {}

  // Collect everything needed for one report
  async buildReport(user: any, attemptId: string) {
    const { attempt, exam } = await this.access.getTeacherAttempt(user, attemptId);
    const policy = await this.policies.getPolicy();
    return {
      exam,
      attempt,
      student: await this.db.queryOne('SELECT id, name, email, roll_no FROM users WHERE id = $1', [attempt.studentId]),
      answers: await this.db.query('SELECT * FROM answers WHERE attempt_id = $1 ORDER BY id', [attempt.id]),
      violations: await this.db.query('SELECT * FROM violations WHERE attempt_id = $1 ORDER BY occurred_at', [attempt.id]),
      snapshots: await this.db.query('SELECT * FROM snapshots WHERE attempt_id = $1 ORDER BY captured_at', [attempt.id]),
      riskLevel: attempt.riskOverride || getRiskLevel(attempt.riskScore, policy),
    };
  }

  async downloadPdf(user: any, attemptId: string, res: Response) {
    const { exam, attempt, student, violations, snapshots, riskLevel } = await this.buildReport(user, attemptId);

    res.attachment('integrity-report.pdf'); // tells the browser to download a PDF file
    const pdf = new PDFDocument();
    pdf.pipe(res);

    pdf.fontSize(18).text('ExamGuard Integrity Report');
    pdf.moveDown();
    pdf.fontSize(12);
    pdf.text(`Exam: ${exam.title}`);
    pdf.text(`Student: ${student.name} (${student.rollNo})`);
    pdf.text(`Score: ${attempt.totalScore} / ${attempt.maxScore}`);
    pdf.text(`Risk score: ${attempt.riskScore} (${riskLevel})`);
    pdf.text(`Status: ${attempt.status}${attempt.submitReason ? ` (${attempt.submitReason})` : ''}`);
    pdf.text(`Started: ${attempt.startedAt.toLocaleString()}${attempt.submittedAt ? `   Submitted: ${attempt.submittedAt.toLocaleString()}` : ''}`);
    pdf.text(`Snapshots: ${snapshots.length} (${snapshots.filter((s: any) => s.flagged).length} flagged as suspicious)`);
    pdf.moveDown();
    pdf.fontSize(14).text('Violation timeline');
    pdf.fontSize(11);
    if (violations.length === 0) pdf.text('No violations.');
    for (const violation of violations) {
      let line = `${violation.occurredAt.toLocaleString()}  ${violation.type.replace(/_/g, ' ')}  (+${violation.weight})`;
      if (violation.questionNo) line += `  question ${violation.questionNo}`;
      if (violation.detail) line += `  - ${violation.detail}`;
      if (violation.dismissed) line += '  [dismissed]';
      else if (violation.reviewed) line += '  [reviewed]';
      pdf.text(line);
    }
    pdf.moveDown();
    pdf.fontSize(9).fillColor('#555').text('The risk score flags an attempt for human review. It never changes marks on its own.');
    pdf.end();
  }

  async downloadExcel(user: any, examId: string, res: Response) {
    const exam = await this.access.getMyExam(user, examId);
    const attempts = await this.db.query(
      `SELECT a.*, u.name, u.roll_no FROM attempts a JOIN users u ON u.id = a.student_id
       WHERE a.exam_id = $1 ORDER BY u.roll_no`,
      [exam.id],
    );

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Results');
    sheet.addRow(['Roll No', 'Name', 'Status', 'Submitted by', 'Score', 'Out of', 'Violations', 'Risk Score']);
    for (const a of attempts) {
      sheet.addRow([a.rollNo, a.name, a.status, a.submitReason, a.totalScore, a.maxScore, a.violationCount, a.riskScore]);
    }

    res.attachment('results.xlsx');
    await workbook.xlsx.write(res);
    res.end();
  }

  // Teacher gives marks to short answers: { grades: [{ questionId, marks, feedback }] }
  async gradeShortAnswers(user: any, attemptId: string, body: any) {
    const { attempt } = await this.access.getTeacherAttempt(user, attemptId);
    if (attempt.status !== 'submitted') throw httpError(409, 'Exam is still running');

    const { grades = [] } = body;
    for (const grade of grades) {
      const question = attempt.paper.find((q: any) => String(q.questionId) === String(grade.questionId));
      if (!question || question.type !== 'short_answer') throw httpError(400, 'Only short answers can be graded');
      if (typeof grade.marks !== 'number' || grade.marks < 0 || grade.marks > question.marks) {
        throw httpError(400, `Marks must be between 0 and ${question.marks}`);
      }
      await this.db.query(
        `INSERT INTO answers (attempt_id, question_id, awarded_marks, feedback) VALUES ($1, $2, $3, $4)
         ON CONFLICT (attempt_id, question_id) DO UPDATE SET awarded_marks = EXCLUDED.awarded_marks, feedback = EXCLUDED.feedback`,
        [attempt.id, question.questionId, grade.marks, grade.feedback],
      );
    }

    const graded = await this.grading.gradeAttempt(attempt); // calculate the total again
    await this.access.addAuditLog(user, `graded attempt ${attempt.id}`);
    return { totalScore: graded.totalScore, gradingComplete: graded.gradingComplete };
  }

  // Teacher can change the risk level after reviewing (UC-02)
  async overrideRisk(user: any, attemptId: string, body: any) {
    const { attempt } = await this.access.getTeacherAttempt(user, attemptId);
    const { level } = body;
    if (!['low', 'medium', 'high'].includes(level)) throw httpError(400, 'level must be low, medium or high');

    await this.db.query('UPDATE attempts SET risk_override = $1 WHERE id = $2', [level, attempt.id]);
    await this.access.addAuditLog(user, `changed risk of attempt ${attempt.id} to ${level}`);
    return { riskLevel: level };
  }

  // ---------- Reviewing the evidence ----------

  // Teacher marks a violation as reviewed, or dismisses it as a false flag: { reviewed?, dismissed? }.
  // A dismissed violation no longer counts in the risk score (fairness, proposal 9.2).
  async reviewViolation(user: any, violationId: string, body: any) {
    const violation = await this.db.queryOne('SELECT * FROM violations WHERE id = $1', [violationId]);
    if (!violation) throw httpError(404, 'Violation not found');
    const { attempt } = await this.access.getTeacherAttempt(user, violation.attemptId);

    const reviewed = body.reviewed ?? violation.reviewed;
    const dismissed = body.dismissed ?? violation.dismissed;
    if (typeof reviewed !== 'boolean' || typeof dismissed !== 'boolean') throw httpError(400, 'reviewed and dismissed must be true or false');

    const saved = await this.db.queryOne(
      'UPDATE violations SET reviewed = $1, dismissed = $2 WHERE id = $3 RETURNING *',
      [reviewed || dismissed, dismissed, violation.id],
    );
    if (dismissed !== violation.dismissed) {
      const change = dismissed ? -violation.weight : violation.weight;
      await this.db.query('UPDATE attempts SET risk_score = GREATEST(risk_score + $1, 0) WHERE id = $2', [change, attempt.id]);
      await this.access.addAuditLog(user, `${dismissed ? 'dismissed' : 'restored'} violation ${violation.id} of attempt ${attempt.id}`);
    }
    const updated = await this.db.queryOne('SELECT risk_score, risk_override FROM attempts WHERE id = $1', [attempt.id]);
    const policy = await this.policies.getPolicy();
    return { violation: saved, riskScore: updated.riskScore, riskLevel: updated.riskOverride || getRiskLevel(updated.riskScore, policy) };
  }

  // Teacher marks a webcam snapshot as suspicious (or not): { flagged }
  async flagSnapshot(user: any, snapshotId: string, body: any) {
    const snapshot = await this.db.queryOne('SELECT * FROM snapshots WHERE id = $1', [snapshotId]);
    if (!snapshot) throw httpError(404, 'Snapshot not found');
    await this.access.getTeacherAttempt(user, snapshot.attemptId);
    if (typeof body.flagged !== 'boolean') throw httpError(400, 'flagged must be true or false');
    return this.db.queryOne('UPDATE snapshots SET flagged = $1 WHERE id = $2 RETURNING *', [body.flagged, snapshot.id]);
  }

  // Admin removes all violations of an attempt (e.g. logged by mistake). The risk score goes back to 0.
  async purgeViolations(user: any, attemptId: string) {
    const { attempt } = await this.access.getTeacherAttempt(user, attemptId);
    await this.db.query('UPDATE snapshots SET violation_id = NULL WHERE attempt_id = $1', [attempt.id]);
    const removed = await this.db.query('DELETE FROM violations WHERE attempt_id = $1 RETURNING id', [attempt.id]);
    await this.db.query('UPDATE attempts SET violation_count = 0, risk_score = 0, risk_override = NULL WHERE id = $1', [attempt.id]);
    await this.access.addAuditLog(user, `purged ${removed.length} violation(s) of attempt ${attempt.id}`);
    return { message: `${removed.length} violation(s) removed` };
  }

  // Admin deletes an attempt so the student can take the exam again (e.g. a power cut on a lab PC)
  async resetAttempt(user: any, attemptId: string) {
    const { attempt, exam } = await this.access.getTeacherAttempt(user, attemptId);
    const snapshots = await this.db.query('SELECT storage_id FROM snapshots WHERE attempt_id = $1', [attempt.id]);
    for (const snapshot of snapshots) await this.storage.deleteImage(snapshot.storageId);
    await this.db.query('DELETE FROM snapshots WHERE attempt_id = $1', [attempt.id]);
    await this.db.query('DELETE FROM attempts WHERE id = $1', [attempt.id]); // answers and violations go with it

    this.events.sendToStudent(attempt.id, 'attempt:submitted', { reason: 'reset' });
    this.events.sendToTeacher(exam.id, 'attempt:status', { attemptId: attempt.id, status: 'reset' });
    await this.access.addAuditLog(user, `reset attempt ${attempt.id} of exam ${exam.title}`);
    return { message: 'Attempt reset. The student can start the exam again.' };
  }

  // Student sees results only after the teacher publishes them (UC-07).
  // After publishing the correct answers are shown too, with marks per topic and the class average.
  async getMyResults(user: any) {
    const attempts = await this.db.query(
      `SELECT a.*, e.title AS exam_title, e.results_published_at, c.title AS course_title,
         (SELECT AVG(CASE WHEN o.max_score > 0 THEN o.total_score / o.max_score * 100 ELSE 0 END)
            FROM attempts o WHERE o.exam_id = a.exam_id AND o.status = 'submitted') AS class_average
       FROM attempts a JOIN exams e ON e.id = a.exam_id JOIN courses c ON c.id = e.course_id
       WHERE a.student_id = $1 AND a.status = 'submitted' AND e.results_published = TRUE
       ORDER BY a.started_at DESC`,
      [user.id],
    );

    const results = [];
    for (const attempt of attempts) {
      const answers = await this.db.query('SELECT * FROM answers WHERE attempt_id = $1', [attempt.id]);
      const topics: Record<string, { topic: string; scored: number; max: number }> = {};
      const review = attempt.paper.map((q: any, index: number) => {
        const answer = answers.find((a) => a.questionId === q.questionId);
        const topic = q.topic || 'general';
        topics[topic] = topics[topic] || { topic, scored: 0, max: 0 };
        topics[topic].max += q.marks;
        topics[topic].scored += answer?.awardedMarks || 0;
        return {
          number: index + 1,
          questionId: q.questionId,
          type: q.type,
          topic,
          text: q.text,
          options: q.options,
          correctAnswer: q.correctAnswer,
          response: answer?.response || '',
          marks: answer?.awardedMarks ?? 0,
          maxMarks: q.marks,
          feedback: answer?.feedback || null,
        };
      });

      results.push({
        attemptId: attempt.id,
        exam: attempt.examTitle,
        course: attempt.courseTitle,
        publishedAt: attempt.resultsPublishedAt,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        submitReason: attempt.submitReason,
        objectiveScore: attempt.objectiveScore,
        manualScore: attempt.manualScore,
        totalScore: attempt.totalScore,
        maxScore: attempt.maxScore,
        classAverage: attempt.classAverage === null ? null : Math.round(Number(attempt.classAverage) * 10) / 10,
        topics: Object.values(topics),
        answers: review,
      });
    }
    return results;
  }
}
