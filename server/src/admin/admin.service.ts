// UC-05: admin manages users, departments, courses, security policy and logs
import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { cleanEmail, publicUser } from '../auth/auth.service';
import { AccessService } from '../common/access.service';
import { VIOLATION_WEIGHTS } from '../common/constants';
import { httpError } from '../common/http-error';
import { PolicyService } from '../common/policy.service';
import { DatabaseService } from '../database/database.service';

// Check that the admin sent a list of text, e.g. ["chatgpt", "ollama"]
function checkTextList(list: any, name: string) {
  if (!Array.isArray(list)) throw httpError(400, `${name} must be a list of text`);
  for (const item of list) {
    if (typeof item !== 'string') throw httpError(400, `${name} must be a list of text`);
  }
}

// "  ChatGPT.exe" -> "chatgpt". Empty and repeated names are left out.
function cleanAppList(list: string[]) {
  const result = [];
  for (const item of list) {
    const app = item.trim().toLowerCase().replace(/\.exe$/, '');
    if (app && !result.includes(app)) result.push(app);
  }
  return result;
}

// "https://www.Claude.ai/new" -> "claude.ai". Empty and repeated sites are left out.
function cleanSiteList(list: string[]) {
  const result = [];
  for (const item of list) {
    let site = item.trim().toLowerCase();
    site = site.replace(/^https?:\/\//, ''); // remove http:// or https://
    site = site.replace(/^www\./, ''); // remove www.
    site = site.split('/')[0]; // remove the path after the domain
    if (site && !result.includes(site)) result.push(site);
  }
  return result;
}

@Injectable()
export class AdminService {
  constructor(private db: DatabaseService, private access: AccessService, private policies: PolicyService) {}

  async getUsers() {
    const users = await this.db.query('SELECT * FROM users ORDER BY id');
    return users.map(publicUser);
  }

  // Admin creates teachers (and other admins or students)
  async createUser(admin: any, body: any) {
    const { name, email, password, role, rollNo, departmentId } = body;
    if (!name || !email || !password || !role) throw httpError(400, 'name, email, password and role are required');
    if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters');

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await this.db.queryOne(
      `INSERT INTO users (name, email, role, roll_no, department_id, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [name, cleanEmail(email), role, rollNo, departmentId, passwordHash],
    );
    await this.access.addAuditLog(admin, `created user ${user.email}`);
    return publicUser(user);
  }

  // Change name, email, role, roll no, department or password, or block an account with isActive: false
  async updateUser(admin: any, id: string, body: any) {
    const user = await this.db.queryOne('SELECT * FROM users WHERE id = $1', [id]);
    if (!user) throw httpError(404, 'User not found');
    if (user.id === admin.id) throw httpError(400, 'You cannot change your own account here');

    const { name, role, isActive, rollNo, departmentId, password } = body;
    let email = null;
    if (body.email !== undefined) email = cleanEmail(body.email);

    // A new password (e.g. the user forgot it). Checked first, so nothing is saved if it is too short.
    if (password !== undefined && String(password).length < 8) {
      throw httpError(400, 'Password must be at least 8 characters');
    }

    // COALESCE keeps the old value when the new one is not sent (null)
    let updated = await this.db.queryOne(
      `UPDATE users SET name = COALESCE($1, name), email = COALESCE($2, email), role = COALESCE($3, role),
         is_active = COALESCE($4, is_active), roll_no = COALESCE($5, roll_no), department_id = COALESCE($6, department_id)
       WHERE id = $7 RETURNING *`,
      [name, email, role, isActive, rollNo, departmentId, user.id],
    );

    let logText = `updated user ${updated.email}`;
    if (password !== undefined) {
      // Save the new password and log the user out everywhere (token_version + 1)
      const passwordHash = await bcrypt.hash(String(password), 10);
      updated = await this.db.queryOne(
        'UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2 RETURNING *',
        [passwordHash, user.id],
      );
      logText += ' (new password)';
    }

    await this.access.addAuditLog(admin, logText);
    return publicUser(updated);
  }

  // Delete a user. Users with exams, courses or submissions cannot be deleted: block them instead.
  async deleteUser(admin: any, id: string) {
    const user = await this.db.queryOne('SELECT * FROM users WHERE id = $1', [id]);
    if (!user) throw httpError(404, 'User not found');
    if (user.id === admin.id) throw httpError(400, 'You cannot delete your own account');

    try {
      await this.db.query('DELETE FROM users WHERE id = $1', [user.id]);
    } catch (err) {
      if (err.code === '23503') throw httpError(409, 'This user has data (courses, exams or submissions). Block the account instead.');
      throw err;
    }
    await this.access.addAuditLog(admin, `deleted user ${user.email}`);
    return { message: 'User deleted' };
  }

  getDepartments() {
    return this.db.query('SELECT * FROM departments ORDER BY name');
  }

  async createDepartment(admin: any, body: any) {
    const { name, code } = body;
    const department = await this.db.queryOne('INSERT INTO departments (name, code) VALUES ($1, $2) RETURNING *', [name, code]);
    await this.access.addAuditLog(admin, `created department ${department.name}`);
    return department;
  }

  async updateDepartment(admin: any, id: string, body: any) {
    const { name, code } = body;
    const department = await this.db.queryOne(
      'UPDATE departments SET name = COALESCE($1, name), code = COALESCE($2, code) WHERE id = $3 RETURNING *',
      [name, code, id],
    );
    if (!department) throw httpError(404, 'Department not found');
    await this.access.addAuditLog(admin, `updated department ${department.name}`);
    return department;
  }

  async deleteDepartment(admin: any, id: string) {
    let department: any;
    try {
      department = await this.db.queryOne('DELETE FROM departments WHERE id = $1 RETURNING *', [id]);
    } catch (err) {
      if (err.code === '23503') throw httpError(409, 'Users or courses are still in this department. Move them first.');
      throw err;
    }
    if (!department) throw httpError(404, 'Department not found');
    await this.access.addAuditLog(admin, `deleted department ${department.name}`);
    return { message: 'Department deleted' };
  }

  getAllCourses() {
    return this.db.query(
      `SELECT c.*, u.name AS teacher_name, u.email AS teacher_email
       FROM courses c JOIN users u ON u.id = c.teacher_id
       ORDER BY c.id`,
    );
  }

  getAuditLogs() {
    return this.db.query(
      `SELECT l.*, u.name AS user_name, u.role AS user_role
       FROM audit_logs l LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.at DESC LIMIT 100`,
    );
  }

  getSecurityPolicy() {
    return this.policies.getPolicy();
  }

  async updateSecurityPolicy(admin: any, body: any) {
    const policy = await this.policies.getPolicy();
    const {
      violationWeights, mediumRiskScore, highRiskScore, defaultMaxViolations, bannedApps, bannedSites, closeBannedApps,
    } = body;

    if (violationWeights) {
      for (const type in violationWeights) {
        const weight = violationWeights[type];
        if (!(type in VIOLATION_WEIGHTS)) throw httpError(400, `Unknown violation type: ${type}`);
        if (typeof weight !== 'number' || weight < 0) throw httpError(400, 'Weight must be a positive number');
      }
      policy.violationWeights = { ...policy.violationWeights, ...violationWeights };
    }
    if (mediumRiskScore !== undefined) policy.mediumRiskScore = mediumRiskScore;
    if (highRiskScore !== undefined) policy.highRiskScore = highRiskScore;
    if (defaultMaxViolations !== undefined) policy.defaultMaxViolations = defaultMaxViolations;

    if (policy.mediumRiskScore >= policy.highRiskScore) {
      throw httpError(400, 'mediumRiskScore must be lower than highRiskScore');
    }

    // Allow / ban lists: send the whole new list (to allow an app, leave it out of bannedApps)
    if (bannedApps !== undefined) {
      checkTextList(bannedApps, 'bannedApps');
      policy.bannedApps = cleanAppList(bannedApps);
    }
    if (bannedSites !== undefined) {
      checkTextList(bannedSites, 'bannedSites');
      policy.bannedSites = cleanSiteList(bannedSites);
    }
    if (closeBannedApps !== undefined) {
      if (typeof closeBannedApps !== 'boolean') throw httpError(400, 'closeBannedApps must be true or false');
      policy.closeBannedApps = closeBannedApps;
    }

    await this.db.query(
      `UPDATE settings SET violation_weights = $1, medium_risk_score = $2, high_risk_score = $3, default_max_violations = $4,
         banned_apps = $5, banned_sites = $6, close_banned_apps = $7
       WHERE key = 'global'`,
      [JSON.stringify(policy.violationWeights), policy.mediumRiskScore, policy.highRiskScore, policy.defaultMaxViolations,
        JSON.stringify(policy.bannedApps), JSON.stringify(policy.bannedSites), policy.closeBannedApps],
    );
    await this.access.addAuditLog(admin, 'updated security policy');
    return this.policies.getPolicy();
  }
}
