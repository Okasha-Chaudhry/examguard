import { Body, Controller, Delete, Get, Param, Patch, Res } from '@nestjs/common';
import { Response } from 'express';
import { CurrentUser, Roles } from '../common/decorators';
import { ReportsService } from './reports.service';

@Controller()
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get('attempts/:id/report')
  @Roles('teacher', 'admin')
  getReport(@CurrentUser() user: any, @Param('id') id: string) {
    return this.reports.buildReport(user, id);
  }

  // @Res(): we write the file to the response ourselves
  @Get('attempts/:id/pdf')
  @Roles('teacher', 'admin')
  downloadPdf(@CurrentUser() user: any, @Param('id') id: string, @Res() res: Response) {
    return this.reports.downloadPdf(user, id, res);
  }

  @Get('exams/:id/excel')
  @Roles('teacher', 'admin')
  downloadExcel(@CurrentUser() user: any, @Param('id') id: string, @Res() res: Response) {
    return this.reports.downloadExcel(user, id, res);
  }

  @Patch('attempts/:id/grade')
  @Roles('teacher', 'admin')
  gradeShortAnswers(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.reports.gradeShortAnswers(user, id, body);
  }

  @Patch('attempts/:id/risk')
  @Roles('teacher', 'admin')
  overrideRisk(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.reports.overrideRisk(user, id, body);
  }

  @Patch('violations/:id')
  @Roles('teacher', 'admin')
  reviewViolation(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.reports.reviewViolation(user, id, body);
  }

  @Patch('snapshots/:id')
  @Roles('teacher', 'admin')
  flagSnapshot(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.reports.flagSnapshot(user, id, body);
  }

  @Delete('attempts/:id/violations')
  @Roles('admin')
  purgeViolations(@CurrentUser() user: any, @Param('id') id: string) {
    return this.reports.purgeViolations(user, id);
  }

  @Delete('attempts/:id')
  @Roles('admin')
  resetAttempt(@CurrentUser() user: any, @Param('id') id: string) {
    return this.reports.resetAttempt(user, id);
  }

  @Get('results/me')
  @Roles('student')
  getMyResults(@CurrentUser() user: any) {
    return this.reports.getMyResults(user);
  }
}
