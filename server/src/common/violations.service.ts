// Saving a violation: used by the exam page (POST /violation) and by the server itself (long disconnect)
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EventsGateway } from './events.gateway';
import { GradingService } from './grading.service';
import { getRiskLevel, PolicyService } from './policy.service';

@Injectable()
export class ViolationsService {
  constructor(
    private db: DatabaseService,
    private policies: PolicyService,
    private events: EventsGateway,
    private grading: GradingService,
  ) {}

  // Save it, add its weight to the risk score, tell the teacher, and auto-submit at the limit.
  // The page only reports the type. The server decides the weight (the browser reports, the server decides).
  async record(attempt: any, type: string, detail: string | null) {
    const policy = await this.policies.getPolicy();
    const weight = policy.violationWeights[type];
    const questionNo = (attempt.currentQuestion || 0) + 1;

    const violation = await this.db.queryOne(
      `INSERT INTO violations (attempt_id, type, weight, detail, question_no)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [attempt.id, type, weight, detail, questionNo],
    );

    // "count = count + 1" adds to the old value inside the database, so two requests at once both count
    const updated = await this.db.queryOne(
      `UPDATE attempts SET violation_count = violation_count + 1, risk_score = risk_score + $1
       WHERE id = $2 RETURNING *`,
      [weight, attempt.id],
    );

    const result = {
      violationId: violation.id,
      attemptId: attempt.id,
      type,
      detail,
      questionNo,
      occurredAt: violation.occurredAt,
      violationCount: updated.violationCount,
      riskScore: updated.riskScore,
      riskLevel: updated.riskOverride || getRiskLevel(updated.riskScore, policy),
      autoSubmitted: false,
    };
    this.events.sendToTeacher(attempt.examId, 'violation', result); // live update for the teacher

    const exam = await this.db.queryOne('SELECT max_violations FROM exams WHERE id = $1', [attempt.examId]);
    if (updated.status !== 'submitted' && updated.violationCount >= exam.maxViolations) {
      result.autoSubmitted = true;
      await this.grading.submitAttempt(attempt.id, 'violation_limit');
    }
    return result;
  }
}
