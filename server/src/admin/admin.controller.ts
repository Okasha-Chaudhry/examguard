import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators';
import { AdminService } from './admin.service';

@Controller('admin')
@Roles('admin') // every route below is only for admin
export class AdminController {
  constructor(private admin: AdminService) {}

  @Get('users')
  getUsers() {
    return this.admin.getUsers();
  }

  @Post('users')
  createUser(@CurrentUser() user: any, @Body() body: any) {
    return this.admin.createUser(user, body);
  }

  @Patch('users/:id')
  updateUser(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.admin.updateUser(user, id, body);
  }

  @Delete('users/:id')
  deleteUser(@CurrentUser() user: any, @Param('id') id: string) {
    return this.admin.deleteUser(user, id);
  }

  @Get('departments')
  getDepartments() {
    return this.admin.getDepartments();
  }

  @Post('departments')
  createDepartment(@CurrentUser() user: any, @Body() body: any) {
    return this.admin.createDepartment(user, body);
  }

  @Patch('departments/:id')
  updateDepartment(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.admin.updateDepartment(user, id, body);
  }

  @Delete('departments/:id')
  deleteDepartment(@CurrentUser() user: any, @Param('id') id: string) {
    return this.admin.deleteDepartment(user, id);
  }

  @Get('courses')
  getAllCourses() {
    return this.admin.getAllCourses();
  }

  @Get('audit-logs')
  getAuditLogs() {
    return this.admin.getAuditLogs();
  }

  @Get('security-policy')
  getSecurityPolicy() {
    return this.admin.getSecurityPolicy();
  }

  @Patch('security-policy')
  updateSecurityPolicy(@CurrentUser() user: any, @Body() body: any) {
    return this.admin.updateSecurityPolicy(user, body);
  }
}
