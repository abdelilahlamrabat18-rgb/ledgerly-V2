import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

describe('ErrorBoundary', () => {
  it('renders children when no error occurs', () => {
    render(<ErrorBoundary><span>hello</span></ErrorBoundary>);
    expect(screen.queryByText('hello')).not.toBeNull();
  });

  it('renders a visible fallback instead of blank when a child throws during render', () => {
    function Throwing(): never {
      throw new Error('boom');
    }
    render(<ErrorBoundary><Throwing /></ErrorBoundary>);
    expect(screen.queryByText(/Something went wrong while rendering this page/i)).not.toBeNull();
    expect(screen.queryByText(/boom/i)).not.toBeNull();
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeNull();
  });

  it('retries rendering children after reset', () => {
    let shouldThrow = true;
    function Throwing() {
      if (shouldThrow) throw new Error('boom');
      return <span>recovered</span>;
    }
    const { getByRole } = render(<ErrorBoundary><Throwing /></ErrorBoundary>);
    expect(screen.queryByText(/Something went wrong/i)).not.toBeNull();
    shouldThrow = false;
    fireEvent.click(getByRole('button', { name: /try again/i }));
    expect(screen.queryByText('recovered')).not.toBeNull();
    expect(screen.queryByText(/Something went wrong/i)).toBeNull();
  });
});
