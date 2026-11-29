// US-03: question banks and questions (create, read, update, delete)
const QuestionBank = require('../models/QuestionBank');
const Question = require('../models/Question');
const Exam = require('../models/Exam');
const { httpError, getMyCourse } = require('../utils/helpers');

async function getMyBank(user, bankId) {
  const bank = await QuestionBank.findById(bankId);
  if (!bank) throw httpError(404, 'Question bank not found');
  await getMyCourse(user, bank.courseId);
  return bank;
}

async function createBank(req, res) {
  const course = await getMyCourse(req.user, req.body.courseId);
  const bank = await QuestionBank.create({ courseId: course._id, name: req.body.name, createdBy: req.user._id });
  res.status(201).json(bank);
}

async function getBanks(req, res) {
  const course = await getMyCourse(req.user, req.query.courseId);
  res.json(await QuestionBank.find({ courseId: course._id }));
}

async function updateBank(req, res) {
  const bank = await getMyBank(req.user, req.params.id);
  bank.name = req.body.name;
  await bank.save();
  res.json(bank);
}

async function deleteBank(req, res) {
  const bank = await getMyBank(req.user, req.params.id);
  const usedInExam = await Exam.findOne({ bankId: bank._id });
  if (usedInExam) throw httpError(409, 'This bank is used in an exam');

  await Question.deleteMany({ bankId: bank._id });
  await bank.deleteOne();
  res.json({ message: 'Bank deleted' });
}

// Check that the options and the correct answer make sense
function checkOptions(question) {
  if (question.type === 'true_false') question.options = ['True', 'False'];
  if (question.type === 'short_answer') return;

  if (question.options.length < 2) throw httpError(400, 'Give at least 2 options');
  if (!question.options.includes(question.correctAnswer)) {
    throw httpError(400, 'correctAnswer must be one of the options');
  }
}

async function addQuestion(req, res) {
  const bank = await getMyBank(req.user, req.params.id);
  const { type, text, topic, difficulty, options, correctAnswer, marks } = req.body;
  const question = new Question({ bankId: bank._id, type, text, topic, difficulty, options, correctAnswer, marks });
  checkOptions(question);
  await question.save();
  res.status(201).json(question);
}

async function getQuestions(req, res) {
  const bank = await getMyBank(req.user, req.params.id);
  res.json(await Question.find({ bankId: bank._id }));
}

async function updateQuestion(req, res) {
  const question = await Question.findById(req.params.questionId);
  if (!question) throw httpError(404, 'Question not found');
  await getMyBank(req.user, question.bankId);

  const fields = ['type', 'text', 'topic', 'difficulty', 'options', 'correctAnswer', 'marks'];
  for (const field of fields) {
    if (req.body[field] !== undefined) question[field] = req.body[field];
  }
  checkOptions(question);
  await question.save();
  res.json(question);
}

async function deleteQuestion(req, res) {
  const question = await Question.findById(req.params.questionId);
  if (!question) throw httpError(404, 'Question not found');
  await getMyBank(req.user, question.bankId);

  await question.deleteOne();
  res.json({ message: 'Question deleted' });
}

module.exports = {
  createBank, getBanks, updateBank, deleteBank,
  addQuestion, getQuestions, updateQuestion, deleteQuestion,
};
