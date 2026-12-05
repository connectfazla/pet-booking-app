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
  operator: 'Open Paw',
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
    title: 'Open Paw — Online booking for pet-care businesses',
    description: 'Give pet parents a booking link and keep every appointment, service, client and pet in one workspace.',
  },
  '/features': {
    title: 'Features — Open Paw',
    description: 'See how Open Paw connects online bookings, your calendar, services and pet records.',
  },
  '/pricing': {
    title: 'Pricing — Open Paw',
    description: 'One Open Paw plan for your pet-care business, with monthly and annual billing and a 14-day trial.',
  },
  '/help': {
    title: 'Help & contact — Open Paw',
    description: 'Find answers about setting up Open Paw, managing bookings, and contacting support.',
  },
  '/privacy': {
    title: 'Privacy policy — Open Paw',
    description: 'Learn how Open Paw handles account information, booking records, payment information, and privacy requests.',
  },
  '/terms': {
    title: 'Terms of service — Open Paw',
    description: 'Terms for using the Open Paw scheduling and booking service.',
  },
} as const;

export type MarketingPath = keyof typeof marketingPages;
