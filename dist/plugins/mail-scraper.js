(function () {
  window.SPINE_PLUGINS.register({
    id: 'mailScraper',
    label: 'Biovicta mail scraper',
    tier: 'free',
    needsInput: true,
    hidden: true, // Kept loaded for the agent-driven Biovicta product scrape; not a user-facing switch.
    description: 'Builds a product line from Biovicta product-ad emails and saves verbatim HTML templates.',
    hooks: {
      mailInit(ctx) {
        const doc = ctx.document || document;
        const win = ctx.window || window;
        const box = doc.getElementById('mailProducts');
        const msg = doc.getElementById('mailMsg');

        function render(products = [], saved = []) {
          if (!box) return;
          box.innerHTML = '';
          if (!products.length && !saved.length) {
            box.textContent = 'No Biovicta product ads with an HTML template found.';
            return;
          }
          products.forEach(product => {
            const row = doc.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0;';
            const label = doc.createElement('span');
            label.style.cssText = 'flex:1;min-width:140px;';
            label.textContent = product.name;
            const save = doc.createElement('button');
            save.type = 'button';
            save.className = 'mini';
            save.textContent = 'SAVE TEMPLATE';
            save.dataset.mailSave = product.id;
            row.append(label, save);
            box.appendChild(row);
          });
          saved.forEach(template => {
            const row = doc.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0;color:var(--paid);';
            const label = doc.createElement('span');
            label.style.cssText = 'flex:1;min-width:140px;';
            label.textContent = `✓ ${template.name}`;
            const open = doc.createElement('button');
            open.type = 'button';
            open.className = 'mini';
            open.textContent = 'OPEN HTML';
            open.dataset.mailOpen = template.id;
            row.append(label, open);
            box.appendChild(row);
          });
        }

        async function load(refresh = false) {
          try {
            const scanned = await ctx.spineApiFetch(
              refresh ? '/api/mail/scrape' : '/api/mail/products',
              refresh ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' } : {}
            );
            const saved = await ctx.spineApiFetch('/api/mail/templates');
            render(scanned.products || [], saved.templates || []);
            if (msg) msg.textContent = refresh
              ? `Scanned ${(scanned.products || []).length} product ads · ${(scanned.skipped || []).length} skipped`
              : '';
          } catch (err) {
            if (msg) msg.textContent = `Mail import failed: ${err.message}`;
          }
        }

        doc.getElementById('mailScrapeBtn')?.addEventListener('click', () => load(true));
        doc.getElementById('mailProducts')?.addEventListener('click', async (e) => {
          const openId = e.target.closest('[data-mail-open]')?.dataset.mailOpen;
          if (openId) {
            win.open(`${ctx.apiBase()}/api/mail/templates/${encodeURIComponent(openId)}/html`, '_blank', 'noopener');
            return;
          }
          const saveId = e.target.closest('[data-mail-save]')?.dataset.mailSave;
          if (!saveId) return;
          try {
            const res = await ctx.spineApiFetch('/api/mail/templates', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ messageId: saveId, workspace: ctx.activeWorkspaceSlug() })
            });
            if (msg) msg.textContent = `Saved “${res.template.name}” as-is · free for all users`;
            await load(false);
          } catch (err) {
            if (msg) msg.textContent = `Save failed: ${err.message}`;
          }
        });
        load(false);
        return true;
      }
    }
  });
})();
