(function () {
  const definitions = [];
  const config = window.SPINE_FEATURE_CONFIG || { features: {} };
  const overrides = {};
  const live = {}; // in-memory values flipped from the account panel; no reload needed
  // Legacy id kept as an alias so old URLs/configs keep working.
  const ALIASES = { mailScraper: 'bio-products' };
  const featureParam = new URLSearchParams(location.search).get('features') || '';

  function canonical(id) {
    return ALIASES[id] || id;
  }

  for (const part of featureParam.split(',')) {
    if (!part) continue;
    const at = part.indexOf('=');
    const key = (at < 0 ? part : part.slice(0, at)).trim();
    const value = at < 0 ? '1' : part.slice(at + 1).trim();
    if (key) overrides[canonical(key)] = value !== '0' && value !== 'false';
  }

  function enabled(id) {
    id = canonical(id);
    if (Object.prototype.hasOwnProperty.call(live, id)) return live[id];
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
      // Legacy alias mirrors the renamed plugin for older callers.
      if (Object.prototype.hasOwnProperty.call(flags, 'bio-products')) flags.mailScraper = flags['bio-products'];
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
    // Notify every registered unit, including one that was just switched off.
    hookAll(name, payload) {
      let count = 0;
      for (const def of definitions) {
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
        // Use locker icon for bio-products plugin, centered in card
        if (item.id === 'bio-products') {
          thumb.src = item.thumb || 'data:image/svg+xml,' + encodeURIComponent(pluginIcons.locker);
          // Center the locker icon - it's a fixed-size SVG, card has relative positioning via flex
        } else {
          thumb.src = item.thumb || getPluginIconSrc(item);
        }
        card.appendChild(thumb);

        const title = document.createElement('span');
        title.className = 'plugin-thumb__title';
        // Show "1/10 Pages PRO" for enabled proTier, otherwise the plugin label
        if (item.id === 'proTier' && item.enabled) {
          title.textContent = '1/10 Pages PRO';
        } else {
          title.textContent = item.label || item.id;
        }
        card.appendChild(title);

        const desc = document.createElement('span');
        desc.className = 'plugin-thumb__desc';
        desc.textContent = item.description || '';
        // Add email status for bio-products plugin
        if (item.id === 'bio-products') {
          const emailCount = item.enabled ? '5 recent emails' : 'disabled';
          const emailSpan = document.createElement('span');
          emailSpan.style.cssText = 'font-size:.55rem;color:var(--muted);';
          emailSpan.textContent = `📧 ${emailCount}`;
          desc.appendChild(emailSpan);
        }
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
              live[item.id] = wanted;
              api.hookAll('featureToggle', { id: item.id, enabled: wanted });
            } catch (err) {
              delete live[item.id];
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


  const pluginIcons = {
    sliderA11y: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M27 6H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h22v-2H5v14h22v-2H5v-2c0-1.1.9-2 2-2zm-6 2c-3.3 0-6 2.7-6 6s2.7 6 6 6 6-2.7 6-6-2.7-6-6-6zM7 10c-2.2 0-4 1.8-4 4v2h18v-2H7v-2zm0-4c-2.2 0-4 1.8-4 4v2h18v-2H7v-2zm4 14c2.2 0 4-1.8 4-4s-2.2-4-4-4-4 2.2-4 4z" fill="#7c3aed"/></svg>',
    proTier: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M20 2h-4c-1.1 0-2 .9-2 2v20c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8 6h8l-2-8H12l-2 8zM4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" fill="#39ff88"/></svg>',
    modalA11y: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M27 4l-3 9h-6l-3-9H5v2h22v-2h-5zM27 22l-3 9H5l-3-9h22v-2H5v2zM5 5v22h2V5H5zm6-1v8h8v-8H11zm0 4v4h4v-4H11z" fill="#ec4899"/></svg>',
    filesModal: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M26 2H6c-1.1 0-2 .9-2 2v20c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-4 6v12h4V10h-4zm0 10v4h6v-4h-6zm-8-6v4H5v-4h4zm4 4h4v-4H9v4z" fill="#7c3aed"/></svg>',
    inbox: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M4 6h24c1.1 0 2 .9 2 2v16c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V8c0-1.1.9-2 2-2zm0 4v12h24V10l-12 8-12-8zm2-2 10 7 10-7H6z" fill="#5ee7ff"/></svg>',
    'bio-products': '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M27 6H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h22v-2H5v14h22v-2H5v-2c0-1.1.9-2 2-2zm6 10c-1.1 0-2 .9-2 2v2h4v-2c0-1.1.9-2 2-2zm4-4H9c-1.1 0-2 .9-2 2v4h14v-4c0-1.1-.9-2-2-2zm-2 2c0 1.1.9 2 2 2h2v6h-2c-1.1 0-2-.9-2-2v-6zM5 5v22h2V5H5zm6-1v8h8v-8H11zm0 4v4h4v-4H11z" fill="#5ee7ff"/></svg>',
    locker: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M26 2H6c-1.1 0-2 .9-2 2v20c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm4 6v12h4V18H10v-4h4V6H6v4H2zM6 10v4h4v-4H6zm4 4v4h2v-4h-2v-4z" fill="#8d99ae"/></svg>'
  };

  function getPluginIconSrc(item) {
    const base = pluginIcons[item.id] || pluginIcons['sliderA11y'];
    const isOn = item.enabled;
    const color = isOn ? '#39ff88' : '#9b8ab8';
    // Insert color tint by modifying the SVG fill
    const tinted = base.replace('fill="#7c3aed"', `fill="${color}"`);
    return 'data:image/svg+xml,' + encodeURIComponent(tinted);
  }

  window.SPINE_PLUGINS = api;
})();
