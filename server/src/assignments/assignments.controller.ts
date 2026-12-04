import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { AssignmentsService } from './assignments.service';

@Controller()
export class AssignmentsController {
  constructor(private assignments: AssignmentsService) {}

  // ---------- Teacher and student ----------

  @Get('assignments')
  getAssignments(@CurrentUser() user: any, @Query('courseId') courseId: string) {
    return this.assignments.getAssignments(user, courseId);
  }

  // ---------- Teacher ----------

  @Post('assignments')
  @Roles('teacher', 'admin')
  createAssignment(@CurrentUser() user: any, @Body() body: any) {
    return this.assignments.createAssignment(user, body);
  }

  @Patch('assignments/:id')
  @Roles('teacher', 'admin')
  updateAssignment(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.assignments.updateAssignment(user, id, body);
  }

  @Delete('assignments/:id')
  @Roles('teacher', 'admin')
  deleteAssignment(@CurrentUser() user: any, @Param('id') id: string) {
    return this.assignments.deleteAssignment(user, id);
  }

  @Post('assignments/:id/publish')
  @Roles('teacher', 'admin')
  @HttpCode(200)
  publishAssignment(@CurrentUser() user: any, @Param('id') id: string) {
    return this.assignments.publishAssignment(user, id);
  }

  @Get('assignments/:id/submissions')
  @Roles('teacher', 'admin')
  getSubmissions(@CurrentUser() user: any, @Param('id') id: string) {
    return this.assignments.getSubmissions(user, id);
  }

  @Post('assignments/:id/publish-results')
  @Roles('teacher', 'admin')
  @HttpCode(200)
  publishResults(@CurrentUser() user: any, @Param('id') id: string) {
    return this.assignments.publishResults(user, id);
  }

  @Post('submissions/:id/ai-grade')
  @Roles('teacher', 'admin')
  @HttpCode(200)
  aiGradeSubmission(@CurrentUser() user: any, @Param('id') id: string) {
    return this.assignments.aiGradeSubmission(user, id);
  }

  @Patch('submissions/:id/approve')
  @Roles('teacher', 'admin')
  approveSubmission(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.assignments.approveSubmission(user, id, body);
  }

  // ---------- Student ----------

  @Post('assignments/:id/submit')
  @Roles('student')
  submitAssignment(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.assignments.submitAssignment(user, id, body);
  }

  @Get('assignments/:id/my-submission')
  @Roles('student')
  getMySubmission(@CurrentUser() user: any, @Param('id') id: string) {
    return this.assignments.getMySubmission(user, id);
  }
}
