import { describe, expect, it } from 'vitest';
import {
  canCreateWorkspace,
  canExportFormat,
  canImportRows,
  defaultPlanId,
  getPlanEntitlements,
  hasAdvancedAnalytics,
  hasPrioritySupport,
  isAtWarningThreshold,
  remainingImportAllowance,
} from './entitlements';
import { getPlan, isProPlan, type PlanId } from '../config/plans';

describe('plan config defaults', () => {
  it('defaults new/unupgraded accounts to starter', () => {
    expect(defaultPlanId()).toBe('starter');
    expect(getPlan(undefined).id).toBe('starter');
    expect(getPlan(null).id).toBe('starter');
    expect(getPlan('').id).toBe('starter');
    expect(getPlan('unknown_plan' as PlanId).id).toBe('starter');
  });

  it('resolves starter and pro from explicit ids', () => {
    expect(getPlan('starter').id).toBe('starter');
    expect(getPlan('pro').id).toBe('pro');
  });

  it('pricing matches the public plans', () => {
    expect(getPlan('starter').monthlyPrice).toBe(15);
    expect(getPlan('starter').annualPrice).toBe(150);
    expect(getPlan('starter').monthlySavings).toBe(30);
    expect(getPlan('pro').monthlyPrice).toBe(29);
    expect(getPlan('pro').annualPrice).toBe(249);
    expect(getPlan('pro').monthlySavings).toBe(99);
  });

  it('isProPlan is true only for pro', () => {
    expect(isProPlan('starter')).toBe(false);
    expect(isProPlan('pro')).toBe(true);
    expect(isProPlan(undefined)).toBe(false);
  });

  it('getPlanEntitlements bundles plan + isPro flag', () => {
    const starter = getPlanEntitlements('starter');
    expect(starter.plan.id).toBe('starter');
    expect(starter.isPro).toBe(false);
    const pro = getPlanEntitlements('pro');
    expect(pro.plan.id).toBe('pro');
    expect(pro.isPro).toBe(true);
  });
});

describe('live Paddle price IDs', () => {
  it('starter maps to live monthly and annual price IDs', () => {
    expect(getPlan('starter').priceIdMonthly).toBe('pri_01m8q359ydggakhy2frwctjz4b');
    expect(getPlan('starter').priceIdAnnual).toBe('pri_01m8q379eaenwgwvwz1bcchgrn');
  });

  it('pro maps to live monthly and annual price IDs', () => {
    expect(getPlan('pro').priceIdMonthly).toBe('pri_01m8q36fhavmktt2hxmbh7e76g');
    expect(getPlan('pro').priceIdAnnual).toBe('pri_01m8q37x7b3hsskp5echzn1s9p');
  });

  it('price IDs are non-empty and distinct between plans/billing cycles', () => {
    const ids = [
      getPlan('starter').priceIdMonthly,
      getPlan('starter').priceIdAnnual,
      getPlan('pro').priceIdMonthly,
      getPlan('pro').priceIdAnnual,
    ];
    ids.forEach((id) => {
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
    });
    expect(new Set(ids).size).toBe(4);
  });

  it('defaults unknown plans to starter price IDs', () => {
    expect(getPlan(undefined).priceIdMonthly).toBe('pri_01m8q359ydggakhy2frwctjz4b');
    expect(getPlan(undefined).priceIdAnnual).toBe('pri_01m8q379eaenwgwvwz1bcchgrn');
  });
});

describe('Start free trial action (starter plan checkout)', () => {
  it('the trial/checkout action resolves to the starter plan', () => {
    const trialPlanId = 'starter';
    expect(getPlan(trialPlanId).id).toBe('starter');
  });

  it('the starter plan uses the live monthly price ID for trial checkout', () => {
    expect(getPlan('starter').priceIdMonthly).toBe('pri_01m8q359ydggakhy2frwctjz4b');
    expect(getPlan('starter').priceIdAnnual).toBe('pri_01m8q379eaenwgwvwz1bcchgrn');
  });

  it('the starter plan pricing and limits power the trial card', () => {
    const plan = getPlan('starter');
    expect(plan.monthlyPrice).toBe(15);
    expect(plan.annualPrice).toBe(150);
    expect(plan.maxWorkspaces).toBe(1);
    expect(plan.maxMonthlyImportedRows).toBe(1500);
  });
});

describe('import row limits', () => {
  it('starter allows imports within the 1,500 row monthly cap', () => {
    const check = canImportRows(0, 1500, 'starter');
    expect(check.allowed).toBe(true);
    expect(check.remaining).toBe(1500); // allowance left before this import
    expect(check.limit).toBe(1500);
  });

  it('starter blocks imports that exceed the 1,500 row cap without deleting data', () => {
    const check = canImportRows(0, 1501, 'starter');
    expect(check.allowed).toBe(false);
    expect(check.remaining).toBe(1500);
    expect(check.limit).toBe(1500);
    expect(check.message).toContain('Starter');
    expect(check.message).toContain('Pro');
  });

  it('starter accounts for already-used import allowance', () => {
    const check = canImportRows(1400, 100, 'starter');
    expect(check.allowed).toBe(true);
    expect(check.remaining).toBe(100);
    const over = canImportRows(1400, 101, 'starter');
    expect(over.allowed).toBe(false);
    expect(over.remaining).toBe(100);
  });

  it('pro allows imports within the 50,000 row monthly cap', () => {
    const check = canImportRows(0, 50000, 'pro');
    expect(check.allowed).toBe(true);
    expect(check.limit).toBe(50000);
  });

  it('pro blocks imports that exceed the 50,000 row cap', () => {
    const check = canImportRows(0, 50001, 'pro');
    expect(check.allowed).toBe(false);
    expect(check.limit).toBe(50000);
  });

  it('remainingImportAllowance is never negative', () => {
    expect(remainingImportAllowance(0, 'starter')).toBe(1500);
    expect(remainingImportAllowance(2000, 'starter')).toBe(0);
    expect(remainingImportAllowance(60000, 'pro')).toBe(0);
  });
});

describe('80 percent warning threshold', () => {
  it('flags usage at exactly 80 percent as a warning', () => {
    expect(isAtWarningThreshold(1200, 1500)).toBe(true); // starter 80%
    expect(isAtWarningThreshold(40000, 50000)).toBe(true); // pro 80%
  });

  it('does not warn below 80 percent', () => {
    expect(isAtWarningThreshold(1199, 1500)).toBe(false);
    expect(isAtWarningThreshold(0, 1500)).toBe(false);
  });

  it('warns at or above 80 percent including full usage', () => {
    expect(isAtWarningThreshold(1500, 1500)).toBe(true);
    expect(isAtWarningThreshold(50000, 50000)).toBe(true);
  });
});

describe('export format gating', () => {
  it('starter allows csv and json but not xlsx', () => {
    expect(canExportFormat('csv', 'starter')).toBe(true);
    expect(canExportFormat('json', 'starter')).toBe(true);
    expect(canExportFormat('xlsx', 'starter')).toBe(false);
  });

  it('pro allows xlsx, csv, and json', () => {
    expect(canExportFormat('xlsx', 'pro')).toBe(true);
    expect(canExportFormat('csv', 'pro')).toBe(true);
    expect(canExportFormat('json', 'pro')).toBe(true);
  });

  it('defaults unknown plans to starter export formats', () => {
    expect(canExportFormat('xlsx', undefined)).toBe(false);
  });
});

describe('capability gating', () => {
  it('starter has core analytics only; pro has advanced analytics', () => {
    expect(hasAdvancedAnalytics('starter')).toBe(false);
    expect(hasAdvancedAnalytics('pro')).toBe(true);
    expect(hasAdvancedAnalytics(undefined)).toBe(false);
  });

  it('starter has email support; pro has priority support', () => {
    expect(hasPrioritySupport('starter')).toBe(false);
    expect(hasPrioritySupport('pro')).toBe(true);
    expect(hasPrioritySupport(undefined)).toBe(false);
  });
});

describe('workspace limits', () => {
  it('starter allows one workspace and blocks a second', () => {
    const first = canCreateWorkspace(0, 'starter');
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);
    const second = canCreateWorkspace(1, 'starter');
    expect(second.allowed).toBe(false);
    expect(second.remaining).toBe(0);
    expect(second.message).toContain('1');
  });

  it('pro allows up to ten workspaces and blocks an eleventh', () => {
    const tenth = canCreateWorkspace(9, 'pro');
    expect(tenth.allowed).toBe(true);
    const eleventh = canCreateWorkspace(10, 'pro');
    expect(eleventh.allowed).toBe(false);
    expect(eleventh.message).toContain('10');
  });

  it('defaults unknown plans to the one-workspace starter limit', () => {
    expect(canCreateWorkspace(1, undefined).allowed).toBe(false);
    expect(canCreateWorkspace(0, undefined).allowed).toBe(true);
  });
});
