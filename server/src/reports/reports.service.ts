// US-10: integrity report, manual grading, PDF / Excel export and student results
import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { Response } from 'express';
import PDFDocument from 'pdfkit';
import { AccessService } from '../common/access.service';
import { GradingService } from '../common/grading.service';
import { httpError } from '../common/http-error';
import { getRiskLevel, PolicyService } from '../common/policy.service';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ReportsService {
  constructor(
    private db: DatabaseService,
    private access: AccessService,
    private policies: PolicyService,
    private grading: GradingService,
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
    pdf.text(`Snapshots: ${snapshots.length}`);
    pdf.moveDown();
    pdf.text('Violations:');
    for (const violation of violations) {
      let line = `- ${violation.occurredAt.toLocaleString()}  ${violation.type}`;
      if (violation.detail) line += ` (${violation.detail})`;
      pdf.text(line);
    }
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

  // Student sees results only after the teacher publishes them (UC-07)
  async getMyResults(user: any) {
    const attempts = await this.db.query(
      `SELECT a.*, e.title AS exam_title FROM attempts a JOIN exams e ON e.id = a.exam_id
       WHERE a.student_id = $1 AND a.status = 'submitted' AND e.results_published = TRUE
       ORDER BY a.started_at`,
      [user.id],
    );

    const results = [];
    for (const attempt of attempts) {
      const answers = await this.db.query('SELECT * FROM answers WHERE attempt_id = $1', [attempt.id]);
      results.push({
        exam: attempt.examTitle,
        totalScore: attempt.totalScore,
        maxScore: attempt.maxScore,
        answers: answers.map((a) => ({
          questionId: a.questionId, response: a.response, marks: a.awardedMarks, feedback: a.feedback,
        })),
      });
    }
    return results;
  }
}
