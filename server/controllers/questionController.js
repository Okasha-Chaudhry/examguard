// US-03: question banks and questions (create, read, update, delete)
const { query, queryOne } = require('../config/db');
const { httpError, getMyCourse } = require('../utils/helpers');

async function getMyBank(user, bankId) {
  const bank = await queryOne('SELECT * FROM question_banks WHERE id = $1', [bankId]);
  if (!bank) throw httpError(404, 'Question bank not found');
  await getMyCourse(user, bank.courseId);
  return bank;
}

async function createBank(req, res) {
  const course = await getMyCourse(req.user, req.body.courseId);
  const bank = await queryOne(
    'INSERT INTO question_banks (course_id, name, created_by) VALUES ($1, $2, $3) RETURNING *',
    [course.id, req.body.name, req.user.id],
  );
  res.status(201).json(bank);
}

async function getBanks(req, res) {
  const course = await getMyCourse(req.user, req.query.courseId);
  res.json(await query('SELECT * FROM question_banks WHERE course_id = $1 ORDER BY id', [course.id]));
}

async function updateBank(req, res) {
  const bank = await getMyBank(req.user, req.params.id);
  const updated = await queryOne('UPDATE question_banks SET name = $1 WHERE id = $2 RETURNING *', [req.body.name, bank.id]);
  res.json(updated);
}

async function deleteBank(req, res) {
  const bank = await getMyBank(req.user, req.params.id);
  const usedInExam = await queryOne('SELECT id FROM exams WHERE bank_id = $1 LIMIT 1', [bank.id]);
  if (usedInExam) throw httpError(409, 'This bank is used in an exam');

  // Its questions are deleted too (ON DELETE CASCADE in schema.sql)
  await query('DELETE FROM question_banks WHERE id = $1', [bank.id]);
  res.json({ message: 'Bank deleted' });
}

// Check the input and make the options and the correct answer make sense
function checkQuestion(question) {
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

async function addQuestion(req, res) {
  const bank = await getMyBank(req.user, req.params.id);
  const { type, text, topic, difficulty, options, correctAnswer, marks } = req.body;
  const question = { type, text, topic, difficulty, options, correctAnswer, marks };
  checkQuestion(question);

  const saved = await queryOne(
    `INSERT INTO questions (bank_id, type, text, topic, difficulty, options, correct_answer, marks)
     VALUES ($1, $2, $3, $4, COALESCE($5, 'medium'), $6, $7, COALESCE($8, 1)) RETURNING *`,
    [bank.id, question.type, question.text, question.topic, question.difficulty,
      question.options, question.correctAnswer, question.marks],
  );
  res.status(201).json(saved);
}

async function getQuestions(req, res) {
  const bank = await getMyBank(req.user, req.params.id);
  res.json(await query('SELECT * FROM questions WHERE bank_id = $1 ORDER BY id', [bank.id]));
}

async function getMyQuestion(user, questionId) {
  const question = await queryOne('SELECT * FROM questions WHERE id = $1', [questionId]);
  if (!question) throw httpError(404, 'Question not found');
  await getMyBank(user, question.bankId);
  return question;
}

async function updateQuestion(req, res) {
  const question = await getMyQuestion(req.user, req.params.questionId);

  const fields = ['type', 'text', 'topic', 'difficulty', 'options', 'correctAnswer', 'marks'];
  for (const field of fields) {
    if (req.body[field] !== undefined) question[field] = req.body[field];
  }
  checkQuestion(question);

  const saved = await queryOne(
    `UPDATE questions SET type = $1, text = $2, topic = $3, difficulty = $4, options = $5, correct_answer = $6, marks = $7
     WHERE id = $8 RETURNING *`,
    [question.type, question.text, question.topic, question.difficulty, question.options,
      question.correctAnswer, question.marks, question.id],
  );
  res.json(saved);
}

async function deleteQuestion(req, res) {
  const question = await getMyQuestion(req.user, req.params.questionId);
  await query('DELETE FROM questions WHERE id = $1', [question.id]);
  res.json({ message: 'Question deleted' });
}

module.exports = {
  createBank, getBanks, updateBank, deleteBank,
  addQuestion, getQuestions, updateQuestion, deleteQuestion,
};
