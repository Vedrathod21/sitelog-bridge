import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[SITELOG UI ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#030509',
            color: '#f4f3ef',
            fontFamily: 'Manrope, system-ui, sans-serif',
            padding: '24px',
          }}
        >
          <div
            style={{
              maxWidth: '520px',
              width: '100%',
              backgroundColor: '#080f1d',
              border: '1px solid #252f3d',
              borderRadius: '14px',
              padding: '28px',
            }}
          >
            <p
              style={{
                fontSize: '11px',
                letterSpacing: '0.18em',
                color: '#c8a96b',
                marginBottom: '8px',
              }}
            >
              CLOUD DYNASTY · SITELOG BRIDGE
            </p>
            <h1 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '10px' }}>
              Something interrupted the workspace
            </h1>
            <p
              style={{
                fontSize: '13px',
                color: '#d9e0e8',
                lineHeight: 1.5,
                marginBottom: '16px',
                wordBreak: 'break-word',
              }}
            >
              {this.state.error.message || 'An unexpected rendering error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                backgroundColor: '#c8a96b',
                color: '#030509',
                border: 'none',
                borderRadius: '8px',
                padding: '9px 18px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
