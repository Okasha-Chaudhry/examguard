import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { QuestionsService } from './questions.service';

@Controller('banks')
@Roles('teacher', 'admin')
export class QuestionsController {
  constructor(private questions: QuestionsService) {}

  // ---------- Question banks ----------

  @Get()
  getBanks(@CurrentUser() user: any, @Query('courseId') courseId: string) {
    return this.questions.getBanks(user, courseId);
  }

  @Post()
  createBank(@CurrentUser() user: any, @Body() body: any) {
    return this.questions.createBank(user, body);
  }

  @Patch(':id')
  updateBank(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.questions.updateBank(user, id, body);
  }

  @Delete(':id')
  deleteBank(@CurrentUser() user: any, @Param('id') id: string) {
    return this.questions.deleteBank(user, id);
  }

  // ---------- Questions ----------

  @Get(':id/questions')
  getQuestions(@CurrentUser() user: any, @Param('id') id: string) {
    return this.questions.getQuestions(user, id);
  }

  @Post(':id/questions')
  addQuestion(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.questions.addQuestion(user, id, body);
  }

  @Patch('questions/:questionId')
  updateQuestion(@CurrentUser() user: any, @Param('questionId') questionId: string, @Body() body: any) {
    return this.questions.updateQuestion(user, questionId, body);
  }

  @Delete('questions/:questionId')
  deleteQuestion(@CurrentUser() user: any, @Param('questionId') questionId: string) {
    return this.questions.deleteQuestion(user, questionId);
  }
}
