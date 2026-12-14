import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'An unexpected application error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6FAF7] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-emerald-950/15 rounded-xl p-6 shadow-sm">
            <h2 className="font-display text-lg font-bold text-[#111C16]">
              Unable to complete operation
            </h2>
            <p className="mt-2 text-sm text-slate-600 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors"
            >
              Return to TaazaOps
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
