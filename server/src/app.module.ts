// The root module: joins all parts of the backend together
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AdminModule } from './admin/admin.module';
import { AnnouncementsModule } from './announcements/announcements.controller';
import { AssignmentsModule } from './assignments/assignments.module';
import { AttemptsModule } from './attempts/attempts.module';
import { AuthModule } from './auth/auth.module';
import { ClientModule } from './client/client.controller';
import { AuthGuard } from './common/auth.guard';
import { CoreModule } from './common/core.module';
import { CoursesModule } from './courses/courses.module';
import { ExamsModule } from './exams/exams.module';
import { PlagiarismModule } from './plagiarism/plagiarism.module';
import { ProctorModule } from './proctor/proctor.module';
import { QuestionsModule } from './questions/questions.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    ScheduleModule.forRoot(), // runs the @Cron jobs (auto-submit)
    CoreModule,
    AuthModule,
    AdminModule,
    CoursesModule,
    QuestionsModule,
    ExamsModule,
    AttemptsModule,
    ProctorModule,
    ReportsModule,
    AssignmentsModule,
    PlagiarismModule,
    ClientModule,
    AnnouncementsModule,
  ],
  // AuthGuard runs before every route: login required unless the route has @Public()
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
