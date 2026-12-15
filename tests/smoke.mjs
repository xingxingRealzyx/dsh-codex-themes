// Smoke test for the hand-built Codex themes client bundle.
// Run: node tests/smoke.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

const ok = (cond, msg) => {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok - ${msg}`);
};

function createHarness({ storage = {}, hostStatus = 'ready', hostPreference = 'system' } = {}) {
  const store = new Map(Object.entries(storage));
  const localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: key => { store.delete(key); },
  };

  const styles = [];
  const document = {
    head: {
      appendChild(el) { styles.push(el); el.parentNode = document.head; },
      removeChild(el) { const i = styles.indexOf(el); if (i >= 0) styles.splice(i, 1); el.parentNode = null; },
    },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), dataset: {}, textContent: '', parentNode: null };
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
ok(harness.slotRegistrations.length === 1, 'one settings group registration');
const group = harness.slotRegistrations[0];
ok(group.options.name === 'settings.general.group', 'group registers into settings.general.group');
ok(group.options.id === 'codex-themes', 'group id is codex-themes');
ok(group.options.order === 15, 'group order places it after Preferences');
ok(group.options.locale === 'codex-themes', 'group uses its own locale namespace');
ok(group.options.label() === 'Themes', 'group label resolves from locale');
ok(typeof group.component === 'function', 'group resolves to a component');
ok(harness.styles.length === 1, 'one style tag injected');
ok(harness.styles[0].textContent.includes('.dsh-ct-card'), 'CSS contains gallery card rules');
ok(harness.styles[0].textContent.includes('[aria-pressed="true"]'), 'CSS contains selected card rules');
ok(harness.styles[0].textContent.includes('corner-shape: round'), 'CSS keeps pills/circles round under superellipse styling');
const localeDicts = harness.localeRegistrations.get('codex-themes');
ok(localeDicts && localeDicts.en && localeDicts.zh, 'locale registers en and zh dictionaries');
ok(typeof localeDicts.en['group.label'] === 'string' && localeDicts.en['group.label'].length > 0, 'en labels present');
ok(typeof localeDicts.zh['group.label'] === 'string' && localeDicts.zh['group.label'].length > 0, 'zh labels present');
ok(typeof localeDicts.en['gallery.reset'] === 'string' && typeof localeDicts.zh['gallery.reset'] === 'string', 'reset labels present');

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
// 4. Restore waits for the Host preference (no clobber race)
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
// 5. Disposal restores everything the plugin touched
// ---------------------------------------------------------------------------
harness.dispose();
ok(harness.theme.getTheme().themes.length === 2, 'dispose unregisters all presets');
ok(harness.styles.length === 0, 'dispose removes the style tag');
ok(harness.localeRegistrations.size === 0, 'dispose removes locale dictionaries');
ok(harness.themeListeners.size === 0, 'dispose removes theme listeners');
ok(harness.slotRegistrations.length === 0, 'dispose removes the settings group');

// Disposing while a preset is active removes its layer.
const activeHarness = createHarness({ hostStatus: 'ready', hostPreference: 'dark' });
const activeBundle = loadBundle(activeHarness);
activeBundle.moduleExports.apply(activeHarness.ctx);
const activeGroup = activeHarness.slotRegistrations[0];
activeGroup.options.inject().setTheme('matrix');
ok(activeHarness.overrides.size === 1, 'active harness has the Matrix layer');
activeHarness.dispose();
ok(activeHarness.overrides.size === 0, 'dispose removes the active preset layer');

console.log('\nSMOKE OK');
