// Makes a random paper for one student (US-04)
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { httpError } from './http-error';

// Mix the items of a list in random order
function shuffle<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

@Injectable()
export class PaperService {
  constructor(private db: DatabaseService) {}

  async generatePaper(exam: any) {
    const allQuestions = await this.db.query('SELECT * FROM questions WHERE bank_id = $1', [exam.bankId]);
    const paper = [];
    const usedIds = [];

    // Do the most detailed rules first, so a general rule does not take their questions
    const countFilters = (rule: any) => [rule.topic, rule.difficulty, rule.type].filter(Boolean).length;
    const rules = [...exam.distribution].sort((a, b) => countFilters(b) - countFilters(a));

    for (const rule of rules) {
      // Questions that match this rule and are not used yet
      const matching = allQuestions.filter((q) => !usedIds.includes(q.id)
        && (!rule.topic || q.topic === rule.topic)
        && (!rule.difficulty || q.difficulty === rule.difficulty)
        && (!rule.type || q.type === rule.type));

      if (matching.length < rule.count) {
        throw httpError(400, `Not enough questions in the bank: need ${rule.count}, found ${matching.length}`);
      }

      for (const q of shuffle(matching).slice(0, rule.count)) {
        usedIds.push(q.id);
        paper.push({
          questionId: q.id,
          type: q.type,
          text: q.text,
          options: shuffle(q.options),
          correctAnswer: q.correctAnswer,
          marks: q.marks,
        });
      }
    }
    return shuffle(paper);
  }
}
