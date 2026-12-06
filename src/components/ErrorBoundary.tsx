import { Component, type ReactNode, type ErrorInfo } from 'react';

interface Props {
  children: ReactNode;
  fallback?: React.ComponentType<{ error: Error; onReset: () => void }>;
}

interface State {
  error: Error | null;
  info: ErrorInfo | null;
}

const defaultFallback = ({ error, onReset }: { error: Error; onReset: () => void }) => (
  <div role="alert" style={{ padding: 24, color: '#e0554a', textAlign: 'center' }}>
    <p>Something went wrong while rendering this page.</p>
    <p style={{ marginTop: 8, fontSize: 12, color: '#667385' }}>{error.message}</p>
    <button onClick={onReset} style={{ marginTop: 12, padding: '6px 12px', fontSize: 13 }}>
      Try again
    </button>
  </div>
);

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: null };

  static getDerivedStateFromError(error: Error): State {
    return { error, info: null };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ info: errorInfo });
  }

  handleReset = (): void => {
    this.setState({ error: null, info: null });
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (error) {
      const Fallback = this.props.fallback ?? defaultFallback;
      return <Fallback error={error} onReset={this.handleReset} />;
    }
    return this.props.children;
  }
}
