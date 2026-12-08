import React from 'react';

export function LiveRegion({ politeness = 'polite', children, className = '' }) {
  return (
    <div aria-live={politeness} aria-atomic="true" className={className}>
      {children}
    </div>
  );
}
