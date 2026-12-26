// Makes a random paper for one student (US-04)
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { httpError } from './http-error';

// Mix the items of a list in random order
function shuffle(list: any[]) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// How many filters a rule has (topic, difficulty, type)
function countFilters(rule: any) {
  let count = 0;
  if (rule.topic) count++;
  if (rule.difficulty) count++;
  if (rule.type) count++;
  return count;
}

// Does this question fit the rule? A filter that is not set accepts everything.
function questionMatches(question: any, rule: any) {
  if (rule.topic && question.topic !== rule.topic) return false;
  if (rule.difficulty && question.difficulty !== rule.difficulty) return false;
  if (rule.type && question.type !== rule.type) return false;
  return true;
}

@Injectable()
export class PaperService {
  constructor(private db: DatabaseService) {}

  async generatePaper(exam: any) {
    const allQuestions = await this.db.query('SELECT * FROM questions WHERE bank_id = $1', [exam.bankId]);
    const paper = [];
    const usedIds = [];

    // Do the most detailed rules first, so a general rule does not take their questions.
    // E.g. { topic: 'react', type: 'mcq' } (2 filters) comes before { type: 'mcq' } (1 filter).
    const rules = [...exam.distribution];
    rules.sort((a, b) => countFilters(b) - countFilters(a));

    for (const rule of rules) {
      // Questions that match this rule and are not used yet
      const matching = allQuestions.filter((q) => questionMatches(q, rule) && !usedIds.includes(q.id));

      if (matching.length < rule.count) {
        throw httpError(400, `Not enough questions in the bank: need ${rule.count}, found ${matching.length}`);
      }

      for (const q of shuffle(matching).slice(0, rule.count)) {
        usedIds.push(q.id);
        paper.push({
          questionId: q.id,
          type: q.type,
          text: q.text,
          topic: q.topic,
          difficulty: q.difficulty,
          options: exam.shuffle === false ? q.options : shuffle(q.options),
          correctAnswer: q.correctAnswer,
          marks: q.marks,
        });
      }
    }
    // Shuffle on: every student gets the questions in a different order
    return exam.shuffle === false ? paper : shuffle(paper);
  }
}
