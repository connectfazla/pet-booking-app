export const trialDays = 14;
export const termsRevision = '1.0';
export const billingIntervals = ['month', 'year'] as const;
export type BillingInterval = (typeof billingIntervals)[number];

export const launchPrices: Record<BillingInterval, number> = { month: 2900, year: 29000 };

export interface SiteConfig {
  prices: Record<BillingInterval, number> | null;
  billingEnabled: boolean;
  demoEnabled: boolean;
  recoveryEnabled: boolean;
  operator: string;
}

export const initialSite: SiteConfig = {
  prices: launchPrices,
  billingEnabled: false,
  demoEnabled: true,
  recoveryEnabled: false,
  operator: 'Pawdesk',
};

export interface BillingInfo {
  enabled: boolean;
  access: boolean;
  trialEnds: number | null;
  subscription: string | null;
  interval: BillingInterval | null;
  endsAt: number | null;
  canManage: boolean;
}

export const marketingPages = {
  '/': {
    title: 'Pawdesk — Online booking for pet-care businesses',
    description: 'Give pet parents a booking link and keep every appointment, service, client and pet in one workspace.',
  },
  '/features': {
    title: 'Features — Pawdesk',
    description: 'See how Pawdesk connects online bookings, your calendar, services and pet records.',
  },
  '/pricing': {
    title: 'Pricing — Pawdesk',
    description: 'One Pawdesk plan for your pet-care business, with monthly and annual billing and a 14-day trial.',
  },
  '/help': {
    title: 'Help & contact — Pawdesk',
    description: 'Find answers about setting up Pawdesk, managing bookings, and contacting support.',
  },
  '/privacy': {
    title: 'Privacy policy — Pawdesk',
    description: 'Learn how Pawdesk handles account information, booking records, payment information, and privacy requests.',
  },
  '/terms': {
    title: 'Terms of service — Pawdesk',
    description: 'Terms for using the Pawdesk scheduling and booking service.',
  },
} as const;

export type MarketingPath = keyof typeof marketingPages;
