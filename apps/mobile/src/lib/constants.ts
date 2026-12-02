// Product constants — keep in sync with apps/web/src/lib/constants.ts
// FREE_QUESTION_LIMIT must match FREE_QUESTION_LIMIT in apps/api/src/handlers/auth.rs

/** Lifetime free questions per (non-activated) account. */
export const FREE_QUESTION_LIMIT = 5;

/** Activation price in naira (display). */
export const ACTIVATION_PRICE_NGN = 3000;

/** Activation price in kobo (payment API). */
export const ACTIVATION_PRICE_KOBO = 300_000;

/** Formats the price for display, e.g. "₦3,000". */
export const formatPrice = (naira: number = ACTIVATION_PRICE_NGN): string =>
  `₦${naira.toLocaleString('en-NG')}`;
