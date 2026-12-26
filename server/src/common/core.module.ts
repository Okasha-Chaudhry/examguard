// Things every module needs. @Global() makes them available everywhere without importing.
import { Global, Module } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AccessService } from './access.service';
import { EventsGateway } from './events.gateway';
import { GradingService } from './grading.service';
import { MailService } from './mail.service';
import { PaperService } from './paper.service';
import { PolicyService } from './policy.service';
import { StorageService } from './storage.service';
import { TokenService } from './token.service';
import { ViolationsService } from './violations.service';

const shared = [
  DatabaseService, TokenService, AccessService, PolicyService, EventsGateway, GradingService, PaperService,
  ViolationsService, MailService, StorageService,
];

@Global()
@Module({ providers: shared, exports: shared })
export class CoreModule {}
