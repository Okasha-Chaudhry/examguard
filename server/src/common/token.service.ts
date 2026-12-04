import { Injectable } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { DatabaseService } from '../database/database.service';
import { httpError } from './http-error';

// Login tokens (JWT). Used by the AuthGuard (HTTP) and by the socket gateway.
@Injectable()
export class TokenService {
  constructor(private db: DatabaseService) {}

  createToken(user: any) {
    return jwt.sign({ userId: user.id, tokenVersion: user.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '8h' });
  }

  // Find the user who owns this token
  async getUserFromToken(token: string) {
    let data: any;
    try {
      data = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      throw httpError(401, 'Please log in');
    }
    if (!Number.isInteger(data.userId)) throw httpError(401, 'Please log in again');
    const user = await this.db.queryOne('SELECT * FROM users WHERE id = $1', [data.userId]);
    if (!user || !user.isActive) throw httpError(401, 'Account is not active');
    // After logout or a password change the version goes up, so this older token is refused
    if ((data.tokenVersion || 0) !== user.tokenVersion) throw httpError(401, 'You were logged out. Please log in again');
    return user;
  }
}
