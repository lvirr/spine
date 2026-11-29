(function () {
  window.SPINE_PLUGINS.register({
    id: 'filesModal',
    label: 'Workspace files modal',
    tier: 'free',
    needsInput: true,
    description: 'Lists published app files for the active workspace inside My Brand.',
    hooks: {
      async openFilesModal(ctx) {
        const list = ctx.list;
        const wsLabel = ctx.wsLabel;
        const themeEl = ctx.themeEl;
        const wsName = (ctx.spineWorkspace && ctx.spineWorkspace.name) || ctx.brandState.brandName || ctx.brandState.selectedCustomer || 'Client';
        const folder = (ctx.spineWorkspace && ctx.spineWorkspace.slug) || ctx.slugFile(ctx.brandState.brandName || ctx.brandState.selectedCustomer || 'Brand');
        if (wsLabel) wsLabel.textContent = `Workspace: ${wsName}`;
        if (themeEl) {
          const templates = ctx.TEMPLATES;
          const tpl = templates && templates[ctx.brandState.curTpl] ? templates[ctx.brandState.curTpl] : null;
          const applied = ctx.brandState.appliedTplId && Array.isArray(templates)
            ? templates.find(t => ctx.templateIdOf(t) === ctx.brandState.appliedTplId)
            : null;
          const name = (applied && applied.name) || (tpl && tpl.name) || '—';
          themeEl.textContent = name === '—' ? '—' : `${name} · ${ctx.brandState.appliedTplId ? 'applied' : 'preview'}`;
        }
        if (list) list.innerHTML = '<li><span>Loading…</span><small></small></li>';
        ctx.spineOpenModal(ctx.filesModal);
        if (!list) return true;
        try {
          const fetchFn = ctx.fetch || fetch;
          let res = await fetchFn(`${ctx.publicOrigin()}/api/apps?list=1&customer=${encodeURIComponent(folder)}`);
          let data = await res.json().catch(() => ({}));
          let apps = Array.isArray(data.apps) ? data.apps.slice() : [];
          if (!apps.length) {
            try {
              res = await fetchFn(`${ctx.apiBase()}/api/apps?list=1&customer=${encodeURIComponent(folder)}`);
              data = await res.json().catch(() => ({}));
              if (Array.isArray(data.apps)) apps = data.apps.slice();
            } catch (e) {}
          }
          if (!apps.length) {
            list.innerHTML = '<li><span>No published app files yet for this workspace.</span><small></small></li>';
            return true;
          }
          apps.sort((a, b) => (b.ts || 0) - (a.ts || 0));
          list.innerHTML = apps.slice(0, 8).map(app => {
            const file = String(app.file || '');
            const label = app.brand ? `${app.brand} · ${file.split('/').pop() || file}` : (file.split('/').pop() || 'app.html');
            const when = app.ts ? new Date(app.ts * 1000).toLocaleDateString() : '';
            const href = file ? `${ctx.publicOrigin()}/customers/${file.replace(/^\/+/, '')}` : '';
            const nameHtml = href
              ? `<a href="${ctx.escapeAttr(href)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">${ctx.escCard(label)}</a>`
              : `<span>${ctx.escCard(label)}</span>`;
            return `<li>${nameHtml}<small>${ctx.escCard(app.template || app.theme || when || 'app')}</small></li>`;
          }).join('');
        } catch (err) {
          list.innerHTML = '<li><span>Could not load files for this workspace.</span><small>offline</small></li>';
        }
        return true;
      }
    }
  });
})();
