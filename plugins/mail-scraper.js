(function () {
  // The widget lives inside the SPINE agent card. It only shows Biovicta product
  // ads: the server keeps senders ending in @biovicta.ro whose subject is an ad
  // and whose body contains an HTML template.
  let controller = null;

  window.SPINE_PLUGINS.register({
    id: 'bio-products',
    label: 'Bio-products',
    tier: 'free',
    needsInput: true,
    // Rendered only when explicitly mentioned (account panel), never as a checkbox list row.
    description: 'Opens an HTML template of product ads from @biovicta.ro inside the SPINE agent widget.',
    hooks: {
      mailInit(ctx) {
        const doc = ctx.document || document;
        const win = ctx.window || window;
        const plugins = window.SPINE_PLUGINS;

        const widget = doc.getElementById('bioWidget');
        const box = doc.getElementById('bioProducts');
        const msg = doc.getElementById('bioMsg');
        const preview = doc.getElementById('bioTemplate');
        const frame = doc.getElementById('bioTemplateFrame');
        const scanBtn = doc.getElementById('bioScanBtn');

        let products = [];
        let saved = [];
        const adsByTemplate = new Map();

        function showHtml(html, name) {
          // Preview links open in a new tab instead of navigating the sandboxed frame.
          if (frame) frame.srcdoc = html ? String(html).replace(/<a\b/gi, '<a target="_blank" rel="noopener"') : '';
          if (preview) {
            preview.style.display = html ? '' : 'none';
            const label = doc.getElementById('bioTemplateLabel');
            if (label) label.textContent = name
              ? `HTML template · ${name} · @biovicta.ro ads only`
              : 'HTML template · @biovicta.ro ads only';
          }
        }

        function render() {
          if (!box) return;
          box.innerHTML = '';
          if (!products.length && !saved.length) {
            box.textContent = 'No Biovicta product ads with an HTML template found.';
            showHtml('');
            return;
          }
          products.forEach(product => {
            const row = doc.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0;';
            const label = doc.createElement('button');
            label.type = 'button';
            label.className = 'bio-product-name';
            label.style.cssText = 'flex:1;min-width:140px;text-align:left;background:none;border:0;color:inherit;padding:0;cursor:pointer;text-decoration:underline;';
            label.textContent = product.name;
            label.title = 'Preview this ad HTML template';
            label.addEventListener('click', () => showHtml(product.html, product.name));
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
            const label = doc.createElement('button');
            label.type = 'button';
            label.className = 'bio-product-name';
            label.style.cssText = 'flex:1;min-width:140px;text-align:left;background:none;border:0;color:inherit;padding:0;cursor:pointer;text-decoration:underline;';
            label.textContent = `✓ ${template.name}`;
            label.addEventListener('click', async () => {
              try {
                const res = await ctx.spineApiFetch(`/api/mail/templates/${encodeURIComponent(template.id)}/html`);
                showHtml(await res.text(), template.name);
              } catch (err) {
                if (msg) msg.textContent = `Preview failed: ${err.message}`;
              }
            });
            const open = doc.createElement('button');
            open.type = 'button';
            open.className = 'mini';
            open.textContent = 'OPEN HTML';
            open.dataset.mailOpen = template.id;
            row.append(label, open);
            box.appendChild(row);
          });
          // Default preview: the first ad template from @biovicta.ro.
          if (products.length && products[0].html) showHtml(products[0].html, products[0].name);
        }

        async function load(refresh = false) {
          try {
            const scanned = await ctx.spineApiFetch(
              refresh ? '/api/mail/scrape' : '/api/mail/products',
              refresh ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' } : {}
            );
            const templates = await ctx.spineApiFetch('/api/mail/templates');
            let ads = [];
            try {
              const res = await ctx.spineApiFetch('/api/mail/ads');
              ads = res.ads || [];
            } catch {}
            adsByTemplate.clear();
            ads.forEach(ad => adsByTemplate.set(ad.templateId, ad));
            products = scanned.products || [];
            saved = templates.templates || [];
            render();
            if (msg) msg.textContent = refresh
              ? `Scanned ${products.length} product ads · ${(scanned.skipped || []).length} skipped · @biovicta.ro only`
              : `${products.length} product ads · @biovicta.ro only`;
          } catch (err) {
            if (msg) msg.textContent = `Mail import failed: ${err.message}`;
          }
        }

        function sync() {
          const on = plugins ? plugins.isEnabled('bio-products') : true;
          if (widget) widget.style.display = on ? '' : 'none';
          if (on) load(false);
          else showHtml('');
        }

        scanBtn?.addEventListener('click', () => load(true));
        box?.addEventListener('click', async (e) => {
          const openId = e.target.closest('[data-mail-open]')?.dataset.mailOpen;
          if (openId) {
            const ad = adsByTemplate.get(openId);
            const href = ad && ctx.productAdHref
              ? ctx.productAdHref(ad)
              : `${ctx.apiBase()}/api/mail/templates/${encodeURIComponent(openId)}/html`;
            win.open(href, '_blank', 'noopener');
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
            if (res.ad) adsByTemplate.set(res.template.id, res.ad);
            if (res.ad && ctx.addProductAd) ctx.addProductAd(res.ad);
            if (msg) msg.textContent = `Saved “${res.template.name}” · in MY SHOPPING LIST`;
            await load(false);
          } catch (err) {
            if (msg) msg.textContent = `Save failed: ${err.message}`;
          }
        });

        controller = { sync, load };
        sync();
        return true;
      },
      featureToggle(payload) {
        if (payload && payload.id === 'bio-products') controller?.sync();
      }
    }
  });
})();
