import { AccordionItemData } from '../components/common/Accordion';
import { ImageSlotKey } from './images';

export type FaqCategory = 'customers' | 'payments' | 'providers' | 'safety';

export interface CategorizedFaqItem extends AccordionItemData {
  category: FaqCategory;
}

export interface ServiceOverviewCard {
  id: string;
  title: string;
  desc: string;
  ctaLabel: string;
  href: string;
  slot: ImageSlotKey;
}

export interface ServiceDeepDive {
  id: string;
  eyebrow: string;
  title: string;
  lead: string;
  boxes: readonly [
    { heading: string; body: string },
    { heading: string; body: string },
  ];
  slot: ImageSlotKey;
  reversed?: boolean;
}

export const SERVICE_OVERVIEW_CARDS: readonly ServiceOverviewCard[] = [
  {
    id: 'shopping',
    title: 'Shopping',
    desc: 'Mudavadi & Chaka markets, Naivas groceries, chemist refills. Items settled at cost with receipts.',
    ctaLabel: 'Learn more →',
    href: '/services#shopping',
    slot: 'service_shopping',
  },
  {
    id: 'delivery',
    title: 'Delivery',
    desc: '2NK/4NTE stage pickups, auto spares, home parcels, and point-to-point courier drops.',
    ctaLabel: 'Learn more →',
    href: '/services#delivery',
    slot: 'service_delivery',
  },
  {
    id: 'documents',
    title: 'Document collection',
    desc: 'Town Hall permits, lands registry searches, school transcripts, and stamped court copies.',
    ctaLabel: 'Learn more →',
    href: '/services#documents',
    slot: 'service_documents',
  },
  {
    id: 'queueing',
    title: 'Queueing',
    desc: 'Early line standby at Huduma Centre, KRA, KPLC, and bank counters with turn alerts in chat.',
    ctaLabel: 'Learn more →',
    href: '/services#queueing',
    slot: 'service_queueing',
  },
];

export const SERVICE_DEEP_DIVES: readonly ServiceDeepDive[] = [
  {
    id: 'shopping',
    eyebrow: 'Shopping',
    title: 'Fresh produce, groceries and pharmacy runs',
    lead: 'Describe what you need. Your runner buys it and brings it to you. You pay the stall or shop for the goods, and pay the provider their fee directly.',
    boxes: [
      {
        heading: 'Good for',
        body: 'Mudavadi and Chaka market produce, supermarket restocks, prescription pickups.',
      },
      {
        heading: 'Tip',
        body: 'List quantities and brands, and confirm substitutions in chat.',
      },
    ],
    slot: 'service_shopping',
  },
  {
    id: 'delivery',
    eyebrow: 'Delivery',
    title: 'Parcels moved across your area',
    lead: 'Boda couriers and runners carry parcels, food and documents from pickup to drop-off. Choose standard, scheduled or Express.',
    boxes: [
      {
        heading: 'Good for',
        body: 'Business stock, bakery orders, spare parts, gifts and urgent documents.',
      },
      {
        heading: 'Express',
        body: 'Priority handling by providers who earned Express and opted in.',
      },
    ],
    slot: 'service_delivery',
    reversed: true,
  },
  {
    id: 'documents',
    eyebrow: 'Document collection',
    title: 'Permits, certificates and paperwork',
    lead: 'Skip the office trip. Your runner collects or submits documents and returns them intact. An optional completion photo gives you proof of handover.',
    boxes: [
      {
        heading: 'Good for',
        body: 'County permits, lands registry searches, school transcripts, stamped copies.',
      },
      {
        heading: 'Tip',
        body: 'Name the exact office and what to bring back, and share instructions in chat.',
      },
    ],
    slot: 'service_documents',
  },
  {
    id: 'queueing',
    eyebrow: 'Queueing',
    title: 'Hold your place, keep your day',
    lead: 'Your runner joins the line early and messages you as your turn gets close, so you arrive just in time.',
    boxes: [
      {
        heading: 'Good for',
        body: 'Huduma Centre, KRA desks, banks, KPLC and hospital registries.',
      },
      {
        heading: 'Scheduling',
        body: 'Book at least 4 hours ahead. Both of you get reminders at 24 hours and 1 hour before.',
      },
    ],
    slot: 'service_queueing',
    reversed: true,
  },
];

export const JOURNEY_STEPS = {
  customer: [
    {
      step: 'Step 1',
      title: 'Sign up free',
      desc: 'Create a free customer account with your name, email and password. Phone is optional.',
    },
    {
      step: 'Step 2',
      title: 'Browse or post',
      desc: 'Request a provider directly, or post an errand and get a ranked list of matches by service and area.',
    },
    {
      step: 'Step 3',
      title: 'Request & chat',
      desc: 'The provider accepts or declines. Once accepted, a private chat opens for stall or gate details.',
    },
    {
      step: 'Step 4',
      title: 'Confirm & rate',
      desc: 'Check optional proof photo, pay directly in Cash or M-Pesa (48h auto-confirm), and rate 1–5★.',
    },
  ],
  provider: [
    {
      step: 'Step 1',
      title: 'Register as runner',
      desc: 'Sign up with your Kenyan phone number - kept separate so provider tools stay sharp and uncluttered.',
    },
    {
      step: 'Step 2',
      title: 'Create your listing',
      desc: 'Choose one core service, one Nyeri area, and your standard KES 50–5,000 fee (optional Express tier).',
    },
    {
      step: 'Step 3',
      title: 'Accept & update status',
      desc: 'Accept jobs on your schedule, chat in real time, tap Start, and upload optional completion proof.',
    },
    {
      step: 'Step 4',
      title: 'Keep 90% & build merit',
      desc: 'Collect payment directly. Settle the flat 10% platform commission via one-tap M-Pesa STK Push.',
    },
  ],
} as const;

export const SAFEGUARDS = [
  {
    num: '1',
    title: 'Free for customers',
    desc: 'No platform fee for customers. You pay your runner directly.',
  },
  {
    num: '2',
    title: 'Zone & service matched',
    desc: 'Browse strictly by Shopping, Delivery, Document collection, or Queueing across Nyeri - only active local runners appear.',
  },
  {
    num: '3',
    title: 'Direct Cash or M-Pesa',
    desc: 'Pay your runner directly at handover. Providers keep 90% and settle 10% platform commission via M-Pesa STK Push.',
  },
  {
    num: '4',
    title: 'Party-only private chat',
    desc: 'Real-time messaging unlocks once accepted - keeping gate codes, stall details, and updates strictly between both sides.',
  },
  {
    num: '5',
    title: 'Re-match & 48h safety',
    desc: 'One-click re-match skips non-responders fast; completed errands carry optional proof photos and 48h auto-confirm.',
  },
  {
    num: '6',
    title: 'Merit-earned Express tier',
    desc: 'Urgent Express jobs (15-minute reply) require a 4.0★+ rating across 5+ errands or admin ID verification - never sold for cash.',
  },
] as const;

export const NYERI_ZONE_DETAILS = [
  {
    name: 'Nyeri CBD',
    desc: 'Huduma Centre queues, Town Hall permits, Kimathi Way banks, Naivas shopping, Mudavadi Market produce, and 2NK/4NTE parcel dispatch.',
  },
  {
    name: 'Karatina',
    desc: 'Karatina open-air market bulk produce, Sub-County Hospital records, town hardware pickups, municipal revenue office paperwork, and banking lines.',
  },
  {
    name: 'Ruringu',
    desc: 'Residential family grocery drop-offs, prescription deliveries from CBD chemists, school certificate transfers, and town-to-estate parcels.',
  },
  {
    name: 'Kamakwa',
    desc: 'Shopping centre errands, agrovet supplies, bakery & dairy runs, tailors & dry-cleaners pickups, and DeKUT nearby student deliveries.',
  },
  {
    name: 'Mukurweini',
    desc: 'Town market baskets, agricultural cooperative deliveries, nursery seedlings, local agrovet inputs, and sub-county office submissions.',
  },
  {
    name: 'Othaya',
    desc: 'Farm hardware runs, tea & dairy town dispatches, Sub-County hospital pickups, pharmacy orders for elders, and local Sacco stage parcels.',
  },
] as const;

export const HOME_FAQS: readonly AccordionItemData[] = [
  {
    id: 'home-faq-1',
    question: 'How do payments and fees work on Nyeri Errands Connect?',
    answer:
      'Customers pay KES 0 platform fees and settle the agreed runner fee directly via Cash or M-Pesa at handover (plus store receipts for shopping items). Providers keep 90% and clear their 10% platform commission via M-Pesa STK Push.',
  },
  {
    id: 'home-faq-2',
    question: 'Which Nyeri areas and errand types are supported?',
    answer:
      'We cover Nyeri CBD, Karatina, Ruringu, Kamakwa, Mukurweini, and Othaya across four focused categories: Shopping, Delivery, Document collection, and Queueing.',
  },
  {
    id: 'home-faq-3',
    question: 'Can one account both request and deliver errands?',
    answer:
      'No - every account holds a single immutable role (Customer or Provider) so workspaces stay focused and reviews remain authentic. Use a separate email if you wish to hold both accounts.',
  },
  {
    id: 'home-faq-4',
    question: 'How does Express 15-minute priority work?',
    answer:
      'Express eligibility cannot be bought. Runners need at least a 4.0★ average across 5+ rated errands, or admin ID verification, and fewer than 2 active strikes.',
  },
  {
    id: 'home-faq-5',
    question: 'What protects me if a runner does not respond or forgets confirmation?',
    answer:
      'Unanswered requests trigger automatic fallback notifications (15 minutes for Express, 1 hour 30 minutes for Standard) with 1-click re-match. Completed jobs auto-confirm after 48 hours if left open.',
  },
];

export const ALL_FAQS: readonly CategorizedFaqItem[] = [
  {
    id: 'faq-pay-1',
    category: 'payments',
    question: 'How do I pay for an errand?',
    answer:
      'Customers pay the provider directly outside the platform in cash or via M-Pesa upon completion. The platform never intercepts or holds customer errand fees.',
  },
  {
    id: 'faq-pay-3',
    category: 'payments',
    question: 'What does Nyeri Errands Connect charge?',
    answer:
      'Customers pay KES 0 platform fee. Providers accrue a 10% commission on the price they set for each confirmed errand and settle their balance via M-Pesa STK Push.',
  },
  {
    id: 'faq-cust-1',
    category: 'customers',
    question: 'What happens if a provider rejects or doesn’t reply?',
    answer:
      'Express requests flag unresponsive after 15 minutes (1 hour 30 minutes for Standard and Scheduled). You immediately see options to pick another provider or edit details, automatically excluding anyone who already passed.',
  },
  {
    id: 'faq-cust-4',
    category: 'customers',
    question: 'Can I cancel an errand after requesting?',
    answer:
      'Yes, customers can cancel any pending or accepted errand before work starts. Once an errand is In Progress, work is already underway.',
  },
  {
    id: 'faq-prov-1',
    category: 'providers',
    question: 'How do providers qualify for Express errands?',
    answer:
      'Express eligibility is earned automatically once a provider reaches an average rating of 4.0★ or higher across at least 5 rated errands, or via Admin ID verification, as long as they have fewer than 2 active strikes.',
  },
  {
    id: 'faq-safe-1',
    category: 'safety',
    question: 'Who can read my messages and see my name?',
    answer:
      'Only you and the provider on that errand can read your chat, and it closes automatically upon confirmation. Public peer screens show privacy-safe names (e.g., Grace M.).',
  },
];
