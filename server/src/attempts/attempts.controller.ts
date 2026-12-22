import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { CurrentUser, Roles } from '../common/decorators';
import { AttemptsService } from './attempts.service';

@Controller()
@Roles('student')
export class AttemptsController {
  constructor(private attempts: AttemptsService) {}

  @Post('exams/:id/start')
  @HttpCode(200)
  startExam(@CurrentUser() user: any, @Param('id') id: string, @Req() req: Request) {
    return this.attempts.startExam(user, id, req);
  }

  @Get('attempts/:id')
  getAttempt(@CurrentUser() user: any, @Param('id') id: string) {
    return this.attempts.getAttempt(user, id);
  }

  @Post('attempts/:id/autosave')
  @HttpCode(200)
  autoSave(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any, @Req() req: Request) {
    return this.attempts.autoSave(user, id, body, req);
  }

  @Post('attempts/:id/submit')
  @HttpCode(200)
  submitExam(@CurrentUser() user: any, @Param('id') id: string, @Req() req: Request) {
    return this.attempts.submitExam(user, id, req);
  }

  @Post('attempts/:id/snapshots')
  uploadSnapshot(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any, @Req() req: Request) {
    return this.attempts.uploadSnapshot(user, id, body, req);
  }

  // Same path as the sequence diagram
  @Post('violation')
  reportViolation(@CurrentUser() user: any, @Body() body: any) {
    return this.attempts.reportViolation(user, body);
  }
}
