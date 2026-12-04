// NFR-03: every 30 seconds, submit the attempts whose time is over
import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { GradingService } from '../common/grading.service';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class AutoSubmitService {
  constructor(private db: DatabaseService, private grading: GradingService) {}

  @Cron('*/30 * * * * *')
  async run() {
    try {
      await this.submitExpiredAttempts();
    } catch (err) {
      console.log('Auto submit failed:', err.message);
    }
  }

  async submitExpiredAttempts() {
    const expired = await this.db.query("SELECT id FROM attempts WHERE status = 'in_progress' AND ends_at <= now()");
    for (const attempt of expired) {
      await this.grading.submitAttempt(attempt.id, 'time_expired');
    }

    // A blocked student's timer is paused, but once the exam itself has closed it must end
    const closed = await this.db.query(
      `SELECT a.id FROM attempts a JOIN exams e ON e.id = a.exam_id
       WHERE a.status = 'blocked' AND e.closes_at <= now()`,
    );
    for (const attempt of closed) {
      await this.grading.submitAttempt(attempt.id, 'exam_closed');
    }
  }
}
