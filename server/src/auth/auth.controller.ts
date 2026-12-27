import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { CurrentUser, Public } from '../common/decorators';
import { AuthService, publicUser } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() body: any) {
    return this.auth.register(body);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: any) {
    return this.auth.login(body);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() body: any) {
    return this.auth.forgotPassword(body);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  resetPassword(@Body() body: any) {
    return this.auth.resetPassword(body);
  }

  @Get('me')
  me(@CurrentUser() user: any) {
    return publicUser(user);
  }

  @Patch('me')
  updateMe(@CurrentUser() user: any, @Body() body: any) {
    return this.auth.updateMe(user, body);
  }

  @Patch('password')
  changePassword(@CurrentUser() user: any, @Body() body: any) {
    return this.auth.changePassword(user, body);
  }

  @Post('logout')
  @HttpCode(200)
  logout(@CurrentUser() user: any) {
    return this.auth.logout(user);
  }
}
