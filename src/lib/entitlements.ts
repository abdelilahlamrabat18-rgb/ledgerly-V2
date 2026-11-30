/**
 * Ledgerly plan entitlement helpers.
 *
 * Pure, testable checks built on top of the central plan config
 * (src/config/plans.ts). UI and mutation flows import from here so a single
 * limit change propagates everywhere. These helpers never mutate data or
 * touch the network; they only compute whether an action is allowed and
 * produce a clear user-facing message when it is not.
 *
 * Existing records are never deleted or hidden: when a cap is reached the
 * action that exceeds it is blocked, but all previously created data,
 * totals, and allowed exports remain readable.
 */

import {
  getPlan,
  isProPlan,
  type PlanConfig,
  type PlanId,
  WARNING_THRESHOLD_PERCENT,
} from '../config/plans';

export interface PlanEntitlements {
  plan: PlanConfig;
  isPro: boolean;
}

export function getPlanEntitlements(planId?: PlanId | string | null): PlanEntitlements {
  const plan = getPlan(planId);
  return { plan, isPro: plan.id === 'pro' };
}

export function defaultPlanId(): PlanId {
  return 'starter';
}

/**
 * Whether a plan permits exporting in the given format. Multi-format .xlsx
 * export is Pro-only; Starter allows CSV & JSON.
 */
export function canExportFormat(
  format: 'csv' | 'json' | 'xlsx',
  planId?: PlanId | string | null,
): boolean {
  return getPlan(planId).allowedExportFormats.includes(format);
}

export function hasAdvancedAnalytics(planId?: PlanId | string | null): boolean {
  return getPlan(planId).advancedAnalytics;
}

export function hasPrioritySupport(planId?: PlanId | string | null): boolean {
  return getPlan(planId).prioritySupport;
}

/**
 * Result of checking whether a new workspace can be created.
 */
export interface WorkspaceCheck {
  allowed: boolean;
  current: number;
  limit: number;
  remaining: number;
  message?: string;
}

export function canCreateWorkspace(
  existingWorkspaces: number,
  planId?: PlanId | string | null,
): WorkspaceCheck {
  const plan = getPlan(planId);
  const allowed = existingWorkspaces < plan.maxWorkspaces;
  const remaining = Math.max(0, plan.maxWorkspaces - existingWorkspaces);
  const message = allowed
    ? undefined
    : `You've reached your ${plan.name} plan limit of ${plan.maxWorkspaces} workspace${
        plan.maxWorkspaces === 1 ? '' : 's'
      }. Upgrade to Pro for up to ${getPlan('pro').maxWorkspaces} workspaces.`;
  return { allowed, current: existingWorkspaces, limit: plan.maxWorkspaces, remaining, message };
}

/**
 * Result of checking whether a row import may proceed.
 */
export interface ImportCheck {
  allowed: boolean;
  currentUsage: number;
  limit: number;
  remaining: number;
  requested: number;
  warning: boolean; // true when current usage >= 80% of limit
  message?: string;
}

export function canImportRows(
  currentMonthlyUsage: number,
  rowsToImport: number,
  planId?: PlanId | string | null,
): ImportCheck {
  const plan = getPlan(planId);
  const limit = plan.maxMonthlyImportedRows;
  const remaining = Math.max(0, limit - currentMonthlyUsage);
  const allowed = rowsToImport <= remaining;
  const usagePercent = limit > 0 ? (currentMonthlyUsage / limit) * 100 : 0;
  const warning = usagePercent >= WARNING_THRESHOLD_PERCENT;
  const message = allowed
    ? undefined
    : `You've reached your ${plan.name} plan monthly import limit of ${limit.toLocaleString()} rows. Your allowance resets at the start of next month, or upgrade to Pro for ${getPlan('pro').maxMonthlyImportedRows.toLocaleString()} rows/month.`;
  return { allowed, currentUsage: currentMonthlyUsage, limit, remaining, requested: rowsToImport, warning, message };
}

/**
 * Whether current usage has reached the >= 80% gentle-warning threshold.
 */
export function isAtWarningThreshold(current: number, limit: number): boolean {
  if (limit <= 0) return false;
  return (current / limit) * 100 >= WARNING_THRESHOLD_PERCENT;
}

/**
 * Remaining allowance for monthly row imports, never negative.
 */
export function remainingImportAllowance(
  currentMonthlyUsage: number,
  planId?: PlanId | string | null,
): number {
  return Math.max(0, getPlan(planId).maxMonthlyImportedRows - currentMonthlyUsage);
}

export type { PlanConfig, PlanId };
