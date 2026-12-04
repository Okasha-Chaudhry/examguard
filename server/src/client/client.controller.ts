// Settings for the ExamGuard desktop app and Chrome extension.
// Public on purpose: the apps download it before anyone logs in, and the lists are not secret.
import { Controller, Get, Module } from '@nestjs/common';
import { AI_BROWSER_EXTENSION_WORDS, AI_EDITOR_EXTENSIONS, LOCAL_LLM_PORTS } from '../common/constants';
import { Public } from '../common/decorators';
import { PolicyService } from '../common/policy.service';

@Controller('client')
export class ClientController {
  constructor(private policies: PolicyService) {}

  @Public()
  @Get('policy')
  async getPolicy() {
    const policy = await this.policies.getPolicy();
    return {
      bannedApps: policy.bannedApps,
      bannedSites: policy.bannedSites,
      closeBannedApps: policy.closeBannedApps,
      aiEditorExtensions: AI_EDITOR_EXTENSIONS,
      aiBrowserExtensionWords: AI_BROWSER_EXTENSION_WORDS,
      localLlmPorts: LOCAL_LLM_PORTS,
      checkEverySeconds: 10,
    };
  }
}

@Module({ controllers: [ClientController] })
export class ClientModule {}
