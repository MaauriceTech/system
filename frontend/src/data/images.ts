export interface ImageDescriptor {
  src: string;
  alt: string;
  width: number;
  height: number;
  preload?: boolean;
}

export type ImageSlotKey =
  | 'hero'
  | 'hero_courier'
  | 'hero_bg_nyeri'
  | 'hero_dispatch'
  | 'about'
  | 'about_us'
  | 'service_shopping'
  | 'service_delivery'
  | 'service_documents'
  | 'service_queueing'
  | 'providers_section'
  | 'cta_highlands'
  | 'auth_panel'
  | 'empty_errands'
  | 'empty_providers';

export const IMAGE_REGISTRY: Record<ImageSlotKey, ImageDescriptor> = {
  hero: {
    src: '/images/hero-nyeri.svg',
    alt: 'Lush green landscape of Mount Kenya highlands and morning mist over Nyeri County',
    width: 1920,
    height: 1080,
    preload: true,
  },
  hero_courier: {
    src: '/images/real/hero-courier.jpg',
    alt: 'Verified Nyeri Errands Connect courier smiling with delivery parcel',
    width: 1024,
    height: 768,
    preload: true,
  },
  hero_bg_nyeri: {
    src: '/images/hero-bg-nyeri.jpg',
    alt: 'Scenic morning view across Nyeri town and Mount Kenya',
    width: 1376,
    height: 768,
  },
  hero_dispatch: {
    src: '/images/real/hero-dispatch.jpg',
    alt: 'Boda courier overlooking highland tea slopes in Nyeri',
    width: 1024,
    height: 768,
  },
  about: {
    src: '/images/real/about-handover.jpg',
    alt: 'Verified local errand runner in green polo handing over parcel to a customer along a jacaranda-lined street in Nyeri town',
    width: 1024,
    height: 768,
  },
  about_us: {
    src: '/images/real/about-us.jpg',
    alt: 'Trusted runner completing direct customer handover along Kimathi Way in Nyeri',
    width: 1024,
    height: 768,
  },
  service_shopping: {
    src: '/images/real/service-shopping.jpg',
    alt: 'Verified errand runner on Kimathi Way in Nyeri carrying chemist prescriptions, retail shopping, and market produce in a kiondo',
    width: 1024,
    height: 768,
  },
  service_delivery: {
    src: '/images/real/service-delivery.jpg',
    alt: 'Boda boda courier delivery rider handing over package in Nyeri',
    width: 1024,
    height: 768,
  },
  service_documents: {
    src: '/images/real/service-documents.jpg',
    alt: 'Official county document collection and permit clearance in Nyeri',
    width: 1024,
    height: 768,
  },
  service_queueing: {
    src: '/images/real/service-queueing.jpg',
    alt: 'Orderly queue spot holding and line standby at Huduma Centre Nyeri',
    width: 1024,
    height: 768,
  },
  providers_section: {
    src: '/images/providers-working.jpg',
    alt: 'Experienced local errand providers and riders ready for service in Nyeri',
    width: 1920,
    height: 1080,
  },
  cta_highlands: {
    src: '/images/cta-nyeri-hills.svg',
    alt: 'Rolling tea hills and Mount Kenya foothills in Nyeri County',
    width: 1920,
    height: 800,
  },
  auth_panel: {
    src: '/images/real/auth-side-panel.jpg',
    alt: 'Professional local errand runner with motorbike in Nyeri County highlands',
    width: 896,
    height: 1195,
  },
  empty_errands: {
    src: '/images/empty-errands.svg',
    alt: 'No errands found illustration',
    width: 600,
    height: 400,
  },
  empty_providers: {
    src: '/images/empty-providers.svg',
    alt: 'No providers matching criteria illustration',
    width: 600,
    height: 400,
  },
};

