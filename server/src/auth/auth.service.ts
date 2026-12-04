// US-01: register, login, logout, profile and password
import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AccessService } from '../common/access.service';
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
  constructor(private db: DatabaseService, private tokens: TokenService, private access: AccessService) {}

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
}
