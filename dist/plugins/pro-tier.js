(function () {
  window.SPINE_PLUGINS.register({
    id: 'proTier',
    label: 'Pro tier preview',
    tier: 'pro',
    needsInput: true,
    description: 'Local-only Pro limits and upgrade demo; no billing or live account changes.',
    hooks: {
      authModal(ctx) {
        const proBox = ctx.proBox;
        if (!proBox) return;
        const isAccount = !!ctx.isAccount && !!ctx.spineMember;
        proBox.style.display = isAccount && ctx.spineMember.plan !== 'pro' ? '' : 'none';
        if (isAccount && ctx.spineMember.plan === 'pro' && ctx.subtitle) {
          ctx.subtitle.textContent += ' · Pro (local demo)';
        }
      },
      memberUI(ctx) {
        const nameEl = ctx.nameEl;
        if (!nameEl || !ctx.spineMember) return;
        const base = ctx.spineMember.fullName || ctx.spineMember.email;
        nameEl.textContent = base + (ctx.spineMember.plan === 'pro' ? ' · Pro' : '');
      },
      async upgradeClick(ctx) {
        const btn = ctx.btn;
        const msg = ctx.msg;
        btn.disabled = true;
        try {
          const data = await ctx.spineApiFetch('/api/members?action=upgrade', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
          });
          if (ctx.spineMember) {
            ctx.spineMember.plan = data.plan;
            ctx.spineMember.maxBrands = data.maxBrands;
            ctx.spineMember.maxWorkspaces = data.maxWorkspaces;
            ctx.spineMember.priorityPublishing = data.priorityPublishing;
            ctx.spineMember.instagramScheduling = data.instagramScheduling;
            ctx.spineMember.activityHistory = data.activityHistory;
          }
          ctx.updateMemberUI();
          ctx.openAuthModal('account');
          if (msg) { msg.style.color = 'var(--paid)'; msg.textContent = 'Pro preview enabled locally — no charge.'; }
        } catch (err) {
          if (msg) { msg.style.color = 'var(--unpaid)'; msg.textContent = `Upgrade preview failed: ${err.message}`; }
        } finally {
          btn.disabled = false;
        }
        return true;
      }
    }
  });
})();
