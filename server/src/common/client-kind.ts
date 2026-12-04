// Which program sent this request. The desktop app and the Chrome extension add the header
// "X-ExamGuard-Client: desktop/1.0.0" (or extension/1.0.0) to every request to the API.
// Note: a skilled student could fake this header. It stops normal students from simply
// opening the exam in a plain browser; the real protection is in the app's own checks.
import { Request } from 'express';
import { CLIENT_KINDS } from './constants';

export function getClientKind(req: Request) {
  const kind = String(req.get('X-ExamGuard-Client') || '').split('/')[0].toLowerCase();
  return CLIENT_KINDS.includes(kind) ? kind : 'browser';
}

// browser < extension < desktop. The desktop app is also fine when the extension is required.
export function clientAllowed(required: string, kind: string) {
  return CLIENT_KINDS.indexOf(kind) >= CLIENT_KINDS.indexOf(required);
}
