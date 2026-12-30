import { describe, expect, it } from 'vitest';
import { ErrorBoundary, ModalViewport } from './index.js';

describe('@galera/ui', () => {
  it('exports ErrorBoundary and ModalViewport components', () => {
    expect(typeof ErrorBoundary).toBe('function');
    expect(typeof ModalViewport).toBe('function');
    expect(ErrorBoundary.getDerivedStateFromError(new Error('boom'))).toEqual({
      hasError: true,
      message: 'boom',
    });
  });
});
