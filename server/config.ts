import { initialSite } from '../shared/site.ts';

export const publicOrigin = process.env.PAWDESK_ORIGIN
  ? new URL(process.env.PAWDESK_ORIGIN).origin : undefined;
export const demoEnabled = process.env.PAWDESK_DISABLE_DEMO !== '1';
export const operator = process.env.PAWDESK_OPERATOR?.trim() || initialSite.operator;
export const mailConfig = {
  key: process.env.RESEND_API_KEY,
  from: process.env.PAWDESK_MAIL_FROM,
  support: process.env.PAWDESK_SUPPORT_EMAIL,
};
export const recoveryEnabled = Boolean(mailConfig.key && mailConfig.from && publicOrigin);
