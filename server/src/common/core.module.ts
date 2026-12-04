// Things every module needs. @Global() makes them available everywhere without importing.
import { Global, Module } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AccessService } from './access.service';
import { EventsGateway } from './events.gateway';
import { GradingService } from './grading.service';
import { PaperService } from './paper.service';
import { PolicyService } from './policy.service';
import { TokenService } from './token.service';

const shared = [DatabaseService, TokenService, AccessService, PolicyService, EventsGateway, GradingService, PaperService];

@Global()
@Module({ providers: shared, exports: shared })
export class CoreModule {}
