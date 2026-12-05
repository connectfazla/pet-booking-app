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
    title: 'Open Paw | Self-Hosted Pet Care Booking Software',
    description: 'Schedule pet grooming, dog walking, daycare, and pet sitting with Open Paw. Share a booking link and manage appointments and pet records from your phone.',
  },
  '/features': {
    title: 'Pet Care Scheduling and Booking Features | Open Paw',
    description: 'Explore the booking calendar, service menu, pet profiles, and care notes. See how pet parents request a visit and how you confirm or reschedule it.',
  },
  '/pricing': {
    title: 'Pet Care Booking Software Pricing | Open Paw',
    description: 'Compare monthly and annual pricing for Open Paw Studio. See what the pet care booking subscription includes and how trials and renewals work.',
  },
  '/help': {
    title: 'Booking Help and Workspace Support | Open Paw',
    description: 'Get help setting up your pet care workspace, publishing your booking page, and installing the mobile app. Contact Open Paw support with account or billing questions.',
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
