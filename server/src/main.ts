// Starting point of the backend
import * as dotenv from 'dotenv';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { UPLOADS_DIR } from './common/storage.service';
import { DatabaseService } from './database/database.service';

dotenv.config({ quiet: true }); // read .env

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });

  app.setGlobalPrefix('api'); // every route starts with /api
  app.enableCors(); // allows the React frontend to call this API
  app.useBodyParser('json', { limit: '2mb' }); // webcam images are sent as JSON

  // A body that is not valid JSON (or too big) gets a normal { message } answer
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (err.type === 'entity.too.large') {
      res.status(413).json({ message: 'The request is too large (max 2 MB)' });
    } else {
      res.status(400).json({ message: 'The request body is not valid JSON' });
    }
  });
  // If a request has no body, use an empty object
  app.use((req: Request, res: Response, next: NextFunction) => {
    req.body = req.body || {};
    next();
  });
  app.useGlobalFilters(new AllExceptionsFilter());
  // Webcam snapshots saved on this server when Cloudinary is not set up
  app.useStaticAssets(UPLOADS_DIR, { prefix: '/uploads/' });
  app.set('trust proxy', true); // correct https links behind Render / Vercel

  // Connect and create the tables before taking requests
  await app.get(DatabaseService).connect();

  const port = process.env.PORT || 5000;
  await app.listen(port);
  console.log(`Server running on http://localhost:${port}`);
}

bootstrap().catch((err) => {
  console.log('Server could not start:', err.message);
  process.exit(1);
});
