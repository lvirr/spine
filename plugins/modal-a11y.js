(function () {
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const returnFocus = new WeakMap();

  window.SPINE_PLUGINS.register({
    id: 'modalA11y',
    label: 'Modal focus management',
    tier: 'free',
    needsInput: false,
    description: 'Moves focus into dialogs, traps Tab and returns focus to the trigger on close.',
    hooks: {
      modalOpen(payload) {
        const modal = payload.modal;
        if (!modal) return;
        if (!payload.wasOpen) {
          const active = document.activeElement;
          if (active && active !== document.body && !modal.contains(active)) returnFocus.set(modal, active);
        }
        const target = payload.focusTarget || modal.querySelector('[role="dialog"]') || modal;
        if (target && typeof target.focus === 'function') target.focus();
      },
      modalClose(payload) {
        const modal = payload.modal;
        if (!modal) return;
        const previous = returnFocus.get(modal);
        returnFocus.delete(modal);
        if (previous && document.contains(previous) && typeof previous.focus === 'function') previous.focus();
      },
      modalKeydown(payload) {
        const e = payload.e;
        const modal = payload.modal;
        if (!e || !modal || e.key !== 'Tab') return;
        const dialog = modal.querySelector('[role="dialog"]') || modal;
        const items = Array.from(modal.querySelectorAll(FOCUSABLE)).filter(el =>
          !el.hasAttribute('hidden') && (typeof el.getClientRects !== 'function' || el.getClientRects().length > 0));
        const active = document.activeElement;
        const outside = !modal.contains(active);
        if (e.shiftKey && (outside || active === dialog || active === items[0])) {
          e.preventDefault?.();
          (items[items.length - 1] || dialog).focus?.();
        } else if (!e.shiftKey && (outside || active === items[items.length - 1])) {
          e.preventDefault?.();
          (items[0] || dialog).focus?.();
        }
      }
    }
  });
})();
