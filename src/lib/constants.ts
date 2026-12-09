export const SECTORS = {
  EV: "ev",
  AGRICULTURE: "agriculture",
} as const;

export type Sector = (typeof SECTORS)[keyof typeof SECTORS];

export const SECTOR_LABELS: Record<Sector, string> = {
  ev: "EV Charging",
  agriculture: "Agriculture",
};

export const PAYMENT_STATUSES = {
  PENDING: "pending",
  ACTIVE: "active",
  DECLINED: "declined",
} as const;

export type PaymentStatus =
  (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES];

/** Minimum investment amount (whole numbers only) */
export const MIN_INVESTMENT_CAD = 10;

/** Fallback tenure for legacy / admin-adjustment rows without a selected plan */
export const PLAN_TENURE_MONTHS = 18;

/** Show renew banner this many days before ends_at */
export const PLAN_RENEWAL_NOTICE_DAYS = 10;

/** Daily profit rate on weekdays (Mon–Fri): 0.5% of principal (legacy admin overview) */
export const DAILY_PROFIT_RATE = 0.005;

/** Timezone used for profit calendar dates */
export const PROFIT_TIMEZONE = "America/Toronto";

export type InvestmentPlanId = "6m" | "1y" | "2y" | "3y" | "4y" | "5y";

export type InvestmentPlan = {
  id: InvestmentPlanId;
  label: string;
  months: number;
  multiplier: number;
};

/** Partner investment plans (mandatory on payment submit) */
export const INVESTMENT_PLANS: InvestmentPlan[] = [
  { id: "6m", label: "6 month plan (1.5x revenue)", months: 6, multiplier: 1.5 },
  { id: "1y", label: "1 year plan (2x revenue)", months: 12, multiplier: 2 },
  { id: "2y", label: "2 year plan (3x revenue)", months: 24, multiplier: 3 },
  { id: "3y", label: "3 year plan (4.5x revenue)", months: 36, multiplier: 4.5 },
  { id: "4y", label: "4 year plan (6x revenue)", months: 48, multiplier: 6 },
  { id: "5y", label: "5 year plan (8x revenue)", months: 60, multiplier: 8 },
];

export function getInvestmentPlan(
  planId: string | null | undefined
): InvestmentPlan | undefined {
  return INVESTMENT_PLANS.find((p) => p.id === planId);
}

export function formatPlanLabel(
  planId: string | null | undefined,
  multiplier?: number | null
): string {
  const plan = getInvestmentPlan(planId);
  if (plan) return plan.label;
  if (planId === "18m_legacy") return "Legacy 18 month plan";
  if (multiplier && multiplier > 0) return `Plan (${multiplier}x)`;
  return "Plan";
}

/** Referral commission: direct (L1) rate of approved investment */
export const REFERRAL_DIRECT_RATE = 0.05;

/** Referral commission: indirect (L2+) rate of approved investment */
export const REFERRAL_INDIRECT_RATE = 0.01;

/** Max commission depth without unlock */
export const REFERRAL_DEFAULT_MAX_DEPTH = 5;

/** Max commission depth when unlocked */
export const REFERRAL_UNLOCKED_MAX_DEPTH = 10;

/** Direct referrals required to unlock depth 10 */
export const REFERRAL_DIRECTS_TO_UNLOCK = 5;

/** Live payment destinations shown on Billing */
export const PAYMENT_INSTRUCTIONS = {
  bank: {
    label: "Local bank account",
    accountName: "JALEELA BIBI",
    bankName: "Meezan Bank",
    accountNumber: "02760107517674",
    iban: "PK12MEZN0002760107517674",
  },
  usdt: {
    label: "USDT wallet (TRC-20)",
    network: "TRC-20",
    address: "TMQcnAsZJFUdmCX5ZzQRYSe7dxmMrQ6GwJ",
    qrImageSrc: "/payments/usdt-trc20-qr.png",
  },
  referenceNote:
    "After transferring, submit the exact amount and a receipt screenshot below.",
} as const;

export const ROLES = {
  USER: "user",
  ADMIN: "admin",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];
