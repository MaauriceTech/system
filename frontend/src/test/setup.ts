import '@testing-library/jest-dom';

// Polyfill ResizeObserver for jsdom test environment (used by Recharts ResponsiveContainer)
if (typeof window !== 'undefined' && !window.ResizeObserver) {
  class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.ResizeObserver = ResizeObserver;
}

// Polyfill window.scrollTo for jsdom test environment
if (typeof window !== 'undefined') {
  window.scrollTo = () => {};
}

// Polyfill HTMLDialogElement modal methods for jsdom test environment
if (typeof HTMLDialogElement !== 'undefined') {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  }
}


