import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Billing tab "See plans" section', () => {
  const billingPath = path.resolve('src/pages/app/BillingPage.tsx');
  const billing = fs.readFileSync(billingPath, 'utf8');

  it('imports the central plan config', () => {
    expect(billing).toMatch(/from ['"].*config\/plans['"]/);
    expect(billing).toMatch(/\bgetPlan\b/);
  });

  it('resolves the current plan from the billing trial (defaulting to starter)', () => {
    expect(billing).toMatch(/trial\?\.plan \?\? 'starter'/);
    expect(billing).toMatch(/const plan = getPlan\(planId\);/);
  });

  it('renders a "Your plan & limits" section', () => {
    expect(billing).toMatch(/Your plan/);
    expect(billing).toMatch(/limits/);
  });

  it('displays the current plan name (Starter or Pro)', () => {
    expect(billing).toMatch(/\bPlan\b/);
    expect(billing).toMatch(/\{plan\.name\}/);
  });

  it('displays the workspace limit from the central config', () => {
    expect(billing).toMatch(/Workspaces/);
    expect(billing).toMatch(/\{plan\.maxWorkspaces\}/);
  });

  it('displays the monthly imported rows limit from the central config', () => {
    expect(billing).toMatch(/Monthly imported rows/);
    expect(billing).toMatch(/\{plan\.maxMonthlyImportedRows\.toLocaleString\(\)\}/);
  });

  it('displays the export formats from the central config', () => {
    expect(billing).toMatch(/Export formats/);
    expect(billing).toMatch(/\{plan\.allowedExportFormats/);
  });

  it('displays analytics and support capability from the central config', () => {
    expect(billing).toMatch(/Analytics/);
    expect(billing).toMatch(/\{plan\.advancedAnalytics/);
    expect(billing).toMatch(/Support/);
    expect(billing).toMatch(/\{plan\.prioritySupport/);
  });

  it('updates the price row to use plan pricing instead of hardcoded $24/$240', () => {
    expect(billing).toMatch(/\{plan\.monthlyPrice\.toFixed\(2\)\}/);
    expect(billing).toMatch(/\{plan\.annualPrice\.toFixed\(2\)\}/);
    expect(billing).not.toMatch(/\$24\.00 USD/);
    expect(billing).not.toMatch(/\$240\.00 USD/);
  });

  it('provides a prominent "See plans" link navigating to /pricing', () => {
    expect(billing).toMatch(/See plans/);
    expect(billing).toMatch(/to="\/pricing"/);
  });
});
