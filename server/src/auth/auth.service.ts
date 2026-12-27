// US-01: register, login, logout, profile and password
import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { AccessService } from '../common/access.service';
import { MailService } from '../common/mail.service';
import { httpError } from '../common/http-error';
import { TokenService } from '../common/token.service';
import { DatabaseService } from '../database/database.service';

// Never send passwordHash back to the client
export function publicUser(user: any) {
  return {
    id: user.id, name: user.name, email: user.email, role: user.role,
    rollNo: user.rollNo, departmentId: user.departmentId, isActive: user.isActive,
  };
}

export function cleanEmail(email: any) {
  return String(email).trim().toLowerCase();
}

@Injectable()
export class AuthService {
  constructor(
    private db: DatabaseService,
    private tokens: TokenService,
    private access: AccessService,
    private mail: MailService,
  ) {}

  // Anyone can register, but only as a student
  async register(body: any) {
    const { name, email, password, rollNo } = body;
    if (!name || !email || !password || !rollNo) throw httpError(400, 'name, email, password and rollNo are required');
    if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters');

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await this.db.queryOne(
      `INSERT INTO users (name, email, roll_no, password_hash, role)
       VALUES ($1, $2, $3, $4, 'student') RETURNING *`,
      [name, cleanEmail(email), rollNo, passwordHash],
    );
    return { token: this.tokens.createToken(user), user: publicUser(user) };
  }

  async login(body: any) {
    const { email, password } = body;
    if (!email || !password) throw httpError(400, 'email and password are required');

    const user = await this.db.queryOne('SELECT * FROM users WHERE email = $1', [cleanEmail(email)]);
    if (!user || !user.isActive) throw httpError(401, 'Invalid email or password');

    const isCorrect = await bcrypt.compare(String(password), user.passwordHash);
    if (!isCorrect) throw httpError(401, 'Invalid email or password');

    await this.access.addAuditLog(user, 'login');
    return { token: this.tokens.createToken(user), user: publicUser(user) };
  }

  // Logout: every token of this user stops working (on all devices)
  async logout(user: any) {
    await this.db.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [user.id]);
    await this.access.addAuditLog(user, 'logout');
    return { message: 'Logged out' };
  }

  // Edit own profile. Only the name: email, role and roll number are changed by the admin.
  async updateMe(user: any, body: any) {
    const name = String(body.name || '').trim();
    if (!name) throw httpError(400, 'name is required');
    const updated = await this.db.queryOne('UPDATE users SET name = $1 WHERE id = $2 RETURNING *', [name, user.id]);
    return publicUser(updated);
  }

  // Change own password. Logs out the other devices and gives this device a new token.
  async changePassword(user: any, body: any) {
    const { currentPassword, newPassword } = body;
    if (!currentPassword || !newPassword) throw httpError(400, 'currentPassword and newPassword are required');
    if (String(newPassword).length < 8) throw httpError(400, 'Password must be at least 8 characters');

    const isCorrect = await bcrypt.compare(String(currentPassword), user.passwordHash);
    if (!isCorrect) throw httpError(400, 'Current password is wrong');

    const passwordHash = await bcrypt.hash(String(newPassword), 10);
    const updated = await this.db.queryOne(
      'UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2 RETURNING *',
      [passwordHash, user.id],
    );
    await this.access.addAuditLog(updated, 'changed password');
    return { token: this.tokens.createToken(updated), user: publicUser(updated) };
  }

  // Forgot password: email a one-time reset link (valid 30 minutes).
  // The answer is the same whether the email exists or not, so nobody can test which emails are registered.
  async forgotPassword(body: any) {
    if (!body.email) throw httpError(400, 'email is required');
    const message = 'If an account exists for this email, a reset link has been sent to it.';
    const user = await this.db.queryOne('SELECT * FROM users WHERE email = $1 AND is_active', [cleanEmail(body.email)]);
    if (user && this.mail.enabled) {
      const token = crypto.randomBytes(32).toString('hex');
      await this.db.query(
        `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '30 minutes')`,
        [user.id, hashToken(token)],
      );
      // The link always points at our own frontend (from the server settings), never at a URL sent by the client
      const frontend = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
      this.mail.send(
        user.email,
        'Reset your ExamGuard password',
        [`Hello ${user.name},`, 'Someone asked to reset your ExamGuard password. The link below works once and expires in 30 minutes.',
          'If it was not you, ignore this email: your password stays the same.'],
        { url: `${frontend}/reset-password?token=${token}`, label: 'Choose a new password' },
      );
      await this.access.addAuditLog(user, 'requested a password reset');
    }
    return { message, emailEnabled: this.mail.enabled };
  }

  // Set a new password with the token from the email. Logs the user out everywhere.
  async resetPassword(body: any) {
    const { token, password } = body;
    if (!token || !password) throw httpError(400, 'token and password are required');
    if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters');

    const reset = await this.db.queryOne(
      'SELECT * FROM password_resets WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()',
      [hashToken(String(token))],
    );
    if (!reset) throw httpError(400, 'This reset link is invalid or has expired. Ask for a new one.');

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await this.db.queryOne(
      'UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2 RETURNING *',
      [passwordHash, reset.userId],
    );
    await this.db.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [reset.userId]);
    await this.access.addAuditLog(user, 'reset password with email link');
    return { message: 'Password changed. You can sign in now.' };
  }
}

function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
