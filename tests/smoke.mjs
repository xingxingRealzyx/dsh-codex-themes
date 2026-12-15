// Smoke test for the hand-built Codex themes client bundle.
// Run: node tests/smoke.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { inflateSync } from 'node:zlib';

const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

const ok = (cond, msg) => {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok - ${msg}`);
};

function createHarness({ storage = {}, hostStatus = 'ready', hostPreference = 'system', viewport = { width: 1200, height: 900 } } = {}) {
  const store = new Map(Object.entries(storage));
  const localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: key => { store.delete(key); },
  };

  const styles = [];
  const bodyAttrs = new Map();
  const centerCol = {
    style: {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 900 }; },
  };
  const document = {
    head: {
      appendChild(el) { styles.push(el); el.parentNode = document.head; },
      removeChild(el) { const i = styles.indexOf(el); if (i >= 0) styles.splice(i, 1); el.parentNode = null; },
    },
    body: {
      setAttribute(name, value) { bodyAttrs.set(name, value); },
      removeAttribute(name) { bodyAttrs.delete(name); },
    },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), dataset: {}, textContent: '', parentNode: null };
    },
    querySelector(selector) {
      return String(selector).includes('centerCol') ? centerCol : null;
    },
  };

  const warnings = [];
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children };
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      return getSnapshot();
    },
    useState(initial) {
      return [typeof initial === 'function' ? initial() : initial, function () {}];
    },
    useRef(initial) {
      return { current: initial };
    },
    useEffect() {},
    useLayoutEffect(fn) {
      fn();
    },
  };

  const themeListeners = new Set();
  let preference = 'system';
  let durablePreference = hostPreference;
  let hostStatusValue = hostStatus;
  let themes = [
    { id: 'light', colorScheme: 'light', tokens: {} },
    { id: 'dark', colorScheme: 'dark', tokens: {} },
  ];
  /** source -> { seq, tokens } — mirrors ThemeRuntime.overrideTokens layering. */
  const overrides = new Map();
  let overrideSeq = 0;

  const composeActive = base => {
    if (overrides.size === 0) return base;
    const tokens = { ...base.tokens };
    for (const layer of [...overrides.values()].sort((a, b) => a.seq - b.seq)) {
      for (const [name, modes] of Object.entries(layer.tokens)) {
        tokens[name] = modes[base.colorScheme];
      }
    }
    return { ...base, tokens };
  };
  const snapshot = () => ({
    preference,
    fontSizes: { text: 14, code: 11, terminal: 13 },
    fontFamilies: { text: '', code: '', terminal: '' },
    active: composeActive(themes.find(theme => theme.id === (preference === 'system' ? 'dark' : preference))),
    themes: [...themes],
    revision: 0,
  });
  const emitTheme = () => { for (const listener of [...themeListeners]) listener(snapshot()); };

  const theme = {
    getTheme: snapshot,
    register(definition) {
      if (themes.some(t => t.id === definition.id)) throw new Error(`duplicate ${definition.id}`);
      themes = [...themes, definition];
      emitTheme();
      return () => {
        themes = themes.filter(t => t.id !== definition.id);
        if (preference === definition.id) preference = 'system';
        emitTheme();
      };
    },
    setTheme(id) {
      if (id !== 'system' && !themes.some(t => t.id === id)) throw new Error(`unknown ${id}`);
      if (preference === id) return;
      preference = id;
      // The real Host settings scope accepts built-in preferences.
      if (id === 'light' || id === 'dark' || id === 'system') durablePreference = id;
      emitTheme();
    },
    overrideTokens(source, tokens) {
      for (const [name, modes] of Object.entries(tokens)) {
        if (!modes || typeof modes.light !== 'string' || typeof modes.dark !== 'string') {
          throw new TypeError(`theme override "${name}" must map to a { light, dark } pair`);
        }
      }
      const layer = { seq: overrideSeq++, tokens };
      overrides.set(source, layer);
      emitTheme();
      return () => {
        if (overrides.get(source) !== layer) return;
        overrides.delete(source);
        emitTheme();
      };
    },
  };

  const localeRegistrations = new Map();
  const locale = {
    register(ns, dicts) {
      localeRegistrations.set(ns, dicts);
      return () => { localeRegistrations.delete(ns); };
    },
    bind(ns) {
      return key => {
        const dicts = localeRegistrations.get(ns) || {};
        return (dicts.en && dicts.en[key]) || key;
      };
    },
  };

  const slotRegistrations = [];
  const serviceDisposers = [];
  const slots = {
    inject(_key, callback) {
      const dispose = callback();
      serviceDisposers.push(() => { if (typeof dispose === 'function') dispose(); });
      return () => { if (typeof dispose === 'function') dispose(); };
    },
    register(options, component) {
      const registration = { options, component };
      slotRegistrations.push(registration);
      return () => {
        const index = slotRegistrations.indexOf(registration);
        if (index >= 0) slotRegistrations.splice(index, 1);
      };
    },
  };

  const hostListeners = new Set();
  const host = {
    getSnapshot: () => ({
      status: hostStatusValue,
      value: hostStatusValue === 'ready' ? { preference: durablePreference } : undefined,
      base: undefined,
      user: undefined,
      revision: hostStatusValue === 'ready' ? 1 : undefined,
      writable: true,
    }),
    subscribe(listener) {
      hostListeners.add(listener);
      return () => { hostListeners.delete(listener); };
    },
  };
  const configForms = {
    get: name => {
      if (name !== 'ui-theme') throw new Error(`unknown namespace ${name}`);
      return host;
    },
  };

  const effects = [];
  const ctx = {
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === 'function') effects.push(dispose);
      return () => {};
    },
    on(event, listener) {
      if (event !== 'theme/change') throw new Error(`unexpected event ${event}`);
      themeListeners.add(listener);
      return () => { themeListeners.delete(listener); };
    },
    theme,
    locale,
    slots,
    configForms,
  };

  return {
    ctx, document, localStorage, store, styles, warnings, React, theme, locale,
    localeRegistrations, slotRegistrations, themeListeners, overrides,
    centerCol, bodyAttrs, viewport,
    get preference() { return preference; },
    get durablePreference() { return durablePreference; },
    get activeTokens() { return snapshot().active.tokens; },
    /** Simulate ThemeRuntime.adopt() reading the durable Host preference. */
    adopt() {
      if (preference !== durablePreference) {
        preference = durablePreference;
        emitTheme();
      }
    },
    /** Simulate any theme/change publication (font change, reconnect, etc.). */
    publish() { emitTheme(); },
    setHost(status, preferred) {
      hostStatusValue = status;
      durablePreference = preferred;
      if (status === 'ready') {
        preference = preferred;
        emitTheme();
      }
      for (const listener of [...hostListeners]) listener();
    },
    dispose() {
      while (effects.length > 0) effects.pop()();
      while (serviceDisposers.length > 0) serviceDisposers.pop()();
    },
  };
}

function loadBundle(harness) {
  const registrations = [];
  const window = {
    __ModuleLoader__: {
      load(registration) { registrations.push(registration); },
    },
    innerWidth: harness.viewport.width,
    innerHeight: harness.viewport.height,
    addEventListener() {},
    removeEventListener() {},
  };
  const sandbox = {
    window,
    document: harness.document,
    localStorage: harness.localStorage,
    console: { warn: (...args) => harness.warnings.push(args.join(' ')), log: console.log },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const registration = registrations[0];
  const moduleExports = registration.factory(name => {
    if (name === 'react') return harness.React;
    throw new Error(`unexpected module require: ${name}`);
  });
  return { registration, moduleExports };
}

function renderNode(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return null;
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(renderNode);
  if (typeof node.type === 'function') {
    const rendered = node.type({ ...node.props, children: node.children });
    return renderNode(rendered);
  }
  return {
    type: node.type,
    props: node.props,
    children: node.children.map(renderNode),
  };
}

function flatten(tree, out = []) {
  if (tree === null || tree === undefined) return out;
  if (Array.isArray(tree)) { for (const item of tree) flatten(item, out); return out; }
  if (typeof tree === 'object') {
    out.push(tree);
    if (Array.isArray(tree.children)) for (const child of tree.children) flatten(child, out);
  }
  return out;
}


// Minimal PNG decoder for the generated 8-bit RGBA, non-interlaced overlay assets.
function decodeRgbaPng(buffer) {
  if (!buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    throw new Error('not a PNG');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const depth = data[8];
      const colorType = data[9];
      const interlace = data[12];
      if (depth !== 8 || colorType !== 6 || interlace !== 0) {
        throw new Error(`expected 8-bit RGBA non-interlaced PNG, got depth ${depth} color ${colorType} interlace ${interlace}`);
      }
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const row = raw.subarray(pos, pos + stride);
    pos += stride;
    const prev = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    const cur = pixels.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) {
        throw new Error(`unsupported PNG filter ${filter}`);
      }
      cur[x] = (row[x] + predictor) & 0xff;
    }
  }
  return {
    width,
    height,
    alphaAt(x, y) { return pixels[(y * width + x) * 4 + 3]; },
  };
}

function channel(value) {
  const unit = value / 255;
  return unit <= 0.03928 ? unit / 12.92 : Math.pow((unit + 0.055) / 1.055, 2.4);
}
function luminance(hex) {
  const value = hex.replace('#', '');
  return 0.2126 * channel(parseInt(value.slice(0, 2), 16))
    + 0.7152 * channel(parseInt(value.slice(2, 4), 16))
    + 0.0722 * channel(parseInt(value.slice(4, 6), 16));
}
function contrast(a, b) {
  let first = luminance(a);
  let second = luminance(b);
  if (first < second) [first, second] = [second, first];
  return (first + 0.05) / (second + 0.05);
}

// ---------------------------------------------------------------------------
// 1. Loader contract, registration and definitions
// ---------------------------------------------------------------------------
const harness = createHarness({ hostStatus: 'ready', hostPreference: 'system' });
const { registration, moduleExports } = loadBundle(harness);
ok(registration.id === '@local/dsh-codex-themes', 'loader registration id matches package name');
ok(typeof moduleExports.apply === 'function', 'exports.apply is a function');
ok(Array.isArray(moduleExports.inject), 'exports.inject is an array');
for (const service of ['slots', 'locale', 'theme', 'configForms']) {
  ok(moduleExports.inject.includes(service), `inject declares ${service}`);
}

moduleExports.apply(harness.ctx);
const groups = harness.slotRegistrations.filter(item => item.options.name === 'settings.general.group');
ok(groups.length === 2, 'two settings group registrations (themes + fish overlay)');
ok(harness.slotRegistrations.length === 3, 'one shell overlay registration alongside the two groups');
const group = groups[0];
ok(group.options.name === 'settings.general.group', 'group registers into settings.general.group');
ok(group.options.id === 'codex-themes', 'group id is codex-themes');
ok(group.options.order === 15, 'group order places it after Preferences');
ok(group.options.locale === 'codex-themes', 'group uses its own locale namespace');
ok(group.options.label() === 'Themes', 'group label resolves from locale');
ok(typeof group.component === 'function', 'group resolves to a component');
const fishGroup = groups.find(item => item.options.id === 'fish-overlay');
ok(fishGroup !== undefined, 'fish overlay group registers into settings.general.group');
ok(fishGroup.options.order === 16, 'fish overlay group follows the themes group');
ok(fishGroup.options.label() === 'Fish overlay', 'fish overlay group label resolves from locale');
const shellOverlay = harness.slotRegistrations.find(item => item.options.name === 'shell.overlay');
ok(shellOverlay !== undefined && shellOverlay.options.id === 'codex-themes-fish-overlay', 'decorative overlay registers into shell.overlay');
ok(shellOverlay.options.locale === 'codex-themes', 'overlay slot uses the plugin locale for its drag label');
ok(harness.styles.length === 1, 'one style tag injected');
ok(harness.styles[0].textContent.includes('.dsh-ct-card'), 'CSS contains gallery card rules');
ok(harness.styles[0].textContent.includes('[aria-pressed="true"]'), 'CSS contains selected card rules');
ok(harness.styles[0].textContent.includes('corner-shape: round'), 'CSS keeps pills/circles round under superellipse styling');
ok(harness.styles[0].textContent.includes('.dsh-fish-overlay-root'), 'CSS contains fish overlay handle layer rules');
ok(harness.styles[0].textContent.includes('body[data-dsh-fish-active]'), 'CSS contains the conversation-background transparency rule');
ok(harness.styles[0].textContent.includes('.dsh-fish-move'), 'CSS contains the move handle');
ok(harness.styles[0].textContent.includes('cursor: grab'), 'move handle shows a drag cursor');
ok(harness.styles[0].textContent.includes('.dsh-fish-resize'), 'CSS contains the corner zoom handle');
ok(harness.styles[0].textContent.includes('z-index: 1'), 'fish handle layer paints above other overlay entries so its controls stay clickable');
ok(harness.styles[0].textContent.includes('.dsh-fish-check'), 'CSS contains fish picker selection badge');
ok(harness.styles[0].textContent.includes('.dsh-fish-preview'), 'CSS contains fish picker preview rules');
const localeDicts = harness.localeRegistrations.get('codex-themes');
ok(localeDicts && localeDicts.en && localeDicts.zh, 'locale registers en and zh dictionaries');
ok(typeof localeDicts.en['group.label'] === 'string' && localeDicts.en['group.label'].length > 0, 'en labels present');
ok(typeof localeDicts.zh['group.label'] === 'string' && localeDicts.zh['group.label'].length > 0, 'zh labels present');
ok(typeof localeDicts.en['gallery.reset'] === 'string' && typeof localeDicts.zh['gallery.reset'] === 'string', 'reset labels present');
ok(typeof localeDicts.en['overlay.group.label'] === 'string' && typeof localeDicts.zh['overlay.group.label'] === 'string', 'overlay group labels present');
ok(typeof localeDicts.en['overlay.pajama'] === 'string' && typeof localeDicts.zh['overlay.pajama'] === 'string', 'overlay option labels present');
ok(localeDicts.en['overlay.dragLabel'] && localeDicts.zh['overlay.dragLabel'], 'overlay drag labels present');

const registered = harness.theme.getTheme().themes;
const presetIds = registered.map(theme => theme.id);
ok(registered.length === 11, 'two built-ins plus nine namespaced presets registered');
for (const id of ['matrix', 'codex', 'one-dark', 'catppuccin-mocha', 'tokyo-night', 'nord', 'dracula', 'gruvbox-dark', 'monokai']) {
  ok(presetIds.includes(`codex-themes:${id}`), `theme codex-themes:${id} registered`);
}

// ---------------------------------------------------------------------------
// 2. Matrix token sheet
// ---------------------------------------------------------------------------
const matrix = registered.find(theme => theme.id === 'codex-themes:matrix');
ok(matrix.colorScheme === 'dark', 'Matrix builds on the dark base palette');
const mt = matrix.tokens;
const tokenNames = Object.keys(mt);
ok(tokenNames.length === 181, `Matrix overrides the full token sheet (${tokenNames.length} tokens)`);
ok(mt['--dsw-alias-bg-base'] === '#040805', 'Matrix base surface #040805');
ok(mt['--dsw-specific-sidebar-fill'] === '#020402', 'Matrix sidebar #020402');
ok(mt['--dsw-alias-brand-primary'] === '#1eff5a', 'Matrix accent #1eff5a');
ok(mt['--dsw-alias-label-primary'] === '#b8ffca', 'Matrix ink #b8ffca');
ok(mt['--dsw-alias-state-error-primary'] === '#fa423e', 'Matrix diff removal red #fa423e');
ok(mt['--dsw-alias-state-success-primary'] === '#1eff5a', 'Matrix addition green #1eff5a');
ok(mt['--shiki-token-keyword'] === '#1eff5a', 'Matrix keyword syntax color #1eff5a');
ok(mt['--shiki-token-function'] === '#6cff95', 'Matrix function syntax color #6cff95');
ok(mt['--shiki-token-comment'] === '#5d8a68', 'Matrix comment syntax color #5d8a68');
ok(mt['--dsw-alias-label-primary-foreground'] === '#0a0a0a', 'Matrix on-accent ink is dark');
ok(typeof mt['--dsw-menu-surface-fill'] === 'string' && mt['--dsw-menu-surface-fill'].startsWith('rgba('), 'menu surface fill is themed');
ok(tokenNames.every(name => typeof mt[name] === 'string' && mt[name].length > 0 && !mt[name].includes('undefined')), 'all Matrix token values are concrete strings');
for (const required of [
  '--dsw-alias-bg-layer-1', '--dsw-alias-bg-overlay', '--dsw-alias-border-l2',
  '--dsw-alias-button-primary-fill', '--dsw-alias-label-secondary',
  '--dsw-alias-state-warn-primary', '--dsw-alias-markdown-code-block',
  '--dsw-specific-input-major', '--dsw-alias-onboarding-accent',
  '--dsw-menu-surface-fill', '--dsw-specific-menu',
]) {
  ok(Object.prototype.hasOwnProperty.call(mt, required), `Matrix defines ${required}`);
}

// Other presets produce different surfaces, stay fully populated and keep
// their own label ladders readable on the settings panel surface.
for (const id of ['codex', 'one-dark', 'catppuccin-mocha', 'tokyo-night', 'nord', 'dracula', 'gruvbox-dark', 'monokai']) {
  const theme = registered.find(item => item.id === `codex-themes:${id}`);
  const tokens = theme.tokens;
  ok(Object.keys(tokens).length === tokenNames.length, `${id} has the same complete token sheet`);
  ok(tokens['--dsw-alias-bg-base'] !== mt['--dsw-alias-bg-base'], `${id} has its own surface color`);
  ok(tokens['--dsw-alias-brand-primary'] !== undefined, `${id} defines a brand accent`);
}
for (const theme of registered.filter(item => item.id.startsWith('codex-themes:'))) {
  const tokens = theme.tokens;
  const panel = tokens['--dsw-alias-bg-layer-2'];
  for (const name of ['--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary', '--dsw-alias-label-caption']) {
    ok(contrast(tokens[name], panel) >= 4.5, `${theme.id} ${name} reaches 4.5:1 on the panel surface`);
  }
  ok(contrast(tokens['--shiki-token-comment'], tokens['--shiki-background']) >= 4.5, `${theme.id} comment syntax reaches 4.5:1 on code`);
  ok(contrast(tokens['--dsw-alias-label-primary-foreground'], tokens['--dsw-alias-button-primary-fill']) >= 4.5, `${theme.id} primary button ink reaches 4.5:1`);
}

// ---------------------------------------------------------------------------
// 3. Gallery rendering, selection, reset and override layering
// ---------------------------------------------------------------------------
const injected = group.options.inject();
const t = harness.locale.bind('codex-themes');
let tree = renderNode(harness.React.createElement(group.component, { ...injected, t, children: [] }));
let nodes = flatten(tree);
let buttons = nodes.filter(node => node.type === 'button').filter(node => node.props['data-theme-id']);
ok(buttons.length === 9, 'gallery renders nine theme cards');
ok(buttons[0].props['data-theme-id'] === 'matrix', 'Matrix card is first');
ok(buttons[0].props['aria-label'] === 'Matrix, Dark', 'Matrix card exposes accessible label');
ok(buttons[0].props['aria-pressed'] === false, 'no preset selected while built-in theme is active');
const resetButtons = nodes.filter(node => node.type === 'button' && node.props.className === 'dsh-ct-reset');
ok(resetButtons.length === 0, 'reset action is hidden while no preset is active');
const previews = nodes.filter(node => node.props && node.props.style && node.props.style['--ct-surface']);
ok(previews.length === 9, 'each card renders a preview artwork');
ok(previews[0].props.style['--ct-surface'] === '#040805', 'Matrix preview uses matrix surface');
ok(previews[0].props.className.includes('dsh-ct-preview-matrix'), 'Matrix preview carries scanline class');

// Select Matrix through the card action.
buttons[0].props.onClick();
ok(harness.preference === 'dark', 'selecting a preset locks the base scheme to dark');
ok(harness.durablePreference === 'dark', 'the dark base preference is written to the Host scope');
ok(harness.store.get('dsh.codex-themes.preference') === 'matrix', 'selection is remembered in localStorage');
ok(harness.overrides.size === 1, 'selection stacks one token override layer');
ok(harness.activeTokens['--dsw-alias-bg-base'] === '#040805', 'active theme tokens compose the Matrix surface');
ok(harness.activeTokens['--dsw-alias-label-primary'] === '#b8ffca', 'active theme tokens compose the Matrix ink');
ok(injected.getActivePreset() === 'matrix', 'active preset is reported for the selected card');

// Re-render now shows Matrix selected and offers reset.
tree = renderNode(harness.React.createElement(group.component, { ...injected, t, children: [] }));
nodes = flatten(tree);
buttons = nodes.filter(node => node.type === 'button').filter(node => node.props['data-theme-id']);
ok(buttons[0].props['aria-pressed'] === true, 'Matrix card is marked selected');
ok(buttons.slice(1).every(button => button.props['aria-pressed'] === false), 'other cards are not selected');
ok(nodes.some(node => node.type === 'button' && node.props.className === 'dsh-ct-reset'), 'reset action is offered while a preset is active');

// Host settings adoption (font writes, reconnects, pushes) must not drop the preset.
harness.adopt();
harness.publish();
ok(harness.preference === 'dark', 'Host adoption keeps the dark base preference');
ok(harness.overrides.size === 1, 'Host adoption keeps the preset override layer');
ok(harness.store.get('dsh.codex-themes.preference') === 'matrix', 'Host adoption keeps the saved preset');
ok(injected.getActivePreset() === 'matrix', 'Host adoption keeps Matrix active');
ok(harness.activeTokens['--dsw-alias-bg-base'] === '#040805', 'Matrix stays applied after Host adoption');

// Reset button restores the built-in dark base appearance.
const resetButton = flatten(renderNode(harness.React.createElement(group.component, { ...injected, t, children: [] })))
  .filter(node => node.type === 'button' && node.props.className === 'dsh-ct-reset')[0];
resetButton.props.onClick();
ok(harness.overrides.size === 0, 'reset removes the override layer');
ok(!harness.store.has('dsh.codex-themes.preference'), 'reset clears the saved preset');
ok(injected.getActivePreset() === null, 'reset clears the active preset');
ok(harness.preference === 'dark', 'reset leaves the built-in dark preference in place');

// Explicitly switching to a different built-in scheme also drops the preset.
buttons[0].props.onClick();
ok(injected.getActivePreset() === 'matrix', 'Matrix selected again');
harness.theme.setTheme('light');
ok(harness.overrides.size === 0, 'switching to Light drops the preset override layer');
ok(!harness.store.has('dsh.codex-themes.preference'), 'switching to Light clears the saved preset');
ok(injected.getActivePreset() === null, 'switching to Light clears the active preset');

// Choosing System also clears a preset (even when the OS scheme is dark).
buttons[0].props.onClick();
harness.theme.setTheme('system');
ok(harness.overrides.size === 0, 'switching to System drops the preset override layer');
ok(injected.getActivePreset() === null, 'switching to System clears the active preset');

// ---------------------------------------------------------------------------
// 4. Big Fat Fish overlay layer
// ---------------------------------------------------------------------------
const overlayInjected = fishGroup.options.inject();
const overlayInjectedShell = shellOverlay.options.inject();
ok(overlayInjected.getOverlay() === null, 'no fish overlay is active by default');
ok(renderNode(harness.React.createElement(shellOverlay.component, { ...overlayInjectedShell, children: [] })) === null, 'overlay component renders nothing while none is selected');

let pickerTree = renderNode(harness.React.createElement(fishGroup.component, { ...overlayInjected, t, children: [] }));
let pickerButtons = flatten(pickerTree).filter(node => node.type === 'button');
ok(pickerButtons.length === 5, 'fish picker renders None plus four PNG options');
ok(pickerButtons[0].props['data-overlay-id'] === 'none' && pickerButtons[0].props['aria-pressed'] === true, 'None is selected by default');
const fishOptions = pickerButtons.slice(1);
ok(fishOptions.map(button => button.props['data-overlay-id']).join(',') === 'pajama,plaid,maid,sailor', 'all four fish options render in order');
for (const button of fishOptions) {
  const image = flatten(button).find(node => node.type === 'img');
  ok(image !== undefined && image.props.src.startsWith('data:image/png;base64,'), `${button.props['data-overlay-id']} option embeds a PNG data URI`);
  const bytes = Buffer.from(image.props.src.slice('data:image/png;base64,'.length), 'base64');
  const png = decodeRgbaPng(bytes);
  ok(png.width > 0 && png.height === 560, `${button.props['data-overlay-id']} data URI decodes to a 560px-tall RGBA PNG`);
  ok(png.alphaAt(0, 0) === 0 && png.alphaAt(png.width - 1, 0) === 0
    && png.alphaAt(0, png.height - 1) === 0 && png.alphaAt(png.width - 1, png.height - 1) === 0,
    `${button.props['data-overlay-id']} PNG has fully transparent corners`);
  ok(png.alphaAt(Math.floor(png.width / 2), Math.floor(png.height / 3)) > 200, `${button.props['data-overlay-id']} PNG keeps opaque artwork`);
  const badge = flatten(button).find(node => node.props && node.props.className === 'dsh-fish-check');
  ok(badge === undefined, `${button.props['data-overlay-id']} unselected card has no badge`);
}

fishOptions[0].props.onClick();
ok(harness.store.get('dsh.codex-themes.overlay') === 'pajama', 'choosing a fish overlay stores the choice in localStorage');
ok(overlayInjected.getOverlay() === 'pajama', 'choosing a fish overlay updates the shared overlay state');
const overlayNode = renderNode(harness.React.createElement(shellOverlay.component, { ...overlayInjectedShell, t, children: [] }));
ok(overlayNode !== null && overlayNode.type === 'div' && overlayNode.props.className === 'dsh-fish-overlay-root', 'overlay component renders a positioned handle layer when a fish is active');
ok(overlayNode.props.style.pointerEvents === 'none', 'handle layer does not intercept clicks outside its handles');
ok(overlayNode.props.style.width === '144px' && overlayNode.props.style.height === '306px', 'default overlay size matches the responsive base box');
ok(overlayNode.props.style.transform === 'translate(1056px, 594px)', 'default overlay position is the bottom-right corner');
const overlayTree = flatten(overlayNode);
ok(overlayTree.every(node => node.type !== 'img'), 'overlay layer renders no foreground image above text');
const moveHandle = overlayTree.find(node => node.type === 'button' && node.props.className === 'dsh-fish-move');
ok(moveHandle !== undefined, 'overlay handle layer contains the move handle');
ok(typeof moveHandle.props['aria-label'] === 'string' && moveHandle.props['aria-label'].length > 0 && moveHandle.props.title === moveHandle.props['aria-label'], 'move handle carries a localized label');
ok(moveHandle.props.style.pointerEvents === 'auto', 'move handle accepts pointer input');
for (const handler of ['onPointerDown', 'onPointerMove', 'onPointerUp', 'onPointerCancel', 'onLostPointerCapture', 'onKeyDown']) {
  ok(typeof moveHandle.props[handler] === 'function', `move handle has ${handler}`);
}
const resizeHandle = overlayTree.find(node => node.type === 'button' && node.props.className === 'dsh-fish-resize');
ok(resizeHandle !== undefined, 'overlay includes a corner resize handle');
ok(typeof resizeHandle.props['aria-label'] === 'string' && resizeHandle.props['aria-label'].length > 0, 'resize handle carries a localized label');
for (const handler of ['onPointerDown', 'onPointerMove', 'onPointerUp', 'onPointerCancel', 'onLostPointerCapture', 'onKeyDown']) {
  ok(typeof resizeHandle.props[handler] === 'function', `resize handle has ${handler}`);
}
pickerTree = renderNode(harness.React.createElement(fishGroup.component, { ...overlayInjected, t, children: [] }));
pickerButtons = flatten(pickerTree).filter(node => node.type === 'button');
ok(pickerButtons[1].props['aria-pressed'] === true && pickerButtons[0].props['aria-pressed'] === false, 'selected fish card updates after choosing it');
const selectedFishBadge = flatten(pickerButtons[1]).find(node => node.props && node.props.className === 'dsh-fish-check');
ok(selectedFishBadge !== undefined, 'selected fish card shows the host-token check badge');
ok(flatten(pickerButtons[1]).every(node => !node.props || node.props.className !== 'dsh-ct-check'), 'fish card does not use the theme-preview check class');

pickerButtons[0].props.onClick();
ok(harness.store.has('dsh.codex-themes.overlay') === false, 'choosing None clears the stored overlay');
ok(overlayInjected.getOverlay() === null, 'choosing None clears the shared overlay state');
ok(renderNode(harness.React.createElement(shellOverlay.component, { ...overlayInjectedShell, t, children: [] })) === null, 'overlay component removes its handles when None is selected');

// The fish is painted on the conversation column background, not as a foreground image.
const backgroundHarness = createHarness({
  storage: { 'dsh.codex-themes.overlay': 'pajama' },
  hostStatus: 'ready',
  hostPreference: 'dark',
});
loadBundle(backgroundHarness).moduleExports.apply(backgroundHarness.ctx);
const backgroundShell = backgroundHarness.slotRegistrations.find(item => item.options.name === 'shell.overlay');
const backgroundTree = renderNode(backgroundHarness.React.createElement(backgroundShell.component, {
  ...backgroundShell.options.inject(),
  t: backgroundHarness.locale.bind('codex-themes'),
  children: [],
}));
ok(backgroundHarness.centerCol.style.backgroundImage.startsWith('url("data:image/png;base64,'), 'fish is installed as the conversation column background');
ok(backgroundHarness.centerCol.style.backgroundRepeat === 'no-repeat', 'fish background does not repeat');
ok(backgroundHarness.centerCol.style.backgroundPosition === '1056px 594px', 'fish background position matches the saved layout');
ok(backgroundHarness.centerCol.style.backgroundSize === '144px 306px', 'fish background size matches the saved scale');
ok(backgroundHarness.centerCol.style.backgroundOrigin === 'border-box', 'fish background origin matches the border-box handle coordinates');
ok(backgroundHarness.bodyAttrs.has('data-dsh-fish-active'), 'conversation root is made transparent while a fish is active');
ok(backgroundTree.props.style.transform === 'translate(1056px, 594px)', 'handles align with the background fish position');
ok(flatten(backgroundTree).every(node => node.type !== 'img'), 'no foreground image covers the conversation text');

// Compact viewports clamp the base width without squashing the image aspect ratio.
const compactHarness = createHarness({
  storage: { 'dsh.codex-themes.overlay': 'maid' },
  hostStatus: 'ready',
  hostPreference: 'dark',
  viewport: { width: 320, height: 900 },
});
loadBundle(compactHarness).moduleExports.apply(compactHarness.ctx);
const compactShell = compactHarness.slotRegistrations.find(item => item.options.name === 'shell.overlay');
const compactNode = renderNode(compactHarness.React.createElement(compactShell.component, {
  ...compactShell.options.inject(),
  t: compactHarness.locale.bind('codex-themes'),
  children: [],
}));
const compactWidth = Number.parseFloat(compactNode.props.style.width);
const compactHeight = Number.parseFloat(compactNode.props.style.height);
ok(compactWidth === 128, 'compact viewport clamps the fish width to 40% of the column');
ok(Math.abs(compactWidth / compactHeight - 351 / 560) < 0.01, 'compact viewport preserves the fish aspect ratio');
ok(compactHarness.centerCol.style.backgroundSize === `${compactWidth}px ${compactHeight}px`, 'compact background size matches the handle box');

// Drag, resize and keyboard move/zoom persist the overlay layout.
const dragHarness = createHarness({
  storage: { 'dsh.codex-themes.overlay': 'pajama' },
  hostStatus: 'ready',
  hostPreference: 'dark',
});
loadBundle(dragHarness).moduleExports.apply(dragHarness.ctx);
const dragShellOverlay = dragHarness.slotRegistrations.find(item => item.options.name === 'shell.overlay');
const dragT = dragHarness.locale.bind('codex-themes');
const dragTree = renderNode(dragHarness.React.createElement(dragShellOverlay.component, {
  ...dragShellOverlay.options.inject(),
  t: dragT,
  children: [],
}));
const dragMoveHandle = flatten(dragTree).find(node => node.type === 'button' && node.props.className === 'dsh-fish-move');
const dragHandle = flatten(dragTree).find(node => node.type === 'button' && node.props.className === 'dsh-fish-resize');
const fakeCaptureTarget = {
  captured: [],
  setPointerCapture(id) { this.captured.push(['set', id]); },
  releasePointerCapture(id) { this.captured.push(['release', id]); },
};
const dragDown = {
  button: 0, pointerId: 7, clientX: 200, clientY: 200,
  currentTarget: fakeCaptureTarget,
  preventDefault() {}, stopPropagation() {},
};
dragMoveHandle.props.onPointerDown(dragDown);
dragMoveHandle.props.onPointerMove({ pointerId: 7, clientX: 150, clientY: 150 });
dragMoveHandle.props.onPointerUp({ pointerId: 7, currentTarget: fakeCaptureTarget });
const draggedLayout = JSON.parse(dragHarness.store.get('dsh.codex-themes.overlay.layout'));
ok(Math.abs(draggedLayout.x - 1006 / 1056) < 0.001, 'dragging updates and saves the normalized x position');
ok(Math.abs(draggedLayout.y - 544 / 594) < 0.001, 'dragging updates and saves the normalized y position');
ok(draggedLayout.scale === 1, 'dragging preserves the scale');
ok(fakeCaptureTarget.captured.some(entry => entry[0] === 'set' && entry[1] === 7), 'drag captures the pointer');

// Wheel zoom is attached through a native listener in useEffect; test the handle and keyboard paths directly.
const resizeDown = {
  button: 0, pointerId: 8, clientX: 300, clientY: 300,
  currentTarget: fakeCaptureTarget,
  preventDefault() {}, stopPropagation() {},
};
dragHandle.props.onPointerDown(resizeDown);
dragHandle.props.onPointerMove({ pointerId: 8, clientX: 350, clientY: 350 });
dragHandle.props.onPointerUp({ pointerId: 8, currentTarget: fakeCaptureTarget });
const resizedLayout = JSON.parse(dragHarness.store.get('dsh.codex-themes.overlay.layout'));
ok(resizedLayout.scale > 1.2 && resizedLayout.scale < 1.3, 'corner handle drag scales the overlay');
ok(Math.abs(resizedLayout.x - draggedLayout.x) < 0.001 && Math.abs(resizedLayout.y - draggedLayout.y) < 0.001, 'resizing preserves the overlay anchor position');
ok(typeof dragMoveHandle.props.onKeyDown === 'function', 'move handle handles keyboard move/zoom');

// Re-render from saved layout and exercise keyboard zoom and movement.
const keyTree = renderNode(dragHarness.React.createElement(dragShellOverlay.component, {
  ...dragShellOverlay.options.inject(),
  t: dragT,
  children: [],
}));
const keyMoveHandle = flatten(keyTree).find(node => node.type === 'button' && node.props.className === 'dsh-fish-move');
keyMoveHandle.props.onKeyDown({ key: '+', shiftKey: false, preventDefault() {} });
const zoomedLayout = JSON.parse(dragHarness.store.get('dsh.codex-themes.overlay.layout'));
ok(zoomedLayout.scale > resizedLayout.scale + 0.05, 'plus key zooms the overlay in');
keyMoveHandle.props.onKeyDown({ key: '-', shiftKey: false, preventDefault() {} });
const unzoomedLayout = JSON.parse(dragHarness.store.get('dsh.codex-themes.overlay.layout'));
ok(Math.abs(unzoomedLayout.scale - resizedLayout.scale) < 0.01, 'minus key zooms the overlay back out');
keyMoveHandle.props.onKeyDown({ key: 'ArrowLeft', shiftKey: false, preventDefault() {} });
const movedLayout = JSON.parse(dragHarness.store.get('dsh.codex-themes.overlay.layout'));
ok(movedLayout.x < unzoomedLayout.x, 'arrow key moves the overlay');
ok(dragHarness.store.has('dsh.codex-themes.overlay.layout'), 'keyboard changes persist the layout');

// Saved layout is restored with the correct rendered geometry.
const layoutHarness = createHarness({
  storage: {
    'dsh.codex-themes.overlay': 'pajama',
    'dsh.codex-themes.overlay.layout': JSON.stringify({ x: 0.5, y: 0.25, scale: 1.5 }),
  },
  hostStatus: 'ready',
  hostPreference: 'dark',
});
loadBundle(layoutHarness).moduleExports.apply(layoutHarness.ctx);
const layoutShellOverlay = layoutHarness.slotRegistrations.find(item => item.options.name === 'shell.overlay');
const layoutNode = renderNode(layoutHarness.React.createElement(layoutShellOverlay.component, {
  ...layoutShellOverlay.options.inject(),
  t: layoutHarness.locale.bind('codex-themes'),
  children: [],
}));
ok(layoutNode.props.style.width === '216px' && layoutNode.props.style.height === '459px', 'saved scale controls the overlay size');
ok(layoutNode.props.style.transform === 'translate(492px, 110px)', 'saved position and scale place the overlay correctly');
const staleLayoutHarness = createHarness({
  storage: {
    'dsh.codex-themes.overlay': 'pajama',
    'dsh.codex-themes.overlay.layout': '{bad json',
  },
  hostStatus: 'ready',
  hostPreference: 'dark',
});
loadBundle(staleLayoutHarness).moduleExports.apply(staleLayoutHarness.ctx);
const staleLayoutShell = staleLayoutHarness.slotRegistrations.find(item => item.options.name === 'shell.overlay');
const staleLayoutNode = renderNode(staleLayoutHarness.React.createElement(staleLayoutShell.component, {
  ...staleLayoutShell.options.inject(),
  t: staleLayoutHarness.locale.bind('codex-themes'),
  children: [],
}));
ok(staleLayoutNode.props.style.transform === 'translate(1056px, 594px)', 'malformed stored layout falls back to bottom-right');

// Restore a saved overlay on startup and discard a stale id.
const overlayRestoreHarness = createHarness({
  storage: { 'dsh.codex-themes.overlay': 'maid' },
  hostStatus: 'ready',
  hostPreference: 'dark',
});
loadBundle(overlayRestoreHarness).moduleExports.apply(overlayRestoreHarness.ctx);
const restoredFishGroup = overlayRestoreHarness.slotRegistrations.find(item => item.options.name === 'settings.general.group' && item.options.id === 'fish-overlay');
const restoredShellOverlay = overlayRestoreHarness.slotRegistrations.find(item => item.options.name === 'shell.overlay');
const restoredOverlayNode = renderNode(overlayRestoreHarness.React.createElement(restoredShellOverlay.component, {
  ...restoredShellOverlay.options.inject(),
  t: overlayRestoreHarness.locale.bind('codex-themes'),
  children: [],
}));
ok(restoredFishGroup.options.inject().getOverlay() === 'maid', 'saved fish overlay is restored on startup');
ok(restoredOverlayNode !== null && flatten(restoredOverlayNode).some(node => node.type === 'button' && node.props.className === 'dsh-fish-move'), 'restored overlay renders its handles');

const staleOverlayHarness = createHarness({
  storage: { 'dsh.codex-themes.overlay': 'not-a-fish' },
  hostStatus: 'ready',
  hostPreference: 'dark',
});
loadBundle(staleOverlayHarness).moduleExports.apply(staleOverlayHarness.ctx);
const staleFishGroup = staleOverlayHarness.slotRegistrations.find(item => item.options.name === 'settings.general.group' && item.options.id === 'fish-overlay');
ok(staleFishGroup.options.inject().getOverlay() === null, 'stale saved fish overlay is ignored');
ok(!staleOverlayHarness.store.has('dsh.codex-themes.overlay'), 'stale saved fish overlay is cleared');

// ---------------------------------------------------------------------------
// 5. Restore waits for the Host preference (no clobber race)
// ---------------------------------------------------------------------------
const restoreHarness = createHarness({
  storage: { 'dsh.codex-themes.preference': 'matrix' },
  hostStatus: 'loading',
  hostPreference: 'light',
});
const restoreBundle = loadBundle(restoreHarness);
restoreBundle.moduleExports.apply(restoreHarness.ctx);
ok(restoreHarness.overrides.size === 0, 'saved preset is not applied before Host settings load');
restoreHarness.setHost('ready', 'light');
ok(restoreHarness.preference === 'dark', 'saved preset restores with the dark base scheme');
ok(restoreHarness.overrides.size === 1, 'saved preset restores its override layer');
ok(restoreHarness.store.get('dsh.codex-themes.preference') === 'matrix', 'restored preset keeps its storage record');
ok(restoreHarness.activeTokens['--dsw-alias-bg-base'] === '#040805', 'restored preset renders Matrix tokens');

// A stale preset id is discarded rather than leaving an empty selection.
const staleHarness = createHarness({
  storage: { 'dsh.codex-themes.preference': 'removed-theme' },
  hostStatus: 'ready',
  hostPreference: 'dark',
});
loadBundle(staleHarness).moduleExports.apply(staleHarness.ctx);
ok(staleHarness.overrides.size === 0, 'stale saved preset is not applied');
ok(!staleHarness.store.has('dsh.codex-themes.preference'), 'stale saved preset is cleared');

// ---------------------------------------------------------------------------
// 6. Disposal restores everything the plugin touched
// ---------------------------------------------------------------------------
harness.dispose();
ok(harness.theme.getTheme().themes.length === 2, 'dispose unregisters all presets');
ok(harness.styles.length === 0, 'dispose removes the style tag');
ok(harness.localeRegistrations.size === 0, 'dispose removes locale dictionaries');
ok(harness.themeListeners.size === 0, 'dispose removes theme listeners');
ok(harness.slotRegistrations.length === 0, 'dispose removes the settings groups and overlay slot');

// Disposing while a preset is active removes its layer.
const activeHarness = createHarness({ hostStatus: 'ready', hostPreference: 'dark' });
const activeBundle = loadBundle(activeHarness);
activeBundle.moduleExports.apply(activeHarness.ctx);
const activeGroup = activeHarness.slotRegistrations.find(item => item.options.name === 'settings.general.group' && item.options.id === 'codex-themes');
activeGroup.options.inject().setTheme('matrix');
ok(activeHarness.overrides.size === 1, 'active harness has the Matrix layer');
activeHarness.dispose();
ok(activeHarness.overrides.size === 0, 'dispose removes the active preset layer');

console.log('\nSMOKE OK');
