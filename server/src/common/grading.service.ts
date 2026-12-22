// Auto-grading and submitting
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EventsGateway } from './events.gateway';

@Injectable()
export class GradingService {
  constructor(private db: DatabaseService, private events: EventsGateway) {}

  // MCQ and True/False are marked automatically. Short answers wait for the teacher
  async gradeAttempt(attempt: any) {
    const answers = await this.db.query('SELECT * FROM answers WHERE attempt_id = $1', [attempt.id]);
    let objectiveScore = 0;
    let manualScore = 0;
    let maxScore = 0;
    let notGraded = 0;

    for (const question of attempt.paper) {
      maxScore += question.marks;
      const answer = answers.find((a) => a.questionId === question.questionId);
      if (!answer) continue; // not answered = 0 marks

      if (question.type === 'short_answer') {
        if (answer.response && answer.awardedMarks === null) notGraded++;
        else manualScore += answer.awardedMarks || 0;
      } else {
        const marks = answer.response === question.correctAnswer ? question.marks : 0;
        objectiveScore += marks;
        await this.db.query('UPDATE answers SET awarded_marks = $1 WHERE id = $2', [marks, answer.id]);
      }
    }

    return this.db.queryOne(
      `UPDATE attempts SET objective_score = $1, manual_score = $2, total_score = $3, max_score = $4, grading_complete = $5
       WHERE id = $6 RETURNING *`,
      [objectiveScore, manualScore, objectiveScore + manualScore, maxScore, notGraded === 0, attempt.id],
    );
  }

  // reason: manual, time_expired, violation_limit, teacher or exam_closed
  async submitAttempt(attemptId: number, reason: string) {
    // Changes only if it is not submitted yet, so it cannot be submitted twice
    const attempt = await this.db.queryOne(
      `UPDATE attempts SET status = 'submitted', submit_reason = $1, submitted_at = now()
       WHERE id = $2 AND status IN ('in_progress', 'blocked') RETURNING *`,
      [reason, attemptId],
    );
    if (!attempt) return this.db.queryOne('SELECT * FROM attempts WHERE id = $1', [attemptId]);

    const graded = await this.gradeAttempt(attempt);
    this.events.sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'submitted', reason });
    this.events.sendToStudent(attempt.id, 'attempt:submitted', { reason });
    return graded;
  }
}
