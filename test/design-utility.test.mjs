import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyCleanSeed } from './clean-state.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const PLUGIN_FILES = ['registry.js', 'slider-a11y.js', 'modal-a11y.js', 'files-modal.js', 'pro-tier.js', 'mail-scraper.js', 'inbox.js'];

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `missing ${name}()`);
  let i = source.indexOf('{', start);
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated ${name}()`);
}

function element(tagName = 'div') {
  const classes = new Set();
  const el = {
    tagName, children: [], dataset: {}, attrs: {}, style: {}, textContent: '', listeners: {},
    classList: {
      toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); },
      contains: name => classes.has(name)
    },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    removeAttribute(name) { delete this.attrs[name]; },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    appendChild(child) { this.children.push(child); child.parentNode = this; },
    querySelectorAll: () => [],
    htmlSets: 0
  };
  let innerHTML = '';
  Object.defineProperty(el, 'innerHTML', {
    get: () => innerHTML,
    set: value => { innerHTML = String(value); el.htmlSets++; if (value === '') el.children = []; }
  });
  return el;
}

function loadPlugins(enabled = {}, doc = {}, fetchImpl = globalThis.fetch) {
  const features = Object.fromEntries(Object.entries(enabled).map(([id, value]) =>
    [id, typeof value === 'boolean' ? { enabled: value } : value]));
  const sandboxWindow = { SPINE_FEATURE_CONFIG: { features } };
  const location = { search: '' };
  for (const file of PLUGIN_FILES) {
    const source = fs.readFileSync(path.join(ROOT, 'plugins', file), 'utf8');
    new Function('window', 'location', 'URLSearchParams', 'document', 'fetch', source)(
      sandboxWindow, location, URLSearchParams, doc, fetchImpl
    );
  }
  return sandboxWindow.SPINE_PLUGINS;
}

test('waves slider dots are exposed to assistive tech', () => {
  const metaTag = html.match(/<div class="slider-meta" id="sliderMeta"[^>]*>/)[0];
  assert.ok(!metaTag.includes('aria-hidden'), 'sliderMeta must not hide its interactive dots');
  assert.ok(html.includes('<div class="slider-dots" id="sliderDots" role="group" aria-label="Choose an agent">'));
  assert.ok(html.includes('<span class="sr-only" id="sliderStatus" aria-live="polite" aria-atomic="true">'));
  const source = fs.readFileSync(path.join(ROOT, 'plugins', 'slider-a11y.js'), 'utf8');
  assert.ok(source.includes("btn.setAttribute('aria-current', 'true')"));
  assert.ok(source.includes("btn.setAttribute('aria-label'"));
  assert.ok(html.includes("call('sliderMeta'"));
});

test('slider dots keep focus and announce the active agent', () => {
  const doc = {
    activeElement: null,
    getElementById: id => doc.nodes[id] || null,
    createElement: tag => element(tag),
    nodes: {}
  };
  doc.nodes.agentSlider = element();
  doc.nodes.agentSlider.classList.toggle('is-3d', true);
  doc.nodes.sliderMeta = element();
  doc.nodes.sliderDots = element();
  doc.nodes.sliderStatus = element();
  doc.nodes.sliderPrev = element('button');
  doc.nodes.sliderNext = element('button');

  const registry = loadPlugins({ sliderA11y: true, modalA11y: false }, doc);
  const groups = [{ name: 'BRAINY' }, { name: 'BOOKI' }, { name: 'BRANDI' }];
  const api = new Function('document', 'SPINE_GROUPS', 'SPINE_FEATURES', 'goToSlide', 'escCard', 'window', `
    let sliderIndex = 0;
    ${extractFunction(html, 'updateSliderMeta')}
    return { updateSliderMeta, setIndex: i => { sliderIndex = i; } };
  `)(doc, groups, { sliderA11y: true, proTier: true }, () => {}, s => String(s), { SPINE_PLUGINS: registry });

  api.updateSliderMeta();
  assert.equal(doc.nodes.sliderDots.children.length, 3);
  const firstDot = doc.nodes.sliderDots.children[0];
  doc.activeElement = firstDot;
  assert.equal(firstDot.attrs['aria-current'], 'true');

  api.setIndex(1);
  api.updateSliderMeta();
  assert.equal(doc.nodes.sliderDots.children[0], firstDot, 'dots were re-created, dropping focus');
  assert.equal(doc.activeElement, firstDot, 'focused dot was removed from the DOM');
  assert.equal(firstDot.attrs['aria-current'], undefined);
  assert.equal(doc.nodes.sliderDots.children[1].attrs['aria-current'], 'true');
  assert.equal(doc.nodes.sliderStatus.textContent, 'Agent 2 of 3: BOOKI');
});

test('sliderA11y flag off restores legacy dot rendering', () => {
  const doc = {
    activeElement: null,
    getElementById: id => doc.nodes[id] || null,
    createElement: tag => element(tag),
    nodes: {}
  };
  doc.nodes.agentSlider = element();
  doc.nodes.agentSlider.classList.toggle('is-3d', true);
  doc.nodes.sliderMeta = element();
  doc.nodes.sliderDots = element();
  doc.nodes.sliderStatus = element();
  doc.nodes.sliderPrev = element('button');
  doc.nodes.sliderNext = element('button');

  const registry = loadPlugins({ sliderA11y: false, modalA11y: false }, doc);
  const groups = [{ name: 'BRAINY' }, { name: 'BOOKI' }];
  const api = new Function('document', 'SPINE_GROUPS', 'SPINE_FEATURES', 'escCard', 'goToSlide', 'window', `
    let sliderIndex = 0;
    ${extractFunction(html, 'updateSliderMeta')}
    return { updateSliderMeta, setIndex: i => { sliderIndex = i; } };
  `)(doc, groups, { sliderA11y: false, proTier: true }, s => String(s), () => {}, { SPINE_PLUGINS: registry });

  api.updateSliderMeta();
  assert.ok(doc.nodes.sliderDots.innerHTML.includes('slider-dot'), 'legacy dots rebuilt via innerHTML');
  assert.equal(doc.nodes.sliderStatus.textContent, '', 'no live status when flag is off');
  const setsAfterFirst = doc.nodes.sliderDots.htmlSets;
  api.setIndex(1);
  api.updateSliderMeta();
  assert.ok(doc.nodes.sliderDots.htmlSets > setsAfterFirst, 'legacy path re-creates dots on every update');
});

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function startServer(t, extraEnv = {}) {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spine-design-'));
  for (const file of ['server.mjs', 'index.html', 'data.json', 'features.json']) {
    fs.copyFileSync(path.join(ROOT, file), path.join(dir, file));
  }
  copyCleanSeed(ROOT, dir);
  fs.cpSync(path.join(ROOT, 'plugins'), path.join(dir, 'plugins'), { recursive: true });
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: dir,
    env: { ...process.env, SPINE_PORT: String(port), ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => {
    child.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${base}/api/members?action=me`);
      if (res.ok) return base;
    } catch { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('local server did not start');
}

test('local Pro upgrade path is demo-only and keeps free defaults', async (t) => {
  const base = await startServer(t);
  // Simulate a non-admin free member by disabling proTier.
  await fetch(`${base}/api/features/proTier`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: false })
  });

  const free = await (await fetch(`${base}/api/members?action=me`)).json();
  assert.equal(free.plan, 'free');
  assert.equal(free.brandCount, 1);
  assert.equal(free.maxBrands, 2);
  assert.equal(free.maxWorkspaces, 2);
  assert.equal(free.activityHistory, 50);
  const freeActivity = await (await fetch(`${base}/api/activity?limit=200`)).json();
  assert.equal(freeActivity.limit, 50);

  const upgrade = await fetch(`${base}/api/members?action=upgrade`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
  });
  const pro = await upgrade.json();
  // With proTier disabled, upgrade endpoint returns feature_disabled.
  assert.equal(upgrade.status, 404);
  assert.equal(pro.error, 'feature_disabled');

  // Re-enable proTier; admin (lucianvirtic) becomes Pro with unlimited pages.
  await fetch(`${base}/api/features/proTier`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: true })
  });
  const after = await (await fetch(`${base}/api/members?action=me`)).json();
  assert.equal(after.plan, 'pro');
  assert.equal(after.maxBrands, 10);
  assert.equal(after.maxApps, 10);
  const proActivity = await (await fetch(`${base}/api/activity?limit=200`)).json();
  assert.equal(proActivity.limit, 200);
  const workspaces = await (await fetch(`${base}/api/workspaces`)).json();
  assert.equal(workspaces.workspaces.length, 2, 'existing workspace contract unchanged');
});

test('plugin switches are readable and writable through the local API', async (t) => {
  const base = await startServer(t);
  const before = await (await fetch(`${base}/api/features`)).json();
  assert.equal(before.ok, true);
  assert.equal(before.features.modalA11y.enabled, true);

  const turnedOff = await fetch(`${base}/api/features/modalA11y`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: false })
  });
  const off = await turnedOff.json();
  assert.equal(off.ok, true);
  assert.equal(off.enabled, false);

  const after = await (await fetch(`${base}/api/features`)).json();
  assert.equal(after.features.modalA11y.enabled, false);
  const configScript = await (await fetch(`${base}/plugins/config.js`)).text();
  assert.ok(configScript.includes('window.SPINE_FEATURE_CONFIG='));
  assert.ok(configScript.includes('"modalA11y"'));
  assert.ok(configScript.includes('"enabled":false'));
  const pluginScript = await fetch(`${base}/plugins/modal-a11y.js`);
  assert.equal(pluginScript.status, 200);
});

function modalPreamble() {
  const start = html.indexOf('const SPINE_FOCUSABLE =');
  const end = html.indexOf('function spineOpenModal(');
  assert.ok(start >= 0 && end > start, 'missing shared modal helpers');
  return html.slice(start, end);
}

function modalApi(doc, modalA11y) {
  const names = ['spineOpenModal', 'spineCloseModal', 'spineActiveModal', 'spineModalFocusables',
    'spineModalKeydown', 'spineModalClick'];
  const source = [modalPreamble(), ...names.map(name => extractFunction(html, name))].join('\n');
  const registry = loadPlugins({ modalA11y }, doc);
  return new Function('document', 'SPINE_FEATURES', 'window', `
    ${source}
    return { spineOpenModal, spineCloseModal, spineModalFocusables, spineModalKeydown, spineModalClick };
  `)(doc, { modalA11y }, { SPINE_PLUGINS: registry });
}

function modalDoc() {
  const selector = html.match(/const SPINE_FOCUSABLE = '([^']+)'/)[1];
  const nodes = {};
  const roots = [];
  const doc = {
    activeElement: null,
    body: null,
    getElementById: id => nodes[id] || null,
    contains: el => roots.some(root => root === el || (root.contains && root.contains(el)))
  };
  function matches(el, sel) {
    if (sel === '[role="dialog"]') return el.role === 'dialog';
    if (sel === '[data-close]') return el.dataClose === true;
    if (sel === '[hidden]') return el.hidden === true;
    if (sel === selector) return el.focusable === true;
    return false;
  }
  function make(id, opts = {}) {
    const { open = false, role = '', dataClose = false, focusable = false, hidden = false } = opts;
    const classes = new Set(open ? ['open'] : []);
    const attrs = hidden ? { hidden: '' } : {};
    const el = {
      id, role, dataClose, focusable, hidden, attrs, style: {}, children: [], focusCount: 0,
      classList: {
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); }
      },
      setAttribute(name, value) { attrs[name] = String(value); },
      hasAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name); },
      addEventListener() {},
      appendChild(child) { this.children.push(child); child.parentNode = this; },
      _all() { return this.children.flatMap(child => [child, ...(child._all ? child._all() : [])]); },
      contains(other) { return other === this || this._all().includes(other); },
      querySelector(sel) { return this._all().find(child => matches(child, sel)) || null; },
      querySelectorAll(sel) { return this._all().filter(child => matches(child, sel)); },
      closest(sel) {
        for (let el = this; el; el = el.parentNode) if (matches(el, sel)) return el;
        return null;
      },
      getClientRects() { return hidden ? [] : [{}]; },
      focus() { doc.activeElement = el; this.focusCount++; }
    };
    nodes[id] = el;
    roots.push(el);
    return el;
  }
  return { doc, make };
}

test('all dialogs are focusable and use the shared modal helper', () => {
  for (const id of ['authModal', 'filesModal', 'brandModal', 'qcModal']) {
    assert.ok(html.includes(`id="${id}"`), `missing ${id}`);
    assert.ok(!new RegExp(`${id}\\.classList\\.add\\('open'\\)`).test(html), `${id} bypasses helper`);
  }
  assert.equal((html.match(/role="dialog" aria-modal="true"[^>]*tabindex="-1"/g) || []).length, 4);
  assert.ok(html.includes('const SPINE_FEATURES = Object.assign({ sliderA11y: true, proTier: true, modalA11y: true }'));
  assert.ok(html.includes("document.addEventListener('keydown', spineModalKeydown);"));
  assert.ok(html.includes("document.addEventListener('click', spineModalClick);"));
  for (const call of ['spineOpenModal(filesModal)', 'spineOpenModal(brandModal)', 'spineOpenModal(qcModal)',
    'spineOpenModal(modal, focusEl)', 'spineCloseModal(filesModal)', 'spineCloseModal(qcModal)',
    "spineCloseModal(document.getElementById('authModal'))"]) {
    assert.ok(html.includes(call), `missing ${call}`);
  }
});

test('modal helper traps Tab and restores focus to the trigger', () => {
  const { doc, make } = modalDoc();
  const trigger = make('filesBtn', { focusable: true });
  const modal = make('filesModal');
  const dialog = make('filesDialog', { role: 'dialog' });
  const close = make('filesClose', { dataClose: true, focusable: true });
  const link = make('filesLink', { focusable: true });
  modal.appendChild(dialog);
  dialog.appendChild(close);
  dialog.appendChild(link);
  const api = modalApi(doc, true);

  doc.activeElement = trigger;
  api.spineOpenModal(modal);
  assert.equal(modal.attrs['aria-hidden'], 'false');
  assert.equal(doc.activeElement, dialog, 'focus should enter the dialog');

  let prevented = 0;
  doc.activeElement = link;
  api.spineModalKeydown({ key: 'Tab', preventDefault: () => { prevented++; } });
  assert.equal(doc.activeElement, close, 'Tab from last focusable wraps to first');
  assert.equal(prevented, 1);
  doc.activeElement = close;
  api.spineModalKeydown({ key: 'Tab', shiftKey: true, preventDefault() {} });
  assert.equal(doc.activeElement, link, 'Shift+Tab from first wraps to last');

  api.spineModalClick({ target: close });
  assert.equal(modal.attrs['aria-hidden'], 'true');
  assert.equal(doc.activeElement, trigger, 'closing returns focus to the trigger');
});

test('Escape closes only the active modal; modalA11y=0 keeps legacy behavior', () => {
  const { doc, make } = modalDoc();
  const trigger = make('brandBtn', { focusable: true });
  const auth = make('authModal');
  const authCard = make('authCard', { role: 'dialog' });
  const authCancel = make('authCancel', { focusable: true });
  auth.appendChild(authCard);
  authCard.appendChild(authCancel);
  const brand = make('brandModal');
  const brandPanel = make('brandPanel', { role: 'dialog' });
  brand.appendChild(brandPanel);
  const editBtn = make('brandEditBtn', { focusable: true });
  editBtn.style.display = 'block';
  const api = modalApi(doc, true);

  doc.activeElement = trigger;
  api.spineOpenModal(auth, authCancel);
  api.spineOpenModal(brand);
  assert.equal(doc.activeElement, brandPanel);
  api.spineModalKeydown({ key: 'Escape', preventDefault() {} });
  assert.equal(brand.attrs['aria-hidden'], 'true');
  assert.equal(auth.attrs['aria-hidden'], 'false', 'only the most recently opened modal closes');
  assert.equal(editBtn.style.display, 'none', 'Brandi edit button cleanup still runs');
  api.spineModalKeydown({ key: 'Escape', preventDefault() {} });
  assert.equal(auth.attrs['aria-hidden'], 'true');
  assert.equal(doc.activeElement, trigger);

  const legacy = modalDoc();
  const legacyTrigger = legacy.make('qcBtn', { focusable: true });
  const qc = legacy.make('qcModal');
  const qcPanel = legacy.make('qcPanel', { role: 'dialog' });
  qc.appendChild(qcPanel);
  const legacyApi = modalApi(legacy.doc, false);
  legacy.doc.activeElement = legacyTrigger;
  legacyApi.spineOpenModal(qc);
  assert.equal(legacy.doc.activeElement, legacyTrigger, 'no forced focus when flag is off');
  legacy.doc.activeElement = qcPanel;
  legacyApi.spineModalKeydown({ key: 'Escape', preventDefault() {} });
  assert.equal(qc.attrs['aria-hidden'], 'true', 'Escape still closes with flag off');
  legacy.doc.activeElement = qcPanel;
  legacyApi.spineModalKeydown({ key: 'Tab', preventDefault() {} });
  assert.equal(legacy.doc.activeElement, qcPanel, 'no Tab trap when flag is off');
});

test('account plugin panel only switches user-input plugins and grays out always-on ones', () => {
  const doc = { createElement: tag => element(tag) };
  const registry = loadPlugins({
    sliderA11y: true, modalA11y: true, filesModal: true, proTier: true, 'bio-products': true
  }, doc);

  const items = registry.list();
  const bioItem = items.find(item => item.id === 'bio-products');
  assert.ok(bioItem, 'bio-products plugin must load');
  assert.equal(bioItem.hidden, false, 'bio-products is rendered only when explicitly mentioned');
  assert.equal(bioItem.needsInput, true, 'bio-products has a user toggle in the account panel');
  assert.equal(items.find(item => item.id === 'filesModal').needsInput, true);
  assert.equal(items.find(item => item.id === 'proTier').needsInput, true);
  assert.equal(items.find(item => item.id === 'sliderA11y').needsInput, false);
  assert.equal(items.find(item => item.id === 'modalA11y').needsInput, false);

  // Do not display plugins as a checkbox list; render nothing unless explicitly mentioned.
  const none = element();
  assert.equal(registry.renderPanel(none, () => {}), 0, 'no plugins are displayed by default');
  assert.equal(none.children.length, 0, 'panel stays empty unless a plugin is mentioned');

  const container = element();
  const mentioned = ['proTier']; // only mentioned plugins are rendered
  const count = registry.renderPanel(container, () => {}, { mentioned });
  assert.equal(count, 1, 'only mentioned, visible plugins are counted');

  // plugins are thumbnail cards the user can enable/disable, not a checkbox list
  const cards = container.children.filter(child => child.className.includes('plugin-thumb'));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].tagName, 'button');
  assert.equal(cards[0].dataset.plugin, 'proTier');
  assert.equal(cards[0].disabled, false, 'proTier must stay switchable');
  assert.equal(cards[0].attrs['aria-pressed'], 'true');
  assert.ok(!container.children.some(child => child.tagName === 'input'), 'no checkbox list');
  assert.ok(cards[0].children.some(child => child.className.includes('plugin-thumb__img')), 'has a thumbnail');
  assert.ok(cards[0].children.some(child => child.className.includes('plugin-thumb__title') && child.textContent.length > 0), 'has a short title');
  assert.ok(cards[0].children.some(child => child.className.includes('plugin-thumb__desc')), 'has a short description');
  assert.equal(container.children.find(child => child.dataset.plugin === 'sliderA11y'), undefined, 'unmentioned plugins must not be listed');

  // The renamed plugin is switchable when the account panel mentions it.
  const bioPanel = element();
  const bioCount = registry.renderPanel(bioPanel, () => {}, { mentioned: ['bio-products'] });
  assert.equal(bioCount, 1, 'bio-products appears when mentioned');
  assert.equal(bioPanel.children.find(child => child.dataset.plugin === 'bio-products').disabled, false);
});

test('files modal shows workspace-aware app files instead of hardcoded demos', async () => {
  const modalBlock = html.slice(html.indexOf('<div class="modal" id="filesModal"'), html.indexOf('<!-- Brandi unified popup'));
  for (const stale of ['logo-neon.svg', 'palette.png', 'brand-brief.pdf', 'landing-v2.html']) {
    assert.ok(!modalBlock.includes(stale), `files modal still hardcodes ${stale}`);
  }
  assert.ok(modalBlock.includes('id="filesWorkspace"'));
  assert.ok(modalBlock.includes('id="filesList"'));
  assert.ok(modalBlock.includes('id="filesTheme"'));

  const source = fs.readFileSync(path.join(ROOT, 'plugins', 'files-modal.js'), 'utf8');
  assert.ok(source.includes('/api/apps?list=1&customer='));
  assert.ok(source.includes('No published app files yet for this workspace.'));
  assert.ok(html.includes('async function openFilesModal()'));

  const doc = {
    activeElement: null,
    getElementById: id => doc.nodes[id] || null,
    nodes: {
      filesModal: element(),
      filesList: element('ul'),
      filesWorkspace: element('p'),
      filesTheme: element('p')
    }
  };
  doc.nodes.filesModal.attrs['aria-hidden'] = 'true';
  const fetchCalls = [];
  const fetchFn = async (url) => {
    fetchCalls.push(url);
    return { json: async () => ({ apps: [{ file: 'acme/app.html', brand: 'Acme', ts: 1700000000, template: 'Neon Bloom' }] }) };
  };
  const registry = loadPlugins({ filesModal: true, modalA11y: false }, doc, fetchFn);
  const body = 'async ' + extractFunction(html, 'openFilesModal');
  const api = new Function('document', 'window', 'spineWorkspace', 'brandState', 'TEMPLATES', 'templateIdOf', 'slugFile', 'publicOrigin', 'apiBase', 'escCard', 'escapeAttr', 'spineOpenModal', 'filesModal', `
    ${body}
    return { openFilesModal };
  `)(
    doc,
    { SPINE_PLUGINS: registry },
    { name: 'Acme Co', slug: 'acme-co' },
    { brandName: 'Acme', selectedCustomer: 'Acme', curTpl: 0, appliedTplId: 'neon-bloom' },
    [{ name: 'Neon Bloom' }],
    t => t.name.toLowerCase().replace(/\s+/g, '-'),
    v => String(v || '').toLowerCase().replace(/\s+/g, '_'),
    () => 'https://spine.moda',
    () => 'http://127.0.0.1:8787',
    s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;', "'":'&#39;' }[c])),
    s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;', "'":'&#39;' }[c])),
    modal => { modal.attrs['aria-hidden'] = 'false'; modal.classList.toggle('open', true); },
    doc.nodes.filesModal
  );

  await api.openFilesModal();
  assert.equal(doc.nodes.filesWorkspace.textContent, 'Workspace: Acme Co');
  assert.ok(doc.nodes.filesTheme.textContent.includes('Neon Bloom'));
  assert.ok(fetchCalls[0].includes('/api/apps?list=1&customer=acme-co'));
  assert.ok(doc.nodes.filesList.innerHTML.includes('Acme'));
  assert.ok(doc.nodes.filesList.innerHTML.includes('app.html'));
  assert.equal(doc.nodes.filesModal.attrs['aria-hidden'], 'false');
});

test('add-to-collection has a manual-entry fallback that reuses the same commit path', () => {
  assert.match(html, /id="creatorManualBtn"/);
  assert.match(html, /id="creatorManual"/);
  assert.match(html, /const commitProduct = \(product\) =>/);
  assert.match(html, /productImageProxy\(imageUrl\.toString\(\)\)/);
  assert.ok(!/javascript:/i.test(html.slice(html.indexOf('function createAddToCollectionPanel'), html.indexOf('function renderSpineBuilder'))), 'no javascript: links in add-to-collection panel');
});
