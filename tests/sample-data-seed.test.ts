import { describe, expect, it, beforeEach, vi } from 'vitest';

const mockSupabase = vi.hoisted(() => ({
  isDemoMode: true,
  isSupabaseConfigured: false,
  getSupabaseConfigurationIssue: () => null,
  supabase: {},
}));

vi.mock('../src/lib/supabase', () => mockSupabase);

const store: Record<string, string> = {};
const mockWindow = {
  localStorage: {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
  },
  dispatchEvent: () => true,
};
Object.defineProperty(globalThis, 'window', { value: mockWindow, writable: true });

import {
  seedSampleData,
  clearSampleData,
  isSampleDataActive,
  SAMPLE_CLIENTS,
  SAMPLE_INVOICES,
  SAMPLE_EXPENSES,
  SAMPLE_ORDERS,
} from '../src/lib/sample-data';
import type { EntityName } from '../src/types';

describe('seedSampleData / clearSampleData (demo mode)', () => {
  beforeEach(async () => {
    if (isSampleDataActive()) {
      await clearSampleData();
    }
    Object.keys(store).forEach((k) => delete store[k]);
  });

  it('seeds all entity types into demoStore', async () => {
    const created = await seedSampleData('test-user-123');

    expect(isSampleDataActive()).toBe(true);
    expect(created.clients).toHaveLength(SAMPLE_CLIENTS.length);
    expect(created.invoices).toHaveLength(SAMPLE_INVOICES.length);
    expect(created.expenses).toHaveLength(SAMPLE_EXPENSES.length);
    expect(created.orders).toHaveLength(SAMPLE_ORDERS.length);
    expect(created.payments).toHaveLength(0);

    for (const ids of Object.values(created)) {
      for (const id of ids) {
        expect(typeof id).toBe('string');
        expect(id.length).toBeGreaterThan(0);
      }
    }
  });

  it('clears all seeded data and removes active flag', async () => {
    await seedSampleData('test-user-123');
    expect(isSampleDataActive()).toBe(true);

    await clearSampleData();

    expect(isSampleDataActive()).toBe(false);
    expect(store['ledgerly:sample-data-active']).toBeUndefined();
    for (const entity of ['clients', 'invoices', 'expenses', 'orders'] as EntityName[]) {
      expect(store[`ledgerly:sample-data-active:${entity}`]).toBe('[]');
    }
  });

  it('is idempotent - seeding twice produces same counts', async () => {
    const first = await seedSampleData('test-user-123');
    await clearSampleData();
    const second = await seedSampleData('test-user-123');

    expect(first.clients.length).toBe(second.clients.length);
    expect(first.invoices.length).toBe(second.invoices.length);
    expect(first.expenses.length).toBe(second.expenses.length);
    expect(first.orders.length).toBe(second.orders.length);
    expect(isSampleDataActive()).toBe(true);
  });
});
