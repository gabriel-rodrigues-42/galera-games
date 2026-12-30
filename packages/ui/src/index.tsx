import React from 'react';

export interface ErrorBoundaryProps {
  gameTitle?: string;
  onReset?: () => void;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error);
    return { hasError: true, message };
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    if (this.props.onReset) {
      this.props.onReset();
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          height: '100dvh',
          padding: 24,
          boxSizing: 'border-box',
          background: '#0f2230',
          color: '#f5f8fa',
          fontFamily: 'system-ui, sans-serif',
          textAlign: 'center',
          gap: 14,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 22 }}>
          {this.props.gameTitle
            ? `${this.props.gameTitle} pausou por um erro`
            : 'Ops! O jogo encontrou um erro'}
        </h2>
        <p style={{ margin: 0, maxWidth: 420, opacity: 0.85, fontSize: 14 }}>{this.state.message}</p>
        <button
          type="button"
          onClick={this.handleReload}
          style={{
            padding: '10px 20px',
            borderRadius: 10,
            border: 'none',
            background: '#ffca44',
            color: '#10212b',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Recarregar jogo
        </button>
      </div>
    );
  }
}

export interface ModalViewportProps {
  title: string;
  children: React.ReactNode;
  maxWidth?: number;
}

export function ModalViewport({ title, children, maxWidth = 440 }: ModalViewportProps) {
  return (
    <div
      role="dialog"
      aria-label={title}
      data-menu="true"
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding:
          'max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left))',
        background: 'rgba(7, 17, 26, 0.72)',
        zIndex: 50,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth,
          maxHeight: 'calc(100dvh - 24px)',
          overflow: 'hidden',
          borderRadius: 16,
          padding: 18,
          boxSizing: 'border-box',
          background: '#132a3a',
          color: '#f5f8fa',
          border: '2px solid rgba(255, 202, 68, 0.45)',
          boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
        }}
      >
        <h2 style={{ margin: '0 0 10px', fontSize: 20 }}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
