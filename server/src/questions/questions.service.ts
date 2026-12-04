// US-03: question banks and questions (create, read, update, delete)
import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { httpError } from '../common/http-error';
import { DatabaseService } from '../database/database.service';

// Check the input and make the options and the correct answer make sense
function checkQuestion(question: any) {
  if (!question.text || !question.topic) throw httpError(400, 'text and topic are required');
  question.topic = String(question.topic).trim().toLowerCase();
  if (question.options !== undefined && !Array.isArray(question.options)) throw httpError(400, 'options must be a list');
  question.options = (question.options || []).map(String);

  if (question.type === 'true_false') question.options = ['True', 'False'];
  if (question.type === 'short_answer') {
    question.options = [];
    question.correctAnswer = null;
    return;
  }

  if (question.options.length < 2) throw httpError(400, 'Give at least 2 options');
  if (!question.options.includes(question.correctAnswer)) {
    throw httpError(400, 'correctAnswer must be one of the options');
  }
}

@Injectable()
export class QuestionsService {
  constructor(private db: DatabaseService, private access: AccessService) {}

  private async getMyBank(user: any, bankId: any) {
    const bank = await this.db.queryOne('SELECT * FROM question_banks WHERE id = $1', [bankId]);
    if (!bank) throw httpError(404, 'Question bank not found');
    await this.access.getMyCourse(user, bank.courseId);
    return bank;
  }

  private async getMyQuestion(user: any, questionId: any) {
    const question = await this.db.queryOne('SELECT * FROM questions WHERE id = $1', [questionId]);
    if (!question) throw httpError(404, 'Question not found');
    await this.getMyBank(user, question.bankId);
    return question;
  }

  async createBank(user: any, body: any) {
    const course = await this.access.getMyCourse(user, body.courseId);
    return this.db.queryOne(
      'INSERT INTO question_banks (course_id, name, created_by) VALUES ($1, $2, $3) RETURNING *',
      [course.id, body.name, user.id],
    );
  }

  async getBanks(user: any, courseId: any) {
    const course = await this.access.getMyCourse(user, courseId);
    return this.db.query('SELECT * FROM question_banks WHERE course_id = $1 ORDER BY id', [course.id]);
  }

  async updateBank(user: any, id: string, body: any) {
    const bank = await this.getMyBank(user, id);
    return this.db.queryOne('UPDATE question_banks SET name = $1 WHERE id = $2 RETURNING *', [body.name, bank.id]);
  }

  async deleteBank(user: any, id: string) {
    const bank = await this.getMyBank(user, id);
    const usedInExam = await this.db.queryOne('SELECT id FROM exams WHERE bank_id = $1 LIMIT 1', [bank.id]);
    if (usedInExam) throw httpError(409, 'This bank is used in an exam');

    // Its questions are deleted too (ON DELETE CASCADE in schema.sql)
    await this.db.query('DELETE FROM question_banks WHERE id = $1', [bank.id]);
    return { message: 'Bank deleted' };
  }

  async addQuestion(user: any, bankId: string, body: any) {
    const bank = await this.getMyBank(user, bankId);
    const { type, text, topic, difficulty, options, correctAnswer, marks } = body;
    const question = { type, text, topic, difficulty, options, correctAnswer, marks };
    checkQuestion(question);

    return this.db.queryOne(
      `INSERT INTO questions (bank_id, type, text, topic, difficulty, options, correct_answer, marks)
       VALUES ($1, $2, $3, $4, COALESCE($5, 'medium'), $6, $7, COALESCE($8, 1)) RETURNING *`,
      [bank.id, question.type, question.text, question.topic, question.difficulty,
        question.options, question.correctAnswer, question.marks],
    );
  }

  async getQuestions(user: any, bankId: string) {
    const bank = await this.getMyBank(user, bankId);
    return this.db.query('SELECT * FROM questions WHERE bank_id = $1 ORDER BY id', [bank.id]);
  }

  async updateQuestion(user: any, questionId: string, body: any) {
    const question = await this.getMyQuestion(user, questionId);

    const fields = ['type', 'text', 'topic', 'difficulty', 'options', 'correctAnswer', 'marks'];
    for (const field of fields) {
      if (body[field] !== undefined) question[field] = body[field];
    }
    checkQuestion(question);

    return this.db.queryOne(
      `UPDATE questions SET type = $1, text = $2, topic = $3, difficulty = $4, options = $5, correct_answer = $6, marks = $7
       WHERE id = $8 RETURNING *`,
      [question.type, question.text, question.topic, question.difficulty, question.options,
        question.correctAnswer, question.marks, question.id],
    );
  }

  async deleteQuestion(user: any, questionId: string) {
    const question = await this.getMyQuestion(user, questionId);
    await this.db.query('DELETE FROM questions WHERE id = $1', [question.id]);
    return { message: 'Question deleted' };
  }
}
