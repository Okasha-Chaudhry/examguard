import { HttpException } from '@nestjs/common';

// Make an error with a status code, e.g. throw httpError(404, 'Exam not found').
// Nest turns it into the response { message: 'Exam not found' } (see all-exceptions.filter.ts).
export function httpError(status: number, message: string) {
  return new HttpException(message, status);
}
