(function () {
  // Inbox plugin: a compact unread strip on the collapsed SPINE agent card.
  // It is injected outside .agent-card__body so it stays visible while closed.
  let controller = null;

  window.SPINE_PLUGINS.register({
    id: 'inbox',
    label: 'Inbox',
    tier: 'free',
    needsInput: true,
    description: 'Latest 3 unread emails on the collapsed SPINE agent card.',
    hooks: {
      inboxInit(ctx) {
        const doc = ctx.document || document;
        const plugins = window.SPINE_PLUGINS;
        const card = doc.querySelector('.agent-card[data-agent="spine"]');
        if (!card) return false;

        const widget = doc.createElement('div');
        widget.className = 'inbox-widget';
        widget.id = 'inboxWidget';
        widget.innerHTML = '<div class="inbox-widget__head">INBOX</div><div class="inbox-widget__list"></div>';
        card.appendChild(widget);
        const head = widget.querySelector('.inbox-widget__head');
        const list = widget.querySelector('.inbox-widget__list');

        async function load() {
          try {
            const res = await ctx.spineApiFetch('/api/mail/inbox?limit=3');
            const messages = res.messages || [];
            head.textContent = `INBOX · ${res.unread} unread`;
            list.innerHTML = '';
            messages.forEach(m => {
              const row = doc.createElement('div');
              row.className = 'inbox-widget__row';
              const from = String(m.from || '').replace(/<[^>]+>/g, '').trim();
              row.textContent = `${from} · ${m.subject}`;
              row.title = `${m.from}\n${m.subject}\n${m.preview || ''}`;
              list.appendChild(row);
            });
            if (!messages.length) list.textContent = 'No unread emails.';
          } catch (err) {
            head.textContent = 'INBOX';
            list.textContent = 'Inbox unavailable';
          }
        }

        function sync() {
          const on = plugins ? plugins.isEnabled('inbox') : true;
          widget.style.display = on ? '' : 'none';
          if (on) load();
        }

        controller = { sync, load };
        sync();
        return true;
      },
      featureToggle(payload) {
        if (payload && payload.id === 'inbox') controller?.sync();
      }
    }
  });
})();
