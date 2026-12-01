/**
 * Paddle.js client initialization helper.
 *
 * Reads VITE_PADDLE_CLIENT_TOKEN, trims whitespace, and ensures
 * Paddle.Initialize({ token }) runs exactly once before any
 * Paddle.Checkout.open(...) call. No-ops gracefully when the client
 * token is absent (local/test runs) so the app never crashes on
 * checkout when Paddle is not configured.
 *
 * Initialization is guarded by a timeout so it can never hang
 * indefinitely if script loading or Paddle.Initialize stalls.
 */

const PADDLE_CDN_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js';
const DEFAULT_INIT_TIMEOUT_MS = 8000;

interface PaddleWindow extends Window {
  Paddle?: {
    Initialize?: (options: { token: string }) => void;
    Checkout?: {
      open?: (options: unknown) => void;
    };
  };
}

type InitStatus = 'idle' | 'initializing' | 'ready' | 'error';

let initStatus: InitStatus = 'idle';
let initError: string | null = null;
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
  return initStatus === 'ready';
}

/** Whether Paddle initialization is currently in flight. */
export function isPaddleInitializing(): boolean {
  return initStatus === 'initializing';
}

/** Error message from a failed initialization, or null. */
export function getPaddleInitError(): string | null {
  return initError;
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

function timeoutPromise(ms: number): Promise<never> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  }) as Promise<never>;
}

/**
 * Ensure Paddle.Initialize({ token }) has run exactly once.
 * Resolves false when no client token is present, the browser
 * globals are unavailable (e.g. node test env), initialization
 * times out, or Paddle.Initialize is unavailable.
 * Times out after INIT_TIMEOUT_MS so it never hangs indefinitely.
 */
export async function ensurePaddleInitialized(
  env: PaddleEnv = import.meta.env as unknown as PaddleEnv,
  timeoutMs: number = DEFAULT_INIT_TIMEOUT_MS,
): Promise<boolean> {
  const token = getPaddleClientToken(env);
  if (!token) {
    initStatus = 'error';
    initError = 'Paddle client token is missing.';
    return false;
  }
  if (typeof window === 'undefined') {
    initStatus = 'error';
    initError = 'Paddle is not available in this environment.';
    return false;
  }
  if (initStatus === 'ready') return true;
  if (initPromise) return initPromise;

  initStatus = 'initializing';
  initError = null;

  const promise = (async () => {
    const pw = window as unknown as PaddleWindow;
    let ok = false;
    let failMessage: string | null = null;
    try {
      const result = await Promise.race([
        (async () => {
          if (!pw.Paddle) await loadPaddleScript();
          if (pw.Paddle?.Initialize) {
            pw.Paddle.Initialize({ token });
            return true;
          }
          return false;
        })(),
        timeoutPromise(timeoutMs).then(() => {
          throw new Error('Paddle initialization timed out.');
        }),
      ]);
      ok = Boolean(result);
      if (!ok) failMessage = 'Paddle.Initialize is not available.';
    } catch (err) {
      ok = false;
      failMessage = err instanceof Error ? err.message : 'Paddle initialization failed.';
      console.error('Paddle initialization error:', failMessage);
    }
    initStatus = ok ? 'ready' : 'error';
    initError = failMessage;
    return ok;
  })();
  initPromise = promise;
  return promise;
}

/**
 * Ensure Paddle is initialized, then open Paddle Checkout.
 * Returns false when Paddle cannot be initialized (missing token,
 * script load failure, timeout, or Checkout.open throwing).
 */
export async function openPaddleCheckout(
  options: unknown,
  env: PaddleEnv = import.meta.env as unknown as PaddleEnv,
  timeoutMs: number = DEFAULT_INIT_TIMEOUT_MS,
): Promise<boolean> {
  const ready = await ensurePaddleInitialized(env, timeoutMs);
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

/** Reset initialization state (primarily for tests). */
export function resetPaddleState(): void {
  initStatus = 'idle';
  initError = null;
  initPromise = null;
}
