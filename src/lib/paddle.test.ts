import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import {
  getPaddleClientToken,
  resetPaddleState,
} from './paddle';

describe('getPaddleClientToken', () => {
  it('returns undefined when no token is provided', () => {
    expect(getPaddleClientToken({})).toBeUndefined();
  });

  it('returns the trimmed token when present', () => {
    expect(
      getPaddleClientToken({ VITE_PADDLE_CLIENT_TOKEN: 'pri_01m8q359ydggakhy2frwctjz4b' }),
    ).toBe('pri_01m8q359ydggakhy2frwctjz4b');
  });

  it('trims whitespace from the token', () => {
    expect(getPaddleClientToken({ VITE_PADDLE_CLIENT_TOKEN: '  pri_test_123  ' })).toBe('pri_test_123');
  });

  it('returns undefined for an empty or whitespace-only token', () => {
    expect(getPaddleClientToken({ VITE_PADDLE_CLIENT_TOKEN: '' })).toBeUndefined();
    expect(getPaddleClientToken({ VITE_PADDLE_CLIENT_TOKEN: '   ' })).toBeUndefined();
  });
});

describe('Paddle initialization readiness', () => {
  const testEnv = { VITE_PADDLE_CLIENT_TOKEN: 'pri_test_123' };

  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    resetPaddleState();
    (globalThis as any).window = undefined;
    (globalThis as any).document = {
      querySelector: () => null,
      head: { appendChild: () => {} },
      createElement: () => ({
        async: true,
        onload: null,
        onerror: null,
        addEventListener: () => {},
        src: '',
      }),
    };
  });

  afterEach(() => {
    resetPaddleState();
    delete (globalThis as any).window;
    delete (globalThis as any).document;
    vi.unstubAllEnvs();
  });

  it('ensurePaddleInitialized returns false when no client token', async () => {
    const { ensurePaddleInitialized, isPaddleInitialized, getPaddleInitError } = await import('./paddle');
    const ready = await ensurePaddleInitialized({});
    expect(ready).toBe(false);
    expect(isPaddleInitialized()).toBe(false);
    expect(getPaddleInitError()).toContain('missing');
  });

  it('ensurePaddleInitialized returns false in node (no window)', async () => {
    const { ensurePaddleInitialized, isPaddleInitialized } = await import('./paddle');
    const ready = await ensurePaddleInitialized(testEnv);
    expect(ready).toBe(false);
    expect(isPaddleInitialized()).toBe(false);
  });

  it('isPaddleInitialized is false before initialization', async () => {
    const { isPaddleInitialized } = await import('./paddle');
    expect(isPaddleInitialized()).toBe(false);
  });

  it('initializes Paddle with the token once window.Paddle is available', async () => {
    const { ensurePaddleInitialized, isPaddleInitialized, isPaddleInitializing } = await import('./paddle');

    const initMock = vi.fn();
    const openMock = vi.fn();
    (globalThis as any).window = {
      Paddle: { Initialize: initMock, Checkout: { open: openMock } },
    };
    (globalThis as any).document = {
      querySelector: () => null,
      head: { appendChild: () => {} },
    };

    const ready = await ensurePaddleInitialized(testEnv);
    expect(ready).toBe(true);
    expect(initMock).toHaveBeenCalledWith({ token: 'pri_test_123' });
    expect(isPaddleInitialized()).toBe(true);
    expect(isPaddleInitializing()).toBe(false);
  });

  it('ensurePaddleInitialized times out instead of hanging indefinitely', async () => {
    const { ensurePaddleInitialized, getPaddleInitError, isPaddleInitialized } = await import('./paddle');

    (globalThis as any).window = {
      Paddle: undefined,
    };

    const ready = await ensurePaddleInitialized(testEnv, 100);
    expect(ready).toBe(false);
    expect(isPaddleInitialized()).toBe(false);
    expect(getPaddleInitError()).toContain('timed out');
  });

  it('ensurePaddleInitialized fails when Paddle.Initialize is missing', async () => {
    const { ensurePaddleInitialized, getPaddleInitError } = await import('./paddle');

    (globalThis as any).window = {
      Paddle: {},
    };

    const ready = await ensurePaddleInitialized(testEnv);
    expect(ready).toBe(false);
    expect(getPaddleInitError()).not.toBeNull();
  });

  it('openPaddleCheckout returns false when Paddle is not ready', async () => {
    const { openPaddleCheckout } = await import('./paddle');
    const result = await openPaddleCheckout({ items: [{ priceId: 'pri_x', quantity: 1 }] }, {});
    expect(result).toBe(false);
  });

  it('openPaddleCheckout calls Paddle.Checkout.open when ready', async () => {
    const { openPaddleCheckout } = await import('./paddle');

    const openMock = vi.fn();
    (globalThis as any).window = {
      Paddle: { Initialize: vi.fn(), Checkout: { open: openMock } },
    };
    (globalThis as any).document = {
      querySelector: () => null,
      head: { appendChild: () => {} },
    };

    const result = await openPaddleCheckout(
      { items: [{ priceId: 'pri_x', quantity: 1 }] },
      testEnv,
    );
    expect(result).toBe(true);
    expect(openMock).toHaveBeenCalledWith({
      items: [{ priceId: 'pri_x', quantity: 1 }],
    });
  });
});
