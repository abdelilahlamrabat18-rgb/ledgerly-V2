import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Business Settings persistence (ICE/IF/RC/Country/Currency)', () => {
  const settingsPath = path.resolve('src/pages/app/SettingsPage.tsx');
  const settings = fs.readFileSync(settingsPath, 'utf8');

  it('has ICE input field', () => {
    expect(settings).toMatch(/ICE \(tax ID\)/);
    expect(settings).toMatch(/setIce/);
    expect(settings).toMatch(/profile\?\.ice/);
  });

  it('has IF input field', () => {
    expect(settings).toMatch(/IF \(tax ID\)/);
    expect(settings).toMatch(/setTaxId/);
    expect(settings).toMatch(/profile\?\.if/);
  });

  it('has RC input field', () => {
    expect(settings).toMatch(/RC \(trade register\)/);
    expect(settings).toMatch(/setRc/);
    expect(settings).toMatch(/profile\?\.rc/);
  });

  it('has Country select field', () => {
    expect(settings).toMatch(/country/);
    expect(settings).toMatch(/Select country/);
    expect(settings).toMatch(/value="MA"/);
  });

  it('has Default currency select field', () => {
    expect(settings).toMatch(/Default currency/);
    expect(settings).toMatch(/value="USD"/);
    expect(settings).toMatch(/value="MAD"/);
  });

  it('saves ICE/IF/RC/Country/Currency via updateProfile', () => {
    expect(settings).toMatch(/await updateProfile\(/);
    expect(settings).toMatch(/ice: ice/);
    expect(settings).toMatch(/if: taxId/);
    expect(settings).toMatch(/tax_id: taxId/);
    expect(settings).toMatch(/rc: rc/);
    expect(settings).toMatch(/country: country/);
    expect(settings).toMatch(/currency: profileCurrency/);
  });
});

describe('InvoicePrintModal receives seller details from profile', () => {
  const invoicesPath = path.resolve('src/pages/app/InvoicesPage.tsx');
  const invoices = fs.readFileSync(invoicesPath, 'utf8');

  it('imports useAuth to access profile', () => {
    expect(invoices).toMatch(/import \{ useAuth \} from '..\/..\/context\/AuthContext'/);
  });

  it('passes seller prop to InvoicePrintModal', () => {
    expect(invoices).toMatch(/seller=/);
    expect(invoices).toMatch(/profile\?.ice/);
    expect(invoices).toMatch(/profile\?.if/);
    expect(invoices).toMatch(/profile\?.rc/);
  });
});
