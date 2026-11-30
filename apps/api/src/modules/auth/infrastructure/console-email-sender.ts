import { Logger } from '@nestjs/common';
import type { Email, EmailSender } from '../application/ports.js';

/**
 * Dev adapter: prints the email to the API log instead of sending it.
 * TODO(deploy): replace with a real provider (Resend/SMTP) behind the same EmailSender port.
 */
export class ConsoleEmailSender implements EmailSender {
  private readonly logger = new Logger('Email');

  async send(email: Email): Promise<void> {
    this.logger.log(`\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n`);
  }
}
