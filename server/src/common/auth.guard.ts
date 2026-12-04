import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC, ROLES } from './decorators';
import { httpError } from './http-error';
import { TokenService } from './token.service';

// Runs before every route (registered in app.module.ts).
// 1. Checks the token in the header "Authorization: Bearer <token>" -> 401 if missing or wrong
// 2. Checks the role from @Roles(...)                                 -> 403 if not allowed
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private tokens: TokenService) {}

  async canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest();
    const token = String(req.headers.authorization || '').replace('Bearer ', '');
    req.user = await this.tokens.getUserFromToken(token);

    const roles = this.reflector.getAllAndOverride<string[]>(ROLES, targets);
    if (roles && !roles.includes(req.user.role)) throw httpError(403, 'You are not allowed to do this');
    return true;
  }
}
