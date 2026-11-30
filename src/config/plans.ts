/**
 * Ledgerly central plan & entitlement configuration.
 *
 * This file is the single source of truth for Starter vs. Pro plan limits,
 * pricing, and capabilities. UI pages (e.g. /pricing) and runtime checks
 * (workspace creation, imports, exports, analytics) all read from here so
 * limits can never drift between the marketing page and the enforcement code.
 *
 * New/unupgraded accounts default to 'starter' unless an active 'pro'
 * entitlement is present.
 */

export type PlanId = 'starter' | 'pro';

export interface PlanConfig {
  id: PlanId;
  name: string;
  description: string;
  monthlyPrice: number; // USD
  annualPrice: number; // USD
  monthlySavings: number; // USD saved per year vs monthly billing
  priceIdMonthly: string; // Live Paddle price ID (monthly)
  priceIdAnnual: string; // Live Paddle price ID (annual)
  // Limits & capabilities
  maxWorkspaces: number;
  maxMonthlyImportedRows: number; // configurable import cap
  allowedExportFormats: Array<'csv' | 'json' | 'xlsx'>;
  advancedAnalytics: boolean;
  prioritySupport: boolean;
}

export const PLAN_CONFIGS: Record<PlanId, PlanConfig> = {
  starter: {
    id: 'starter',
    name: 'Starter',
    description: 'For founders getting their ledgers in order.',
    monthlyPrice: 15,
    annualPrice: 150,
    monthlySavings: 30, // $180/yr monthly vs $150/yr annual
    priceIdMonthly: 'pri_01m8q359ydggakhy2frwctjz4b',
    priceIdAnnual: 'pri_01m8q379eaenwgwvwz1bcchgrn',
    maxWorkspaces: 1,
    maxMonthlyImportedRows: 1500,
    allowedExportFormats: ['csv', 'json'],
    advancedAnalytics: false,
    prioritySupport: false,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    description: 'For growing teams managing multiple ledgers.',
    monthlyPrice: 29,
    annualPrice: 249,
    monthlySavings: 99, // $348/yr monthly vs $249/yr annual
    priceIdMonthly: 'pri_01m8q36fhavmktt2hxmbh7e76g',
    priceIdAnnual: 'pri_01m8q37x7b3hsskp5echzn1s9p',
    maxWorkspaces: 10,
    maxMonthlyImportedRows: 50000,
    allowedExportFormats: ['xlsx', 'csv', 'json'],
    advancedAnalytics: true,
    prioritySupport: true,
  },
} as const;

export const DEFAULT_PLAN: PlanId = 'starter';
export const WARNING_THRESHOLD_PERCENT = 80;

/**
 * Resolve a plan config from a stored plan id. Unknown ids fall back to the
 * default ('starter') so a malformed or missing entitlement never silently
 * upgrades a user to Pro.
 */
export function getPlan(planId: PlanId | string | null | undefined): PlanConfig {
  const id = (planId ?? DEFAULT_PLAN) as PlanId;
  return id in PLAN_CONFIGS ? PLAN_CONFIGS[id] : PLAN_CONFIGS[DEFAULT_PLAN];
}

/**
 * Return true only when the resolved plan is Pro. Safe to call with any
 * string (including billing entitlement plan values such as 'starter').
 */
export function isProPlan(planId: PlanId | string | null | undefined): boolean {
  return getPlan(planId).id === 'pro';
}

/**
 * Dev-only override so plan gating can be inspected/toggled during
 * development and testing without changing production defaults. Production
 * builds never read localStorage, so the default ('starter') always wins
 * unless a real 'pro' entitlement is present server-side.
 */
export function resolvePlanId(storedPlan: string | null | undefined): PlanId {
  if (import.meta.env.DEV) {
    try {
      const override = localStorage.getItem('ledgerly:dev:plan');
      if (override === 'starter' || override === 'pro') return override;
    } catch {
      // localStorage unavailable; fall through to stored plan / default.
    }
  }
  const id = (storedPlan ?? DEFAULT_PLAN) as PlanId;
  return id in PLAN_CONFIGS ? id : DEFAULT_PLAN;
}

/**
 * Human-readable feature list derived from the plan config so the pricing
 * page and entitlement UI always reflect the same limits.
 */
export function planFeatures(planId: PlanId | string | null | undefined): string[] {
  const plan = getPlan(planId);
  const formats = plan.allowedExportFormats.map((f) => f.toUpperCase()).join(', ').replace(/, ([^,]*)$/, ' & $1');
  return [
    `Up to ${plan.maxWorkspaces} workspace${plan.maxWorkspaces === 1 ? '' : 's'}`,
    `${plan.maxMonthlyImportedRows.toLocaleString()} rows imported per month`,
    `${formats} exports`,
    plan.advancedAnalytics ? 'Deeper analytics & comparisons' : 'Core summary metrics',
    plan.prioritySupport ? 'Priority support' : 'Email support',
  ];
}
