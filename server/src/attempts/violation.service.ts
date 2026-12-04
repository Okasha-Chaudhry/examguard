// Saves a violation, updates the risk score and auto-submits at the limit (US-07)
import { Injectable } from '@nestjs/common';
import { VIOLATION_WEIGHTS } from '../common/constants';
import { EventsGateway } from '../common/events.gateway';
import { GradingService } from '../common/grading.service';
import { httpError } from '../common/http-error';
import { getRiskLevel, PolicyService } from '../common/policy.service';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ViolationService {
  constructor(
    private db: DatabaseService,
    private policies: PolicyService,
    private grading: GradingService,
    private events: EventsGateway,
  ) {}

  async recordViolation(attempt: any, type: string, detail: string = null) {
    if (!Object.keys(VIOLATION_WEIGHTS).includes(type)) throw httpError(400, 'Unknown violation type');

    const policy = await this.policies.getPolicy();
    const weight = policy.violationWeights[type];
    const violation = await this.db.queryOne(
      'INSERT INTO violations (attempt_id, type, weight, detail) VALUES ($1, $2, $3, $4) RETURNING *',
      [attempt.id, type, weight, detail],
    );

    // "count = count + 1" adds to the old value inside the database, so two requests at once both count
    const updated = await this.db.queryOne(
      `UPDATE attempts SET violation_count = violation_count + 1, risk_score = risk_score + $1
       WHERE id = $2 RETURNING *`,
      [weight, attempt.id],
    );

    const result: any = {
      violationId: violation.id,
      attemptId: attempt.id,
      type,
      detail,
      violationCount: updated.violationCount,
      riskScore: updated.riskScore,
      riskLevel: getRiskLevel(updated.riskScore, policy),
    };
    this.events.sendToTeacher(attempt.examId, 'violation', result); // live update for the teacher

    const exam = await this.db.queryOne('SELECT max_violations FROM exams WHERE id = $1', [attempt.examId]);
    result.autoSubmitted = updated.violationCount >= exam.maxViolations;
    if (result.autoSubmitted) await this.grading.submitAttempt(attempt.id, 'violation_limit');

    return result;
  }
}
