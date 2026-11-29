const { QuestionBank, Question, Exam } = require('../models');
const { ApiError, pick, requireStrings, findOr404 } = require('../shared/utils');
const { ownedCourse } = require('../services/access');

const FIELDS = ['type', 'text', 'topic', 'difficulty', 'options', 'correctAnswer', 'marks'];

async function ownedBank(user, id) {
  const bank = await findOr404(QuestionBank, id, 'Question bank');
  await ownedCourse(user, bank.courseId);
  return bank;
}

async function ownedQuestion(user, id) {
  const question = await findOr404(Question, id);
  await ownedBank(user, question.bankId);
  return question;
}

exports.createBank = async (req, res) => {
  requireStrings(req.body, ['courseId', 'name']);
  const course = await ownedCourse(req.user, req.body.courseId);
  res.status(201).json(await QuestionBank.create({ courseId: course._id, name: req.body.name, createdBy: req.user._id }));
};

exports.listBanks = async (req, res) => {
  const course = await ownedCourse(req.user, req.query.courseId);
  res.json(await QuestionBank.find({ courseId: course._id }));
};

exports.renameBank = async (req, res) => {
  requireStrings(req.body, ['name']);
  const bank = await ownedBank(req.user, req.params.id);
  bank.name = req.body.name;
  res.json(await bank.save());
};

exports.removeBank = async (req, res) => {
  const bank = await ownedBank(req.user, req.params.id);
  if (await Exam.exists({ bankId: bank._id })) throw new ApiError(409, 'This bank is used by an exam');
  await Question.deleteMany({ bankId: bank._id });
  await bank.deleteOne();
  res.status(204).end();
};

exports.addQuestion = async (req, res) => {
  const bank = await ownedBank(req.user, req.params.id);
  res.status(201).json(await Question.create({ ...pick(req.body, FIELDS), bankId: bank._id }));
};

exports.listQuestions = async (req, res) => {
  const bank = await ownedBank(req.user, req.params.id);
  const filter = { bankId: bank._id };
  for (const k of ['topic', 'difficulty', 'type']) {
    if (typeof req.query[k] === 'string') filter[k] = req.query[k].toLowerCase();
  }
  res.json(await Question.find(filter));
};

exports.updateQuestion = async (req, res) => {
  const question = await ownedQuestion(req.user, req.params.id);
  question.set(pick(req.body, FIELDS));
  res.json(await question.save());
};

exports.removeQuestion = async (req, res) => {
  const question = await ownedQuestion(req.user, req.params.id);
  await question.deleteOne();
  res.status(204).end();
};
