import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { PlagiarismService } from './plagiarism.service';

// Add ?threshold=60 to flag only pairs that are at least 60% alike (default 50)
@Controller()
@Roles('teacher', 'admin')
export class PlagiarismController {
  constructor(private plagiarism: PlagiarismService) {}

  @Get('assignments/:id/plagiarism')
  checkAssignment(@CurrentUser() user: any, @Param('id') id: string, @Query('threshold') threshold: string) {
    return this.plagiarism.checkAssignment(user, id, threshold);
  }

  @Get('exams/:id/plagiarism')
  checkExam(@CurrentUser() user: any, @Param('id') id: string, @Query('threshold') threshold: string) {
    return this.plagiarism.checkExam(user, id, threshold);
  }
}
