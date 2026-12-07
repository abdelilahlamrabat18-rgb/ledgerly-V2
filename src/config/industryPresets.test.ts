import { describe, expect, it } from 'vitest';
import { getPreset, resolvePresetId, INDUSTRY_PRESETS } from './industryPresets';

describe('industryPresets', () => {
  it('resolves default preset for unknown/null input', () => {
    expect(getPreset(null).id).toBe('agency');
    expect(getPreset(undefined).id).toBe('agency');
    expect(getPreset('unknown').id).toBe('agency');
  });

  it('resolves each preset by id', () => {
    expect(getPreset('ecommerce').id).toBe('ecommerce');
    expect(getPreset('consulting').id).toBe('consulting');
    expect(getPreset('services').id).toBe('services');
    expect(getPreset('agency').id).toBe('agency');
  });

  it('ecommerce uses Customers and Orders labels', () => {
    const p = getPreset('ecommerce');
    expect(p.entityLabels.clientsPlural).toBe('Customers');
    expect(p.entityLabels.ordersPlural).toBe('Orders');
  });

  it('consulting uses Projects for orders', () => {
    const p = getPreset('consulting');
    expect(p.entityLabels.ordersPlural).toBe('Projects');
    expect(p.entityLabels.ordersSingular).toBe('Project');
  });

  it('services uses Customers and Jobs labels', () => {
    const p = getPreset('services');
    expect(p.entityLabels.clientsPlural).toBe('Customers');
    expect(p.entityLabels.ordersPlural).toBe('Jobs');
    expect(p.entityLabels.ordersSingular).toBe('Job');
  });

  it('agency uses Clients and Orders labels', () => {
    const p = getPreset('agency');
    expect(p.entityLabels.clientsPlural).toBe('Clients');
    expect(p.entityLabels.ordersPlural).toBe('Orders');
  });

  it('resolvePresetId returns valid id or default', () => {
    expect(resolvePresetId('ecommerce')).toBe('ecommerce');
    expect(resolvePresetId(null)).toBe('agency');
    expect(resolvePresetId('invalid')).toBe('agency');
  });

  it('all presets have required fields', () => {
    for (const id of Object.keys(INDUSTRY_PRESETS)) {
      const p = INDUSTRY_PRESETS[id as keyof typeof INDUSTRY_PRESETS];
      expect(p.id).toBe(id);
      expect(p.name).toBeTruthy();
      expect(p.badge).toBeTruthy();
      expect(p.entityLabels.clientsPlural).toBeTruthy();
      expect(p.copyHints.dashboard).toBeTruthy();
    }
  });
});
