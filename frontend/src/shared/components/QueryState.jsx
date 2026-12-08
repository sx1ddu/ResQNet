import React from 'react';
import { messageFor } from '../../lib/errorHandling.js';

export function ErrorPanel({ error, title = 'Unable to load data', fallbackMessage, onRetry }) {
  const msg = fallbackMessage || messageFor(error?.code, error?.message);
  return (
    <div
      role="alert"
      className="p-5 rounded-panel border border-coral-300 dark:border-coral-800 bg-coral-50 dark:bg-coral-950/40 text-coral-950 dark:text-coral-100 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold">{title}</h3>
        {error?.requestId && (
          <span className="text-[10px] font-mono opacity-70">Ref: {error.requestId}</span>
        )}
      </div>
      <p className="text-xs leading-relaxed">{msg}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 rounded-control bg-coral-700 text-white text-xs font-semibold hover:bg-coral-800"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function QueryState({
  query,
  isEmpty = false,
  empty = null,
  loading = null,
  errorTitle,
  errorMessage,
  children,
}) {
  if (query.isPending) {
    return (
      loading || (
        <div className="p-8 text-center text-xs font-mono text-slate-500 animate-pulse">
          Loading…
        </div>
      )
    );
  }
  if (query.isError) {
    return (
      <ErrorPanel
        error={query.error}
        title={errorTitle}
        fallbackMessage={errorMessage}
        onRetry={() => query.refetch()}
      />
    );
  }
  if (isEmpty && empty) {
    return empty;
  }
  return typeof children === 'function' ? children(query.data) : children;
}
