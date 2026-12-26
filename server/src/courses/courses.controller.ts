import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { CoursesService } from './courses.service';

@Controller('courses')
export class CoursesController {
  constructor(private courses: CoursesService) {}

  @Get()
  getMyCourses(@CurrentUser() user: any) {
    return this.courses.getMyCourses(user);
  }

  @Post()
  @Roles('teacher')
  createCourse(@CurrentUser() user: any, @Body() body: any) {
    return this.courses.createCourse(user, body);
  }

  // Before ":id" routes, so "join" is not read as an id
  @Post('join')
  @Roles('student')
  joinCourse(@CurrentUser() user: any, @Body() body: any) {
    return this.courses.joinCourse(user, body);
  }

  @Patch(':id')
  @Roles('teacher', 'admin')
  updateCourse(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.courses.updateCourse(user, id, body);
  }

  @Delete(':id')
  @Roles('teacher', 'admin')
  deleteCourse(@CurrentUser() user: any, @Param('id') id: string) {
    return this.courses.deleteCourse(user, id);
  }

  @Get(':id/roster')
  @Roles('teacher', 'admin')
  getRoster(@CurrentUser() user: any, @Param('id') id: string) {
    return this.courses.getRoster(user, id);
  }

  @Patch(':id/students/:studentId')
  @Roles('teacher', 'admin')
  setSection(@CurrentUser() user: any, @Param('id') id: string, @Param('studentId') studentId: string, @Body() body: any) {
    return this.courses.setSection(user, id, studentId, body);
  }

  @Delete(':id/students/:studentId')
  @Roles('teacher', 'admin')
  removeStudent(@CurrentUser() user: any, @Param('id') id: string, @Param('studentId') studentId: string) {
    return this.courses.removeStudent(user, id, studentId);
  }
}
