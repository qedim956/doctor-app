// Content and flags for the onboarding flow.

export interface Testimonial {
  quote: string;
  author: string;
}
export interface Stat {
  value: string;
  label: string;
}

/** Real, verifiable content only. While both lists are empty the social-proof step is skipped. */
export const socialProof: { testimonials: readonly Testimonial[]; stats: readonly Stat[] } = {
  testimonials: [],
  stats: [],
};

export function hasSocialProof(): boolean {
  return socialProof.testimonials.length > 0 || socialProof.stats.length > 0;
}

export const features = {
  /** Paywall step (14). Off until pricing and Pro features exist. */
  paywall: false,
} as const;

export const paywall: {
  benefits: readonly string[];
  yearlyPrice: string | null;
  termsUrl: string | null;
  privacyUrl: string | null;
} = {
  benefits: [],
  yearlyPrice: null,
  termsUrl: null,
  privacyUrl: null,
};
