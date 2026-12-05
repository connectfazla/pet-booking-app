import { initialSite } from '../shared/site.ts';

// Existing self-hosted installations can keep their original environment.
export function setting(name: string) {
  return process.env[`OPEN_PAW_${name}`] ?? process.env[`PAWDESK_${name}`];
}

const origin = setting('ORIGIN');
export const publicOrigin = origin ? new URL(origin).origin : undefined;
export const demoEnabled = setting('DISABLE_DEMO') !== '1';
export const operator = setting('OPERATOR')?.trim() || initialSite.operator;
export const mailConfig = {
  key: process.env.RESEND_API_KEY,
  from: setting('MAIL_FROM'),
  support: setting('SUPPORT_EMAIL'),
};
export const recoveryEnabled = Boolean(mailConfig.key && mailConfig.from && publicOrigin);
