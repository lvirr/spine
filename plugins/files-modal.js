(function () {
  window.SPINE_PLUGINS.register({
    id: 'filesModal',
    label: 'Workspace files modal',
    tier: 'free',
    needsInput: true,
    description: 'Lists published app files for the active workspace inside Brand.',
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
          const assetsHeading = ctx.document && ctx.document.getElementById ? ctx.document.getElementById('assetsList')?.previousElementSibling : null;
          if (!apps.length) {
            if (assetsHeading && assetsHeading.tagName === 'H4') assetsHeading.textContent = 'Assets';
            list.innerHTML = '<li><span>No published app files yet for this workspace.</span><small></small></li>';
            return true;
          }
          if (assetsHeading && assetsHeading.tagName === 'H4') assetsHeading.textContent = 'Customer assets';
          apps.sort((a, b) => (b.ts || 0) - (a.ts || 0));
          list.innerHTML = apps.slice(0, 8).map(app => {
            const file = String(app.file || '');
            const label = app.brand ? `${app.brand} · ${file.split('/').pop() || file}` : (file.split('/').pop() || 'app.html');
            const when = app.ts ? new Date(app.ts * 1000).toLocaleDateString() : '';
            const href = app.url || (file ? `${ctx.publicOrigin()}/${file.replace(/^\/+/, '')}` : '');
            const nameHtml = href
              ? `<a href="${ctx.escapeAttr(href)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">${ctx.escCard(label)}</a>`
              : `<span>${ctx.escCard(label)}</span>`;
            return `<li>${nameHtml}<small>${ctx.escCard(app.template || app.theme || when || 'app')}</small></li>`;
          }).join('');

          // Customer assets use the same API on localhost and in production (R2).
          const assetsList = ctx.document && ctx.document.getElementById
            ? ctx.document.getElementById('assetsList') : null;
          if (assetsList) {
            try {
              const ares = await fetchFn(`${ctx.apiBase()}/api/assets?workspace=${encodeURIComponent(folder)}`);
              const adata = await ares.json().catch(() => ({}));
              const assets = Array.isArray(adata.assets) ? adata.assets : [];
              assetsList.innerHTML = assets.length
                ? assets.slice(0, 12).map(asset => {
                    const href = `${ctx.apiBase()}/api/assets/${encodeURIComponent(asset.id)}`;
                    const kb = asset.size ? ` · ${Math.max(1, Math.round(asset.size / 1024))} KB` : '';
                    return `<li><a href="${ctx.escapeAttr(href)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">${ctx.escCard(asset.name)}</a><small>${ctx.escCard(String(asset.contentType || 'file') + kb)}</small></li>`;
                  }).join('')
                : '<li><span>No assets yet for this workspace.</span><small></small></li>';
            } catch (err) {
              assetsList.innerHTML = '<li><span>Could not load assets.</span><small>offline</small></li>';
            }
          }
        } catch (err) {
          list.innerHTML = '<li><span>Could not load files for this workspace.</span><small>offline</small></li>';
        }
        return true;
      }
    }
  });
})();
