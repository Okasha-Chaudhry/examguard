import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { AnnouncementsService } from './announcements.service';

@Controller('announcements')
export class AnnouncementsController {
  constructor(private announcements: AnnouncementsService) {}

  @Get()
  getAnnouncements(@CurrentUser() user: any, @Query('courseId') courseId: string) {
    return this.announcements.getAnnouncements(user, courseId);
  }

  @Post()
  @Roles('teacher', 'admin')
  createAnnouncement(@CurrentUser() user: any, @Body() body: any) {
    return this.announcements.createAnnouncement(user, body);
  }

  @Patch(':id')
  @Roles('teacher', 'admin')
  updateAnnouncement(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.announcements.updateAnnouncement(user, id, body);
  }

  @Delete(':id')
  @Roles('teacher', 'admin')
  deleteAnnouncement(@CurrentUser() user: any, @Param('id') id: string) {
    return this.announcements.deleteAnnouncement(user, id);
  }
}

@Module({ controllers: [AnnouncementsController], providers: [AnnouncementsService] })
export class AnnouncementsModule {}
