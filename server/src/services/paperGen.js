const { Question } = require('../models');
const { ApiError, shuffle } = require('../shared/utils');

// Random sample per distribution rule; questions are never repeated within a paper (US-04)
async function generatePaper(exam) {
  const pool = await Question.find({ bankId: exam.bankId }).lean();
  const used = new Set();
  const paper = [];

  // Most specific rules first so a broad rule cannot consume their questions
  const specificity = (r) => [r.topic, r.difficulty, r.type].filter(Boolean).length;
  const rules = [...exam.distribution].sort((a, b) => specificity(b) - specificity(a));

  for (const rule of rules) {
    const matches = pool.filter((q) =>
      !used.has(String(q._id)) &&
      (!rule.topic || q.topic === rule.topic) &&
      (!rule.difficulty || q.difficulty === rule.difficulty) &&
      (!rule.type || q.type === rule.type));
    if (matches.length < rule.count) {
      const label = [rule.topic, rule.difficulty, rule.type].filter(Boolean).join('/') || 'any';
      throw new ApiError(400, `Question bank has only ${matches.length} of ${rule.count} questions for: ${label}`);
    }
    for (const q of shuffle(matches).slice(0, rule.count)) {
      used.add(String(q._id));
      paper.push({
        questionId: q._id,
        type: q.type,
        text: q.text,
        options: q.type === 'mcq' ? shuffle(q.options) : q.options,
        correctAnswer: q.correctAnswer,
        marks: q.marks,
      });
    }
  }
  return shuffle(paper);
}

module.exports = { generatePaper };
