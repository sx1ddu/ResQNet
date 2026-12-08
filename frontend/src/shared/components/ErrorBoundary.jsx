import React from 'react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="p-8 max-w-lg mx-auto my-8 rounded-panel border border-coral-300 bg-coral-50 text-coral-950 space-y-3">
          <h2 className="text-base font-bold">{this.props.title || 'Something went wrong'}</h2>
          <p className="text-xs text-coral-900">
            An unexpected error occurred while rendering this section. Your session is still safe.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-control bg-coral-700 text-white text-xs font-semibold hover:bg-coral-800"
          >
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
