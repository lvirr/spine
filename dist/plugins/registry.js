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
      // Do not display plugins as a checkbox list. Render only plugins the caller
      // explicitly mentions, as thumbnail cards the user can enable/disable.
      const mentioned = Array.isArray(opts.mentioned) ? opts.mentioned : [];
      const visible = mentioned.length
        ? api.list().filter(item => !item.hidden && mentioned.includes(item.id))
        : [];
      container.innerHTML = '';
      if (!visible.length) return 0;

      for (const item of visible) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'plugin-thumb' + (item.enabled ? ' is-on' : '');
        card.dataset.plugin = item.id;
        card.setAttribute('aria-pressed', String(!!item.enabled));
        card.title = item.description || item.label || item.id;
        card.disabled = !item.needsInput;

        const thumb = document.createElement('img');
        thumb.className = 'plugin-thumb__img';
        thumb.alt = '';
        thumb.setAttribute('aria-hidden', 'true');
        thumb.src = item.thumb || pluginThumb(item);
        card.appendChild(thumb);

        const title = document.createElement('span');
        title.className = 'plugin-thumb__title';
        title.textContent = item.label || item.id;
        card.appendChild(title);

        const desc = document.createElement('span');
        desc.className = 'plugin-thumb__desc';
        desc.textContent = item.description || '';
        card.appendChild(desc);

        if (item.needsInput) {
          card.addEventListener('click', async () => {
            const wanted = !item.enabled;
            item.enabled = wanted;
            card.classList.toggle('is-on', wanted);
            card.setAttribute('aria-pressed', String(wanted));
            card.disabled = true;
            try {
              await onChange(item.id, wanted);
            } catch (err) {
              item.enabled = !wanted;
              card.classList.toggle('is-on', !wanted);
              card.setAttribute('aria-pressed', String(!wanted));
              container.setAttribute('data-error', err.message || 'toggle_failed');
            } finally {
              card.disabled = false;
            }
          });
        }

        container.appendChild(card);
      }
      return visible.length;
    }
  };


  function pluginThumb(item) {
    const ch = String(item.label || item.id || '?').trim().charAt(0).toUpperCase();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">'
      + '<rect width="64" height="64" rx="12" fill="#7c3aed"/>'
      + '<text x="32" y="42" font-family="system-ui,sans-serif" font-size="32" font-weight="700" fill="#fff" text-anchor="middle">' + ch + '</text></svg>';
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  window.SPINE_PLUGINS = api;
})();
