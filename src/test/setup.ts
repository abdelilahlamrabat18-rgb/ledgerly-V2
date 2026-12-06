import '@testing-library/jest-dom';
import { vi } from 'vitest';

// jsdom does not implement ResizeObserver, which recharts' ResponsiveContainer
// uses. Stub it so charts mount without throwing in tests. Must be a
// constructor because recharts calls `new ResizeObserver(callback)`.
(globalThis as any).ResizeObserver = vi.fn(function ResizeObserver(this: any) {
  this.observe = vi.fn();
  this.unobserve = vi.fn();
  this.disconnect = vi.fn();
});
