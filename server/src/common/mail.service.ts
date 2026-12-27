// Exam reminder and result emails through the Resend API (proposal 4.2, optional).
// Without RESEND_API_KEY in .env nothing is sent: the server works the same, emails are only skipped.
import { Injectable } from '@nestjs/common';

function escapeHtml(text: string) {
  return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

@Injectable()
export class MailService {
  get enabled() {
    return Boolean(process.env.RESEND_API_KEY);
  }

  // Send one email. Errors are only logged: an email problem must never break an exam action.
  async send(to: string, subject: string, lines: string[], link?: { url: string; label: string }) {
    if (!this.enabled || !to) return false;
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">
      <h2 style="color:#2563eb">ExamGuard</h2>
      ${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
      ${link ? `<p><a href="${escapeHtml(link.url)}" style="background:#2563eb;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${escapeHtml(link.label)}</a></p>` : ''}
      <p style="color:#666;font-size:12px">This is an automatic message from ExamGuard.</p></div>`;
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.MAIL_FROM || 'ExamGuard <onboarding@resend.dev>',
          to: [to],
          subject,
          html,
        }),
      });
      if (!res.ok) console.log('Email not sent:', res.status, await res.text());
      return res.ok;
    } catch (err) {
      console.log('Email not sent:', err.message);
      return false;
    }
  }

  // Send to many people one by one, without waiting (the API answers the teacher straight away)
  sendToAll(people: { email: string; name: string }[], subject: string, makeLines: (person: any) => string[]) {
    if (!this.enabled) return;
    (async () => {
      for (const person of people) await this.send(person.email, subject, makeLines(person));
    })();
  }
}
