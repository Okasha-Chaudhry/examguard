import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { ProctorService } from './proctor.service';

@Controller()
@Roles('teacher', 'admin')
export class ProctorController {
  constructor(private proctor: ProctorService) {}

  // Block / resume / submit one student's exam
  @Post('attempts/:id/block')
  @HttpCode(200)
  blockAttempt(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.proctor.blockAttempt(user, id, body);
  }

  @Post('attempts/:id/resume')
  @HttpCode(200)
  resumeAttempt(@CurrentUser() user: any, @Param('id') id: string) {
    return this.proctor.resumeAttempt(user, id);
  }

  @Post('attempts/:id/force-submit')
  @HttpCode(200)
  forceSubmit(@CurrentUser() user: any, @Param('id') id: string) {
    return this.proctor.forceSubmit(user, id);
  }

  // Attendance for one exam
  @Get('exams/:id/attendance')
  getAttendance(@CurrentUser() user: any, @Param('id') id: string) {
    return this.proctor.getAttendance(user, id);
  }

  @Put('exams/:id/attendance')
  setAttendance(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.proctor.setAttendance(user, id, body);
  }
}
