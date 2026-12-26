// Scheduled jobs (node-cron style, through @nestjs/schedule)
//  - every 30 seconds: submit the attempts whose time is over (NFR-03)
//  - every 30 seconds: log "long_disconnect" for exam pages that were away for more than 60 seconds
//  - every hour: delete webcam snapshots some days after the results were published (privacy)
import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { LONG_DISCONNECT_SEC, SNAPSHOT_RETENTION_DAYS } from '../common/constants';
import { GradingService } from '../common/grading.service';
import { StorageService } from '../common/storage.service';
import { ViolationsService } from '../common/violations.service';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class AutoSubmitService {
  constructor(
    private db: DatabaseService,
    private grading: GradingService,
    private violations: ViolationsService,
    private storage: StorageService,
  ) {}

  @Cron('*/30 * * * * *')
  async submitExpiredAttempts() {
    try {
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
    } catch (err) {
      console.log('Auto submit failed:', err.message);
    }
  }

  // The exam page auto-saves every 5 seconds. No contact for 60+ seconds = long disconnect (once per disconnect).
  @Cron('*/30 * * * * *')
  async logLongDisconnects() {
    try {
      const away = await this.db.query(
        `UPDATE attempts SET offline_reported = TRUE
         WHERE status = 'in_progress' AND offline_reported = FALSE AND ends_at > now()
           AND last_seen_at < now() - make_interval(secs => $1)
         RETURNING *`,
        [LONG_DISCONNECT_SEC],
      );
      for (const attempt of away) {
        const seconds = Math.round((Date.now() - attempt.lastSeenAt.getTime()) / 1000);
        await this.violations.record(attempt, 'long_disconnect', `No connection for ${seconds} seconds`);
      }
    } catch (err) {
      console.log('Disconnect check failed:', err.message);
    }
  }

  @Cron('0 0 * * * *')
  async deleteOldSnapshots() {
    try {
      const old = await this.db.query(
        `SELECT s.id, s.storage_id FROM snapshots s
         JOIN attempts a ON a.id = s.attempt_id JOIN exams e ON e.id = a.exam_id
         WHERE e.results_published = TRUE AND e.results_published_at < now() - make_interval(days => $1)`,
        [SNAPSHOT_RETENTION_DAYS],
      );
      for (const snapshot of old) {
        await this.storage.deleteImage(snapshot.storageId);
        await this.db.query('DELETE FROM snapshots WHERE id = $1', [snapshot.id]);
      }
      if (old.length) console.log(`Deleted ${old.length} old snapshot(s)`);
    } catch (err) {
      console.log('Snapshot clean-up failed:', err.message);
    }
  }
}
