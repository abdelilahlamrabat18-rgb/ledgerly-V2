/**
 * Paddle.js client initialization helper.
 *
 * Reads VITE_PADDLE_CLIENT_TOKEN, trims whitespace, and ensures
 * Paddle.Initialize({ token }) runs exactly once before any
 * Paddle.Checkout.open(...) call. No-ops gracefully when the client
 * token is absent (local/test runs) so the app never crashes on
 * checkout when Paddle is not configured.
 */

const PADDLE_CDN_URL = 'https://cdn.paddle.com/paddle/paddle.js';

interface PaddleWindow extends Window {
  Paddle?: {
    Initialize?: (options: { token: string }) => void;
    Checkout?: {
      open?: (options: unknown) => void;
    };
  };
}

let initialized = false;
let initPromise: Promise<boolean> | null = null;

type PaddleEnv = { VITE_PADDLE_CLIENT_TOKEN?: string | undefined };

/**
 * Read the Paddle client token from env, trimming whitespace.
 * Returns undefined when missing or empty (no-op safe for local/test runs).
 */
export function getPaddleClientToken(
  env: PaddleEnv = import.meta.env as unknown as PaddleEnv,
): string | undefined {
  const raw = env?.VITE_PADDLE_CLIENT_TOKEN;
  if (!raw) return undefined;
  const token = String(raw).trim();
  return token.length > 0 ? token : undefined;
}

/** Whether Paddle.Initialize has successfully run. */
export function isPaddleInitialized(): boolean {
  return initialized;
}

function loadPaddleScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const pw = window as unknown as PaddleWindow;
    if (pw.Paddle) {
      resolve();
      return;
    }
    const existing = document.querySelector('script[src*="paddle.com"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Paddle script failed to load')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = PADDLE_CDN_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Paddle.js'));
    document.head.appendChild(script);
  });
}

/**
 * Ensure Paddle.Initialize({ token }) has run exactly once.
 * Resolves false when no client token is present or the browser
 * globals are unavailable (e.g. node test env).
 */
export async function ensurePaddleInitialized(
  env: PaddleEnv = import.meta.env as unknown as PaddleEnv,
): Promise<boolean> {
  const token = getPaddleClientToken(env);
  if (!token) return false;
  if (typeof window === 'undefined') return false;
  if (initialized) return true;
  if (initPromise) return initPromise;

  const promise = (async () => {
    const pw = window as unknown as PaddleWindow;
    let ok = false;
    try {
      if (!pw.Paddle) await loadPaddleScript();
      if (pw.Paddle?.Initialize) {
        pw.Paddle.Initialize({ token });
        initialized = true;
        ok = true;
      }
    } catch {
      initialized = false;
    }
    return ok;
  })();
  initPromise = promise;
  return promise;
}

/**
 * Ensure Paddle is initialized, then open Paddle Checkout.
 * Returns false when Paddle cannot be initialized (missing token,
 * script load failure, or Checkout.open throwing).
 */
export async function openPaddleCheckout(
  options: unknown,
  env: PaddleEnv = import.meta.env as unknown as PaddleEnv,
): Promise<boolean> {
  const ready = await ensurePaddleInitialized(env);
  if (!ready) return false;
  const pw = window as unknown as PaddleWindow;
  try {
    pw.Paddle?.Checkout?.open?.(options);
    return true;
  } catch (err) {
    console.error('Failed to open Paddle checkout:', err);
    return false;
  }
}
