(function () {
  window.SPINE_PLUGINS.register({
    id: 'sliderA11y',
    label: 'Accessible agent slider',
    tier: 'free',
    needsInput: false,
    description: 'Focus-stable pagination dots with aria-current and a polite live announcement.',
    hooks: {
      sliderMeta(ctx) {
        const dots = ctx.dots;
        if (!dots) return false;
        const groups = ctx.groups || [];
        const index = ctx.index || 0;
        if (dots.children.length !== groups.length) {
          dots.innerHTML = '';
          groups.forEach((group, i) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'slider-dot';
            btn.dataset.slide = String(i);
            btn.setAttribute('aria-label', `Show ${group.name}`);
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              ctx.goToSlide(i);
            });
            dots.appendChild(btn);
          });
        }
        Array.from(dots.children).forEach((btn, i) => {
          const active = i === index;
          btn.classList.toggle('active', active);
          if (active) btn.setAttribute('aria-current', 'true');
          else btn.removeAttribute('aria-current');
        });
        const name = groups[index] ? groups[index].name : '';
        const announcement = `Agent ${index + 1} of ${groups.length}: ${name}`;
        if (ctx.status && ctx.status.textContent !== announcement) ctx.status.textContent = announcement;
        return true;
      }
    }
  });
})();
