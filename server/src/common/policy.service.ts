// The security policy set by the admin: violation weights, risk levels, banned apps and websites
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  DEFAULT_BANNED_APPS, DEFAULT_BANNED_SITES, DEFAULT_HIGH_RISK_SCORE, DEFAULT_MEDIUM_RISK_SCORE, VIOLATION_WEIGHTS,
} from './constants';

export function getRiskLevel(score: number, policy: any) {
  if (score >= policy.highRiskScore) return 'high';
  if (score >= policy.mediumRiskScore) return 'medium';
  return 'low';
}

@Injectable()
export class PolicyService {
  constructor(private db: DatabaseService) {}

  // Read the security policy, creating it with default values the first time
  async getPolicy() {
    await this.db.query(
      `INSERT INTO settings (key, violation_weights, medium_risk_score, high_risk_score) VALUES ('global', $1, $2, $3)
       ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify(VIOLATION_WEIGHTS), DEFAULT_MEDIUM_RISK_SCORE, DEFAULT_HIGH_RISK_SCORE],
    );
    const policy = await this.db.queryOne("SELECT * FROM settings WHERE key = 'global'");

    // Fill in what an older saved policy does not have yet (e.g. new violation types)
    policy.violationWeights = { ...VIOLATION_WEIGHTS, ...policy.violationWeights };
    policy.bannedApps = policy.bannedApps || DEFAULT_BANNED_APPS;
    policy.bannedSites = policy.bannedSites || DEFAULT_BANNED_SITES;
    return policy;
  }
}
