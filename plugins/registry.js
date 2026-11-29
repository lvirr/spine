(function () {
  const definitions = [];
  const config = window.SPINE_FEATURE_CONFIG || { features: {} };
  const overrides = {};
  const featureParam = new URLSearchParams(location.search).get('features') || '';

  for (const part of featureParam.split(',')) {
    if (!part) continue;
    const at = part.indexOf('=');
    const key = (at < 0 ? part : part.slice(0, at)).trim();
    const value = at < 0 ? '1' : part.slice(at + 1).trim();
    if (key) overrides[key] = value !== '0' && value !== 'false';
  }

  function enabled(id) {
    if (Object.prototype.hasOwnProperty.call(overrides, id)) return overrides[id];
    const entry = config.features && config.features[id];
    return !!(entry && entry.enabled);
  }

  function selected() {
    return definitions.filter(def => enabled(def.id));
  }

  const api = {
    register(def) {
      if (def && def.id) definitions.push(def);
    },
    isEnabled: enabled,
    flags() {
      const flags = {};
      for (const def of definitions) flags[def.id] = enabled(def.id);
      return flags;
    },
    list() {
      return definitions.map(def => ({
        id: def.id,
        label: def.label || def.id,
        tier: def.tier || 'free',
        description: def.description || '',
        enabled: enabled(def.id),
        needsInput: def.needsInput === true,
        hidden: def.hidden === true
      }));
    },
    hook(name, payload) {
      let count = 0;
      for (const def of selected()) {
        if (def.hooks && typeof def.hooks[name] === 'function') {
          def.hooks[name](payload);
          count += 1;
        }
      }
      return count;
    },
    call(name, payload) {
      for (const def of selected()) {
        if (def.hooks && typeof def.hooks[name] === 'function') {
          const result = def.hooks[name](payload);
          if (result !== undefined) return result;
        }
      }
      return undefined;
    },
    boot(ctx) {
      for (const def of selected()) {
        if (typeof def.init === 'function') def.init(ctx || {});
      }
    },
    renderPanel(container, onChange, opts = {}) {
      if (!container) return 0;
      // Do not display plugins. Only render plugins the caller explicitly mentions.
      const mentioned = Array.isArray(opts.mentioned) ? opts.mentioned : [];
      const visible = mentioned.length
        ? api.list().filter(item => !item.hidden && mentioned.includes(item.id))
        : [];
      container.innerHTML = '';
      if (!visible.length) return 0;

      const groups = [
        { label: 'On/off', items: visible.filter(item => item.needsInput) },
        { label: 'Always on', items: visible.filter(item => !item.needsInput) }
      ];

      for (const group of groups) {
        if (!group.items.length) continue;
        const heading = document.createElement('div');
        heading.className = 'plugin-group-label';
        heading.textContent = group.label;
        heading.style.cssText = 'margin:10px 0 2px;font-size:.66rem;letter-spacing:.9px;text-transform:uppercase;color:var(--muted);';
        container.appendChild(heading);

        for (const item of group.items) {
          const row = document.createElement('label');
          row.style.cssText = 'display:flex;gap:8px;align-items:flex-start;margin:8px 0;';
          row.style.cursor = item.needsInput ? 'pointer' : 'default';
          if (!item.needsInput) row.style.opacity = '0.5';

          const box = document.createElement('input');
          box.type = 'checkbox';
          box.checked = item.enabled;
          box.dataset.plugin = item.id;
          box.disabled = !item.needsInput;

          const text = document.createElement('span');
          text.textContent = item.needsInput
            ? `${item.label} · ${item.tier}`
            : `${item.label} · ${item.enabled ? 'always on' : 'off by config'}`;
          text.title = item.description;

          row.appendChild(box);
          row.appendChild(text);
          container.appendChild(row);

          if (item.needsInput) {
            box.addEventListener('change', async () => {
              const wanted = box.checked;
              box.disabled = true;
              try {
                await onChange(item.id, wanted);
              } catch (err) {
                box.checked = !wanted;
                container.setAttribute('data-error', err.message || 'toggle_failed');
              } finally {
                box.disabled = false;
              }
            });
          }
        }
      }
      return visible.length;
    }
  };

  window.SPINE_PLUGINS = api;
})();
