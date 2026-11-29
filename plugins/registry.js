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
        enabled: enabled(def.id)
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
    renderPanel(container, onChange) {
      if (!container) return;
      container.innerHTML = '';
      for (const item of api.list()) {
        const row = document.createElement('label');
        row.style.cssText = 'display:flex;gap:8px;align-items:flex-start;margin:8px 0;cursor:pointer;';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = item.enabled;
        box.dataset.plugin = item.id;
        const text = document.createElement('span');
        text.textContent = `${item.label} · ${item.tier}`;
        text.title = item.description;
        row.append(box, text);
        container.appendChild(row);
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
  };

  window.SPINE_PLUGINS = api;
})();
