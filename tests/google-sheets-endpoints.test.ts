import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('google-sheets Edge Function (multi-tab support)', () => {
  const fnPath = path.resolve('supabase/functions/google-sheets/index.ts');
  const fn = fs.readFileSync(fnPath, 'utf8');

  it('uses Sheets API base URL only', () => {
    expect(fn).toMatch(/https:\/\/sheets\.googleapis\.com\/\$\{path\}/);
    expect(fn).not.toMatch(/www\.googleapis\.com\/drive/);
    expect(fn).not.toMatch(/drive\/v3/);
  });

  it('supports sync action and reads values via Sheets API', () => {
    expect(fn).toMatch(/body\.action === 'sync'/);
    expect(fn).toMatch(/v4\/spreadsheets\/\$\{encodeURIComponent\(spreadsheetId\)\}\/values\/\$\{range\}/);
  });

  it('supports list-tabs action to fetch spreadsheet tabs', () => {
    expect(fn).toMatch(/body\.action === 'list-tabs'/);
    expect(fn).toMatch(/v4\/spreadsheets\/.*\?fields=sheets\.properties/);
  });

  it('supports preview-tab action to read a single tab', () => {
    expect(fn).toMatch(/body\.action === 'preview-tab'/);
  });

  it('supports sync-multi action for multi-tab import', () => {
    expect(fn).toMatch(/body\.action === 'sync-multi'/);
  });

  it('persists tab_mappings on google_connections', () => {
    expect(fn).toMatch(/tab_mappings/);
    expect(fn).toMatch(/onConflict: 'user_id'/);
  });

  it('processes tabs in dependency order clients → invoices → expenses → orders', () => {
    expect(fn).toMatch(/clients.*invoices.*expenses.*orders/);
  });

  it('enforces 5,000-row sync cap', () => {
    expect(fn).toMatch(/more than 5,000 data rows/);
  });

  it('does not implement URL/ID paste ingestion or Drive discovery', () => {
    expect(fn).not.toMatch(/extractSpreadsheetId/);
    expect(fn).not.toMatch(/list-spread/);
  });
});
