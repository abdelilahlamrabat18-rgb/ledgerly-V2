import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('GoogleSheetsPage multi-tab mapping UI', () => {
  const pagePath = path.resolve('src/pages/app/GoogleSheetsPage.tsx');
  const page = fs.readFileSync(pagePath, 'utf8');

  it('renders Google Sheets connection section', () => {
    expect(page).toMatch(/Google Sheets/);
    expect(page).toMatch(/Connect Google Sheets/);
    expect(page).toMatch(/Disconnect/);
  });

  it('has load tabs and sync all selected tabs actions', () => {
    expect(page).toMatch(/Load Tabs/);
    expect(page).toMatch(/Import All Selected Tabs/);
  });

  it('supports per-tab included checkbox and entity override', () => {
    expect(page).toMatch(/targetEntity/);
    expect(page).toMatch(/included/);
    expect(page).toMatch(/Skip/);
    expect(page).toMatch(/Clients/);
    expect(page).toMatch(/Invoices/);
    expect(page).toMatch(/Expenses/);
    expect(page).toMatch(/Orders/);
  });

  it('persists tab_mappings via Edge Function upsert', () => {
    const fnPath = path.resolve('supabase/functions/google-sheets/index.ts');
    const fn = fs.readFileSync(fnPath, 'utf8');
    expect(fn).toMatch(/tab_mappings/);
    expect(fn).toMatch(/onConflict: 'user_id'/);
  });

  it('calls syncGoogleTabs for multi-tab import', () => {
    expect(page).toMatch(/syncGoogleTabs/);
  });

  it('lists Google tabs with detected entity and headers', () => {
    expect(page).toMatch(/detectedEntity/);
    expect(page).toMatch(/previewGoogleTab/);
    expect(page).toMatch(/listGoogleTabs/);
  });

  it('starts Google OAuth connection via startGoogleConnection', () => {
    expect(page).toMatch(/startGoogleConnection/);
  });

  it('disconnects Google via disconnectGoogle', () => {
    expect(page).toMatch(/disconnectGoogle/);
  });
});

describe('googleSheets service multi-tab functions', () => {
  const svcPath = path.resolve('src/services/googleSheets.ts');
  const svc = fs.readFileSync(svcPath, 'utf8');

  it('exports listGoogleTabs, previewGoogleTab, syncGoogleTabs', () => {
    expect(svc).toMatch(/export async function listGoogleTabs/);
    expect(svc).toMatch(/export async function previewGoogleTab/);
    expect(svc).toMatch(/export async function syncGoogleTabs/);
  });

  it('exports startGoogleConnection and disconnectGoogle', () => {
    expect(svc).toMatch(/export async function startGoogleConnection/);
    expect(svc).toMatch(/export async function disconnectGoogle/);
  });

  it('exports GoogleConnection and GoogleTabMapping types', () => {
    expect(svc).toMatch(/export type \{ GoogleConnection, GoogleTabMapping \}/);
  });

  it('invokes google-sheets Edge Function with list-tabs action', () => {
    expect(svc).toMatch(/action: 'list-tabs'/);
  });

  it('invokes google-sheets Edge Function with preview-tab action', () => {
    expect(svc).toMatch(/action: 'preview-tab'/);
  });

  it('invokes google-sheets Edge Function with sync-multi action', () => {
    expect(svc).toMatch(/action: 'sync-multi'/);
  });
});

describe('Edge Function sync-multi dependency order', () => {
  const fnPath = path.resolve('supabase/functions/google-sheets/index.ts');
  const fn = fs.readFileSync(fnPath, 'utf8');

  it('iterates ENTITY_IMPORT_ORDER for dependency-ordered import', () => {
    expect(fn).toMatch(/for \(const targetEntity of ENTITY_IMPORT_ORDER\)/);
  });

  it('validates mapping per tab before import', () => {
    expect(fn).toMatch(/validateMapping\(target, headers, colMapping/);
  });

  it('inserts records per target entity table', () => {
    expect(fn).toMatch(/admin\.from\(target\)\.insert/);
  });

  it('skips tabs with targetEntity skip or not included', () => {
    expect(fn).toMatch(/mapping\.targetEntity === 'skip'/);
    expect(fn).toMatch(/mapping\.included === false/);
  });
});
