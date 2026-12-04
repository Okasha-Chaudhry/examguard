import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

// @Public(): this route needs no login (e.g. login and register)
export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

// @Roles('teacher', 'admin'): only these roles may use the route
export const ROLES = 'roles';
export const Roles = (...roles: string[]) => SetMetadata(ROLES, roles);

// @CurrentUser() user: the logged in user (put on the request by the AuthGuard)
export const CurrentUser = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest().user;
});
