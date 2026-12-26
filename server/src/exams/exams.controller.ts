import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { ExamsService } from './exams.service';

@Controller('exams')
export class ExamsController {
  constructor(private exams: ExamsService) {}

  @Get()
  getExams(@CurrentUser() user: any, @Query('courseId') courseId: string) {
    return this.exams.getExams(user, courseId);
  }

  @Post()
  @Roles('teacher', 'admin')
  createExam(@CurrentUser() user: any, @Body() body: any) {
    return this.exams.createExam(user, body);
  }

  @Patch(':id')
  @Roles('teacher', 'admin')
  updateExam(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.exams.updateExam(user, id, body);
  }

  @Delete(':id')
  @Roles('teacher', 'admin')
  deleteExam(@CurrentUser() user: any, @Param('id') id: string) {
    return this.exams.deleteExam(user, id);
  }

  @Post(':id/publish')
  @Roles('teacher', 'admin')
  @HttpCode(200)
  publishExam(@CurrentUser() user: any, @Param('id') id: string) {
    return this.exams.publishExam(user, id);
  }

  @Get(':id/monitor')
  @Roles('teacher', 'admin')
  getMonitor(@CurrentUser() user: any, @Param('id') id: string) {
    return this.exams.getMonitor(user, id);
  }

  @Get(':id/results')
  @Roles('teacher', 'admin')
  getResults(@CurrentUser() user: any, @Param('id') id: string) {
    return this.exams.getResults(user, id);
  }

  @Post(':id/withdraw-results')
  @Roles('teacher', 'admin')
  @HttpCode(200)
  withdrawResults(@CurrentUser() user: any, @Param('id') id: string) {
    return this.exams.withdrawResults(user, id);
  }

  @Post(':id/publish-results')
  @Roles('teacher', 'admin')
  @HttpCode(200)
  publishResults(@CurrentUser() user: any, @Param('id') id: string) {
    return this.exams.publishResults(user, id);
  }
}
