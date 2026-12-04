import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { Response } from 'express';

// Every error thrown in a controller or service ends up here.
// The answer is always { message } with a fitting status code.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(err: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    let message = err.message;

    if (err instanceof HttpException) {
      status = err.getStatus();
      const body: any = err.getResponse();
      message = typeof body === 'string' ? body : [].concat(body.message).join(', ');
    } else if (err.status || err.statusCode) {
      status = err.status || err.statusCode; // e.g. a request body that is not valid JSON
    }

    // PostgreSQL error codes, see https://www.postgresql.org/docs/current/errcodes-appendix.html
    if (err.code === '23505') { // duplicate value in a UNIQUE column
      status = 409;
      message = 'This record already exists';
    }
    if (err.code === '23502') { // NOT NULL column left empty
      status = 400;
      message = `${err.column} is required`;
    }
    if (['23514', '22P02', '22003', '22007', '22008'].includes(err.code)) {
      status = 400; // CHECK failed, or wrong type (e.g. "abc" as an id, or a bad date)
      message = 'Some of the values are not valid';
    }
    if (err.code === '23503') { // foreign key points to a row that does not exist
      status = 400;
      message = 'A linked record does not exist';
    }
    if (status === 500) {
      console.log(err);
      message = 'Something went wrong on the server';
    }
    res.status(status).json({ message });
  }
}
