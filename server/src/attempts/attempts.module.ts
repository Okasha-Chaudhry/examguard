import { Module } from '@nestjs/common';
import { AttemptsController } from './attempts.controller';
import { AttemptsService } from './attempts.service';
import { AutoSubmitService } from './auto-submit.service';
import { ViolationService } from './violation.service';

@Module({ controllers: [AttemptsController], providers: [AttemptsService, ViolationService, AutoSubmitService] })
export class AttemptsModule {}
