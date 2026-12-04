// Plagiarism check between students of the same assignment or exam
import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { httpError } from '../common/http-error';
import { DatabaseService } from '../database/database.service';
import { findSimilarPairs, MIN_WORDS, readThreshold, toWords } from './plagiarism';

function getThreshold(value: any) {
  const threshold = readThreshold(value);
  if (threshold === null) throw httpError(400, 'threshold must be a percent between 1 and 100');
  return threshold;
}

@Injectable()
export class PlagiarismService {
  constructor(private db: DatabaseService, private access: AccessService) {}

  // GET /api/assignments/:id/plagiarism?threshold=50
  async checkAssignment(user: any, id: string, thresholdParam: any) {
    const threshold = getThreshold(thresholdParam);
    const assignment = await this.db.queryOne('SELECT * FROM assignments WHERE id = $1', [id]);
    if (!assignment) throw httpError(404, 'Assignment not found');
    await this.access.getMyCourse(user, assignment.courseId);

    const submissions = await this.db.query(
      `SELECT s.id, s.student_id, s.text, u.name, u.roll_no
       FROM submissions s JOIN users u ON u.id = s.student_id
       WHERE s.assignment_id = $1`,
      [assignment.id],
    );
    const answers = submissions.map((s) => ({ studentId: s.studentId, name: s.name, rollNo: s.rollNo, ref: s.id, text: s.text }));
    const pairs = findSimilarPairs(answers, assignment.description, threshold);

    await this.access.addAuditLog(user, `ran plagiarism check on assignment ${assignment.title}: ${pairs.length} pair(s) flagged`);
    return {
      assignment: assignment.title,
      threshold: Math.round(threshold * 100),
      submissions: submissions.length,
      tooShortToCheck: answers.filter((a) => toWords(a.text).length < MIN_WORDS).length,
      pairs,
    };
  }

  // GET /api/exams/:id/plagiarism?threshold=50
  // Every student gets a random paper, so short answers are compared question by question.
  async checkExam(user: any, id: string, thresholdParam: any) {
    const threshold = getThreshold(thresholdParam);
    const exam = await this.access.getMyExam(user, id);

    const rows = await this.db.query(
      `SELECT a.id AS attempt_id, a.student_id, a.paper, u.name, u.roll_no, ans.question_id, ans.response
       FROM attempts a
       JOIN users u ON u.id = a.student_id
       JOIN answers ans ON ans.attempt_id = a.id
       WHERE a.exam_id = $1 AND ans.response <> ''`,
      [exam.id],
    );

    // Group the short answers by question: { 12: { questionId, text, answers: [...] }, ... }
    const byQuestion = {};
    for (const row of rows) {
      const question = row.paper.find((q: any) => q.questionId === row.questionId);
      if (!question || question.type !== 'short_answer') continue; // MCQ answers are meant to be the same

      if (!byQuestion[row.questionId]) {
        byQuestion[row.questionId] = { questionId: row.questionId, text: question.text, answers: [] };
      }
      byQuestion[row.questionId].answers.push({
        studentId: row.studentId, name: row.name, rollNo: row.rollNo, ref: row.attemptId, text: row.response,
      });
    }

    const groups: any[] = Object.values(byQuestion);
    const questions = [];
    for (const group of groups) {
      const pairs = findSimilarPairs(group.answers, group.text, threshold);
      if (pairs.length > 0) {
        questions.push({ questionId: group.questionId, question: group.text, answersChecked: group.answers.length, pairs });
      }
    }

    // Students who appear in at least one flagged pair
    const flagged = new Set();
    for (const q of questions) {
      for (const pair of q.pairs) {
        flagged.add(pair.studentA.id);
        flagged.add(pair.studentB.id);
      }
    }

    await this.access.addAuditLog(user, `ran plagiarism check on exam ${exam.title}: ${flagged.size} student(s) flagged`);
    return {
      exam: exam.title,
      threshold: Math.round(threshold * 100),
      shortAnswerQuestions: groups.length,
      studentsFlagged: flagged.size,
      questions,
    };
  }
}
