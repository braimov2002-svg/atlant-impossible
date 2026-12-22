import type { Bindings } from './db';

/** Mail from universities to <student's name>@INBOX_DOMAIN. */
export async function onEmail(message: ForwardableEmailMessage, _env: Bindings): Promise<void> {
  message.setReject('Unknown address');
}
