import { Module } from '@nestjs/common';
import { AttemptsController } from './attempts.controller';
import { AttemptsService } from './attempts.service';
import { AutoSubmitService } from './auto-submit.service';

@Module({ controllers: [AttemptsController], providers: [AttemptsService, AutoSubmitService] })
export class AttemptsModule {}
