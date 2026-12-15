/**
 * Codex themes — browser half.
 *
 * Registers a small Codex-inspired color-theme catalog (Matrix first) into the
 * Harness `theme` service and adds a Themes group to Settings → General.
 * Theme definitions only override `--dsw-*` / `--shiki-*` tokens so the
 * built-in light/dark/system palette and every component stylesheet keep
 * working. The selected preset is remembered in this browser; choosing a
 * built-in theme from Appearance returns to the built-in palette.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-codex-themes',
  factory(require) {
    var React = require('react');
    var h = React.createElement;

    var PACKAGE_ID = '@local/dsh-codex-themes';
    var NAMESPACE = 'codex-themes';
    var STYLE_ID = PACKAGE_ID + '/themes.css';
    var STORAGE_KEY = 'dsh.codex-themes.preference';
    var GROUP_ID = 'codex-themes';

    // ---------------------------------------------------------------------
    // Color helpers (small sRGB toolkit used to derive full token sets from
    // the Codex-style core palette: surface / ink / accent + semantics).
    // ---------------------------------------------------------------------

    function hexToRgb(hex) {
      var value = String(hex).replace('#', '');
      if (value.length === 3) {
        value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
      }
      return [
        parseInt(value.slice(0, 2), 16),
        parseInt(value.slice(2, 4), 16),
        parseInt(value.slice(4, 6), 16),
      ];
    }

    function rgbToHex(rgb) {
      return '#' + rgb.map(function (channel) {
        var rounded = Math.round(Math.max(0, Math.min(255, channel)));
        var text = rounded.toString(16);
        return text.length === 1 ? '0' + text : text;
      }).join('');
    }

    /** Mix `a` toward `b` by `t` (0..1). */
    function mix(a, b, t) {
      var left = hexToRgb(a);
      var right = hexToRgb(b);
      return rgbToHex([
        left[0] + (right[0] - left[0]) * t,
        left[1] + (right[1] - left[1]) * t,
        left[2] + (right[2] - left[2]) * t,
      ]);
    }

    function alpha(hex, opacity) {
      var rgb = hexToRgb(hex);
      return 'rgba(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ', ' + opacity + ')';
    }

    function linearChannel(value) {
      var unit = value / 255;
      return unit <= 0.03928 ? unit / 12.92 : Math.pow((unit + 0.055) / 1.055, 2.4);
    }

    function luminance(hex) {
      var rgb = hexToRgb(hex);
      return 0.2126 * linearChannel(rgb[0]) + 0.7152 * linearChannel(rgb[1]) + 0.0722 * linearChannel(rgb[2]);
    }

    function contrastRatio(a, b) {
      var first = luminance(a);
      var second = luminance(b);
      if (first < second) {
        var swap = first;
        first = second;
        second = swap;
      }
      return (first + 0.05) / (second + 0.05);
    }

    /** Pick the more legible ink for content sitting on `background`. */
    function onColor(background) {
      return contrastRatio(background, '#ffffff') >= contrastRatio(background, '#0a0a0a')
        ? '#ffffff'
        : '#0a0a0a';
    }

    /**
     * Lift a semantic color toward the theme ink until it reaches body-text
     * contrast on the surface. Codex catalog colors that already pass stay
     * exact (Matrix is untouched); lower-contrast themes stay legible.
     */
    function readable(color, surface, ink) {
      if (contrastRatio(color, surface) >= 4.5) return color;
      for (var step = 1; step <= 10; step += 1) {
        var candidate = mix(color, ink, step / 10);
        if (contrastRatio(candidate, surface) >= 4.5) return candidate;
      }
      return ink;
    }

    /** Lift `color` toward `ink` until it reaches `minimum` contrast against `background`. */
    function ensureContrast(color, background, ink, minimum) {
      if (contrastRatio(color, background) >= minimum) return color;
      for (var step = 1; step <= 10; step += 1) {
        var candidate = mix(color, ink, step / 10);
        if (contrastRatio(candidate, background) >= minimum) return candidate;
      }
      return ink;
    }

    // ---------------------------------------------------------------------
    // Codex-inspired preset catalog.
    // Core values follow the Codex theme catalog palette; semantic colors
    // complete the set for Harness surfaces.
    // ---------------------------------------------------------------------

    var PRESETS = [
      {
        id: 'matrix',
        name: 'Matrix',
        scheme: 'dark',
        surface: '#040805',
        sidebar: '#020402',
        ink: '#b8ffca',
        accent: '#1eff5a',
        added: '#1eff5a',
        removed: '#fa423e',
        skill: '#1eff5a',
        warn: '#d7ff3b',
        codeSurface: '#040805',
        featured: true,
        matrix: true,
        syntax: {
          '--shiki-token-constant': '#7dff9e',
          '--shiki-token-string': '#b8ffca',
          '--shiki-token-comment': '#5d8a68',
          '--shiki-token-keyword': '#1eff5a',
          '--shiki-token-parameter': '#9dffb8',
          '--shiki-token-function': '#6cff95',
          '--shiki-token-string-expression': '#a8ffc0',
          '--shiki-token-punctuation': '#8fb79a',
          '--shiki-token-link': '#1eff5a',
        },
      },
      {
        id: 'codex',
        name: 'Codex',
        scheme: 'dark',
        surface: '#111111',
        sidebar: '#0a0a0a',
        ink: '#fcfcfc',
        accent: '#0169cc',
        added: '#2ea043',
        removed: '#f85149',
        skill: '#58a6ff',
        warn: '#d29922',
      },
      {
        id: 'one-dark',
        name: 'One Dark',
        scheme: 'dark',
        surface: '#282c34',
        sidebar: '#21252b',
        ink: '#abb2bf',
        accent: '#4d78cc',
        added: '#98c379',
        removed: '#e06c75',
        skill: '#c678dd',
        warn: '#e5c07b',
      },
      {
        id: 'catppuccin-mocha',
        name: 'Catppuccin Mocha',
        scheme: 'dark',
        surface: '#1e1e2e',
        sidebar: '#181825',
        ink: '#cdd6f4',
        accent: '#cba6f7',
        added: '#a6e3a1',
        removed: '#f38ba8',
        skill: '#f5c2e7',
        warn: '#f9e2af',
      },
      {
        id: 'tokyo-night',
        name: 'Tokyo Night',
        scheme: 'dark',
        surface: '#1a1b26',
        sidebar: '#16161e',
        ink: '#a9b1d6',
        accent: '#3d59a1',
        added: '#9ece6a',
        removed: '#f7768e',
        skill: '#bb9af7',
        warn: '#e0af68',
      },
      {
        id: 'nord',
        name: 'Nord',
        scheme: 'dark',
        surface: '#2e3440',
        sidebar: '#272c36',
        ink: '#d8dee9',
        accent: '#88c0d0',
        added: '#a3be8c',
        removed: '#bf616a',
        skill: '#b48ead',
        warn: '#ebcb8b',
      },
      {
        id: 'dracula',
        name: 'Dracula',
        scheme: 'dark',
        surface: '#282a36',
        sidebar: '#21222c',
        ink: '#f8f8f2',
        accent: '#ff79c6',
        added: '#50fa7b',
        removed: '#ff5555',
        skill: '#bd93f9',
        warn: '#f1fa8c',
      },
      {
        id: 'gruvbox-dark',
        name: 'Gruvbox',
        scheme: 'dark',
        surface: '#282828',
        sidebar: '#1d2021',
        ink: '#ebdbb2',
        accent: '#458588',
        added: '#b8bb26',
        removed: '#fb4934',
        skill: '#d3869b',
        warn: '#fabd2f',
      },
      {
        id: 'monokai',
        name: 'Monokai',
        scheme: 'dark',
        surface: '#272822',
        sidebar: '#1e1f1c',
        ink: '#f8f8f2',
        accent: '#99947c',
        added: '#a6e22e',
        removed: '#f92672',
        skill: '#ae81ff',
        warn: '#e6db74',
      },
    ];

    var PRESET_BY_ID = {};
    for (var presetIndex = 0; presetIndex < PRESETS.length; presetIndex += 1) {
      PRESET_BY_ID[PRESETS[presetIndex].id] = PRESETS[presetIndex];
    }

    function syntaxTokens(preset, accent, added, skill, warn, muted, codeSurface, ink) {
      var raw = preset.syntax || {
        '--shiki-token-constant': mix(accent, ink, 0.15),
        '--shiki-token-string': added,
        '--shiki-token-comment': muted(0.5),
        '--shiki-token-keyword': accent,
        '--shiki-token-parameter': warn,
        '--shiki-token-function': skill,
        '--shiki-token-string-expression': mix(added, ink, 0.2),
        '--shiki-token-punctuation': muted(0.82),
        '--shiki-token-link': accent,
      };
      var out = {};
      for (var key in raw) {
        if (Object.prototype.hasOwnProperty.call(raw, key)) {
          out[key] = ensureContrast(raw[key], codeSurface, ink, 4.5);
        }
      }
      return out;
    }

    /**
     * Derive the complete Harness token sheet for one Codex-style palette.
     * Every value is a concrete CSS color so no token depends on the base
     * light/dark palette of the same name.
     */
    function buildTokens(preset) {
      var dark = preset.scheme === 'dark';
      var surface = preset.surface;
      var ink = preset.ink;
      // The settings/panel surface most text-chrome tokens are read on.
      var panel = mix(surface, ink, dark ? 0.08 : 0.045);
      var accent = readable(preset.accent, panel, ink);
      var added = readable(preset.added, panel, ink);
      var removed = readable(preset.removed, panel, ink);
      var skill = readable(preset.skill || preset.accent, panel, ink);
      var warn = readable(preset.warn || (dark ? '#e6b450' : '#a16a13'), panel, ink);
      var sidebar = preset.sidebar || mix(surface, ink, dark ? 0.03 : 0.04);
      var code = preset.codeSurface || mix(surface, ink, dark ? 0.035 : 0.02);
      var onAccent = onColor(accent);

      var muted = function (amount) { return mix(surface, ink, amount); };
      var raised = function (amount) { return mix(surface, ink, amount); };
      var edge = function (opacity) { return alpha(ink, opacity); };

      var tokens = {};
      var set = function (name, value) { tokens[name] = value; };

      // --- Missing aliases some components reference ---------------------
      set('--dsw-alias-bg-l1', raised(dark ? 0.04 : 0.02));
      set('--dsw-alias-bg-l2', raised(dark ? 0.07 : 0.04));
      set('--dsw-alias-bg-layer-4', raised(dark ? 0.16 : 0.09));
      set('--dsw-alias-fill-tsp-secondary', edge(0.08));
      set('--dsw-alias-label-error', removed);
      set('--dsw-alias-label-quaternary', ensureContrast(muted(dark ? 0.34 : 0.36), panel, ink, 2.5));
      set('--dsw-alias-separator-primary', edge(0.1));

      // --- Surfaces ------------------------------------------------------
      set('--dsw-alias-bg-base', surface);
      set('--dsw-alias-bg-document-preview', surface);
      set('--dsw-alias-bg-document-selection', alpha(accent, 0.4));
      set('--dsw-alias-bg-layer-1', raised(dark ? 0.05 : 0.025));
      set('--dsw-alias-bg-layer-2', raised(dark ? 0.08 : 0.045));
      set('--dsw-alias-bg-layer-3', raised(dark ? 0.12 : 0.07));
      set('--dsw-alias-bg-mask-1', alpha('#000000', dark ? 0.5 : 0.24));
      set('--dsw-alias-bg-mask-2', alpha('#000000', dark ? 0.2 : 0.12));
      set('--dsw-alias-bg-mask-3', alpha('#000000', 0.48));
      set('--dsw-alias-bg-mask-drop', dark ? alpha(surface, 0.7) : alpha('#ffffff', 0.7));
      set('--dsw-alias-bg-mask-photo', alpha('#000000', 0.88));
      set('--dsw-alias-bg-module-platform', raised(dark ? 0.08 : 0.05));
      set('--dsw-alias-bg-multi-select', raised(dark ? 0.06 : 0.04));
      set('--dsw-alias-bg-overlay', raised(dark ? 0.1 : 0.06));
      set('--dsw-alias-bg-presentation-stage', dark ? '#000000' : mix(surface, '#000000', 0.85));
      set('--dsw-alias-bg-skeleton', edge(dark ? 0.08 : 0.05));

      // --- Borders -------------------------------------------------------
      set('--dsw-alias-border-inverted', edge(dark ? 0.06 : 0.06));
      set('--dsw-alias-border-inverted2', edge(dark ? 0.08 : 0.08));
      set('--dsw-alias-border-l1', edge(dark ? 0.07 : 0.06));
      set('--dsw-alias-border-l2', edge(dark ? 0.13 : 0.11));
      set('--dsw-alias-border-l2-darkmode-thin', edge(dark ? 0.07 : 0.08));
      set('--dsw-alias-border-l3', edge(dark ? 0.18 : 0.14));
      set('--dsw-alias-border-l4', edge(dark ? 0.24 : 0.18));
      set('--dsw-alias-border-selected', mix(ink, accent, 0.4));

      // --- Brand and buttons ---------------------------------------------
      set('--dsw-alias-brand-primary', accent);
      set('--dsw-alias-brand-primary-invert', accent);
      set('--dsw-alias-brand-primary-new-colorprimary-new-color', accent);
      set('--dsw-alias-brand-text', mix(accent, ink, dark ? 0.16 : 0.12));
      set('--dsw-alias-button-contrast-fill', ink);
      set('--dsw-alias-button-elevated-fill', raised(dark ? 0.12 : 0.08));
      set('--dsw-alias-button-floating-fill', raised(dark ? 0.08 : 0.04));
      set('--dsw-alias-button-floating-hover', raised(dark ? 0.12 : 0.08));
      set('--dsw-alias-button-ghost-active-border', alpha(accent, 0.55));
      set('--dsw-alias-button-ghost-active-fill', alpha(accent, dark ? 0.14 : 0.1));
      set('--dsw-alias-button-ghost-active-hover', alpha(accent, dark ? 0.22 : 0.16));
      set('--dsw-alias-button-info-fill', accent);
      set('--dsw-alias-button-info-hover', mix(accent, ink, 0.12));
      set('--dsw-alias-button-primary-dimmed', mix(surface, accent, dark ? 0.28 : 0.25));
      set('--dsw-alias-button-primary-fill', accent);
      set('--dsw-alias-button-primary-hover', mix(accent, ink, 0.12));
      set('--dsw-alias-button-tool-bar-fill', alpha(muted(0.35), 0.55));
      set('--dsw-alias-button-tool-bar-fill-invisible', alpha('#000000', 0.36));
      set('--dsw-alias-button-tool-bar-hover', alpha(muted(0.45), 0.65));

      // --- Cards, charts, diffs ------------------------------------------
      set('--dsw-alias-card-fill', raised(dark ? 0.06 : 0.04));
      set('--dsw-alias-card-fill-hover', raised(dark ? 0.09 : 0.06));
      set('--dsw-alias-card-tile-fill', edge(dark ? 0.05 : 0.04));
      set('--dsw-alias-chart-messages', accent);
      set('--dsw-alias-chart-system', muted(0.5));
      set('--dsw-alias-chart-tools', skill);
      set('--dsw-alias-code-diff-added', alpha(added, dark ? 0.12 : 0.1));
      set('--dsw-alias-code-diff-deleted', alpha(removed, dark ? 0.12 : 0.1));
      set('--dsw-alias-file-diff-added-bg', mix(surface, added, dark ? 0.14 : 0.12));
      set('--dsw-alias-file-diff-added-gutter', mix(surface, added, dark ? 0.08 : 0.07));
      set('--dsw-alias-file-diff-added-marker', added);
      set('--dsw-alias-file-diff-deleted-bg', mix(surface, removed, dark ? 0.14 : 0.12));
      set('--dsw-alias-file-diff-deleted-gutter', mix(surface, removed, dark ? 0.08 : 0.07));
      set('--dsw-alias-file-diff-deleted-marker', removed);

      // --- Hover cards and illustrations ---------------------------------
      var hover = raised(dark ? 0.12 : 0.08);
      set('--dsw-alias-hovercard-bg', hover);
      set('--dsw-alias-hovercard-label-primary', ink);
      set('--dsw-alias-hovercard-label-secondary', ensureContrast(muted(0.78), hover, ink, 6));
      set('--dsw-alias-hovercard-label-tertiary', ensureContrast(muted(0.58), hover, ink, 4.5));
      set('--dsw-alias-hovercard-state-done', skill);
      set('--dsw-alias-hovercard-state-error', removed);
      set('--dsw-alias-illustration-background', raised(dark ? 0.06 : 0.04));
      set('--dsw-alias-illustration-backing', raised(dark ? 0.2 : 0.14));
      set('--dsw-alias-illustration-detail', muted(0.4));
      set('--dsw-alias-illustration-inset', raised(dark ? 0.14 : 0.1));
      set('--dsw-alias-illustration-shadow', raised(dark ? 0.14 : 0.1));
      set('--dsw-alias-illustration-surface', raised(dark ? 0.11 : 0.08));

      // --- Interaction ---------------------------------------------------
      set('--dsw-alias-interactive-bg-active', edge(dark ? 0.14 : 0.1));
      set('--dsw-alias-interactive-bg-hover', edge(dark ? 0.08 : 0.06));
      set('--dsw-alias-interactive-bg-hover-accent', alpha(accent, dark ? 0.22 : 0.16));
      set('--dsw-alias-interactive-bg-hover-danger', alpha(removed, dark ? 0.15 : 0.08));
      set('--dsw-alias-interactive-bg-hover-solid', raised(dark ? 0.1 : 0.06));

      // --- JSON tree -----------------------------------------------------
      set('--dsw-alias-json-tree-hover', edge(0.05));
      set('--dsw-alias-json-tree-icon', muted(0.45));
      set('--dsw-alias-json-tree-keyword', accent);
      set('--dsw-alias-json-tree-number', mix(accent, added, 0.5));
      set('--dsw-alias-json-tree-property', skill);
      set('--dsw-alias-json-tree-punctuation', muted(0.82));
      set('--dsw-alias-json-tree-string', added);

      // --- Text ----------------------------------------------------------
      set('--dsw-alias-label-caption', ensureContrast(muted(dark ? 0.54 : 0.58), panel, ink, 4.5));
      set('--dsw-alias-label-deep-diving', mix(accent, ink, 0.25));
      set('--dsw-alias-label-deep-diving-shimmer', mix(accent, surface, 0.55));
      set('--dsw-alias-label-dimmed', ensureContrast(muted(dark ? 0.4 : 0.42), panel, ink, 3));
      set('--dsw-alias-label-document-preview', muted(0.75));
      set('--dsw-alias-label-on-color', onAccent);
      set('--dsw-alias-label-primary', ink);
      set('--dsw-alias-label-primary-bluish', mix(ink, accent, 0.18));
      set('--dsw-alias-label-primary-dimmed', muted(0.86));
      set('--dsw-alias-label-primary-foreground', onAccent);
      set('--dsw-alias-label-primary-inverted', surface);
      set('--dsw-alias-label-secondary', ensureContrast(muted(0.78), panel, ink, 6));
      set('--dsw-alias-label-shimmer', alpha(ink, 0.45));
      set('--dsw-alias-label-tertiary', ensureContrast(muted(0.66), panel, ink, 4.5));
      set('--dsw-alias-link', accent);

      // --- Markdown and menus --------------------------------------------
      set('--dsw-alias-markdown-citation', raised(dark ? 0.12 : 0.08));
      set('--dsw-alias-markdown-code-block', code);
      set('--dsw-alias-markdown-code-block-banner', raised(dark ? 0.08 : 0.05));
      set('--dsw-alias-markdown-code-segment-selected', raised(dark ? 0.1 : 0.06));
      set('--dsw-alias-markdown-code-segment-unselected', raised(dark ? 0.04 : 0.02));
      set('--dsw-alias-markdown-inline-code', mix(surface, accent, 0.08));
      set('--dsw-alias-markdown-placeholder', raised(dark ? 0.08 : 0.05));
      set('--dsw-alias-markdown-tag', raised(dark ? 0.08 : 0.05));
      set('--dsw-alias-menu-group-header-fill', alpha(raised(dark ? 0.08 : 0.05), 0.94));
      set('--dsw-alias-menu-icon', muted(0.82));
      set('--dsw-menu-surface-fill', alpha(raised(dark ? 0.08 : 0.05), dark ? 0.64 : 0.7));
      set('--dsw-alias-scrollbar-bg-l1', raised(dark ? 0.18 : 0.14));
      set('--dsw-alias-scrollbar-bg-l2', raised(dark ? 0.22 : 0.18));
      set('--dsw-alias-scrollbar-hover-l1', raised(dark ? 0.3 : 0.24));
      set('--dsw-alias-scrollbar-hover-l2', raised(dark ? 0.38 : 0.3));

      // --- States --------------------------------------------------------
      set('--dsw-alias-state-business-primary', accent);
      set('--dsw-alias-state-business-tertiary', alpha(accent, dark ? 0.16 : 0.12));
      set('--dsw-alias-state-done-primary', skill);
      set('--dsw-alias-state-error-primary', removed);
      set('--dsw-alias-state-error-secondary', mix(removed, ink, 0.2));
      set('--dsw-alias-state-error-tertiary', alpha(removed, dark ? 0.16 : 0.12));
      set('--dsw-alias-state-idle-primary', muted(0.42));
      set('--dsw-alias-state-success-primary', added);
      set('--dsw-alias-state-success-secondary', mix(added, ink, 0.25));
      set('--dsw-alias-state-success-tertiary', alpha(added, dark ? 0.16 : 0.12));
      set('--dsw-alias-state-warn-label', warn);
      set('--dsw-alias-state-warn-primary', warn);
      set('--dsw-alias-state-warn-secondary', mix(warn, ink, 0.25));
      set('--dsw-alias-state-warn-tertiary', alpha(warn, dark ? 0.16 : 0.12));
      set('--dsw-alias-switch-thumb', muted(0.78));

      // --- Toast, tooltip, trajectory ------------------------------------
      set('--dsw-alias-toast-action', accent);
      set('--dsw-alias-toast-bg', raised(dark ? 0.12 : 0.08));
      set('--dsw-alias-toast-label', ink);
      set('--dsw-alias-tooltip-bg', raised(dark ? 0.12 : 0.06));
      set('--dsw-alias-tooltip-key-bg', mix(raised(dark ? 0.12 : 0.06), ink, 0.18));
      set('--dsw-alias-tooltip-label', ink);
      set('--dsw-alias-trajectory-accent', accent);
      set('--dsw-alias-turn-trigger-bg', raised(dark ? 0.08 : 0.05));
      set('--dsw-alias-turn-trigger-bg-hover', raised(dark ? 0.12 : 0.08));

      // --- Harness-specific -------------------------------------------------
      set('--dsw-alias-appearance-selected-border', accent);
      set('--dsw-alias-appearance-selected-fill', alpha(accent, dark ? 0.14 : 0.1));
      set('--dsw-specific-bubble', mix(surface, accent, dark ? 0.09 : 0.07));
      set('--dsw-specific-bubble-highlight', mix(surface, accent, dark ? 0.2 : 0.15));
      set('--dsw-specific-file-upload-track', edge(dark ? 0.1 : 0.08));
      set('--dsw-specific-guide-hero', raised(dark ? 0.15 : 0.1));
      set('--dsw-specific-input-major', raised(dark ? 0.06 : 0.03));
      set('--dsw-specific-login-input', raised(dark ? 0.04 : 0.02));
      set('--dsw-specific-menu', alpha(raised(dark ? 0.08 : 0.05), 0.94));
      set('--dsw-specific-selector', raised(dark ? 0.1 : 0.06));
      set('--dsw-specific-sidebar-fill', sidebar);
      set('--dsw-specific-sidebar-glass-fill', dark ? alpha(ink, 0.15) : alpha('#ffffff', 0.55));
      set('--dsw-specific-sidebar-glass-hover', dark ? alpha(ink, 0.2) : alpha('#ffffff', 0.3));
      set('--dsw-specific-sidebar-glass-collapsed-fill', dark ? alpha(ink, 0.15) : 'transparent');
      set('--dsw-specific-sidebar-glass-collapsed-hover', dark ? alpha(ink, 0.2) : edge(0.06));
      set('--dsw-specific-sidebar-nav-item-active', alpha(accent, dark ? 0.16 : 0.12));
      set('--dsw-specific-sidebar-nav-item-active-accent', mix(surface, accent, dark ? 0.18 : 0.14));
      set('--dsw-specific-sidebar-right-flash', accent);
      set('--dsw-specific-sidebar-tint', dark ? alpha(sidebar, 0.5) : alpha(mix(sidebar, accent, 0.1), 0.4));
      set('--dsw-specific-sidebar-wash-bottom', alpha(accent, dark ? 0.06 : 0.08));
      set('--dsw-specific-sidebar-wash-bottom-clear', alpha(accent, 0));
      set('--dsw-specific-sidebar-wash-top', alpha(accent, dark ? 0.08 : 0.1));
      set('--dsw-specific-sidebar-wash-top-clear', alpha(accent, 0));
      set('--dsw-specific-tip', raised(dark ? 0.1 : 0.06));

      // --- Onboarding surfaces -------------------------------------------
      set('--dsw-alias-onboarding-accent', accent);
      set('--dsw-alias-onboarding-card-fill', alpha(raised(dark ? 0.08 : 0.05), 0.8));
      set('--dsw-alias-onboarding-secondary-fill', raised(dark ? 0.12 : 0.08));
      set('--dsw-alias-onboarding-checkbox-border', edge(0.2));

      // --- Syntax highlighting (Shiki css-variables theme) ----------------
      set('--shiki-foreground', ink);
      set('--shiki-background', code);
      var syntax = syntaxTokens(preset, accent, added, skill, warn, muted, code, ink);
      for (var syntaxKey in syntax) {
        if (Object.prototype.hasOwnProperty.call(syntax, syntaxKey)) {
          set(syntaxKey, syntax[syntaxKey]);
        }
      }

      return tokens;
    }

    function previewStyle(preset) {
      var sidebar = preset.sidebar || mix(preset.surface, preset.ink, 0.03);
      return {
        '--ct-surface': preset.surface,
        '--ct-sidebar': sidebar,
        '--ct-accent': preset.accent,
        '--ct-on-accent': onColor(preset.accent),
        '--ct-line': alpha(preset.ink, 0.55),
        '--ct-line-soft': alpha(preset.ink, 0.22),
        '--ct-border': alpha(preset.ink, 0.14),
        '--ct-input': mix(preset.surface, preset.ink, 0.06),
        '--ct-glow': alpha(preset.accent, 0.45),
      };
    }

    // ---------------------------------------------------------------------
    // Locale dictionaries (baseline en + zh; other locales fall back).
    // ---------------------------------------------------------------------

    var LOCALE = {
      en: {
        'group.label': 'Themes',
        'gallery.description': 'Codex-inspired color presets. Pick one to apply it instantly.',
        'gallery.hint': 'Presets use the dark base. Light, dark, and system stay available under Appearance; reset returns to the built-in look.',
        'gallery.aria': 'Theme presets',
        'gallery.reset': 'Use built-in appearance',
        'scheme.dark': 'Dark',
        'scheme.light': 'Light',
        'badge.featured': 'Featured',
      },
      zh: {
        'group.label': '主题',
        'gallery.description': '类似 Codex 的配色预设，点击即可即时应用。',
        'gallery.hint': '预设基于深色底板；浅色、深色与跟随系统仍可在上方“外观”中切换，重置可恢复内置外观。',
        'gallery.aria': '主题预设',
        'gallery.reset': '恢复内置外观',
        'scheme.dark': '深色',
        'scheme.light': '浅色',
        'badge.featured': '推荐',
      },
    };

    // ---------------------------------------------------------------------
    // Styles. Chrome uses host tokens only; literal colors appear only inside
    // the theme-preview artwork (via --ct-* custom properties).
    // ---------------------------------------------------------------------

    var CSS = [
      '.dsh-ct-group { display: flex; flex-direction: column; gap: 12px; padding: 16px 0; min-width: 0; }',
      '.dsh-ct-desc { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-ct-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 10px; min-width: 0; }',
      '.dsh-ct-card { box-sizing: border-box; min-width: 0; display: flex; flex-direction: column; gap: 8px; padding: 8px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-module-platform); font: inherit; color: var(--dsw-alias-label-primary); text-align: left; cursor: pointer; transition: background-color .15s ease, border-color .15s ease; }',
      '@media (hover: hover) { .dsh-ct-card:hover { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-border-l4); } }',
      '.dsh-ct-card:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }',
      '.dsh-ct-card[aria-pressed="true"] { border-color: var(--dsw-alias-appearance-selected-border); background: var(--dsw-alias-appearance-selected-fill); }',
      '@media (hover: hover) { .dsh-ct-card[aria-pressed="true"]:hover { background: var(--dsw-alias-interactive-bg-hover-accent); } }',
      '.dsh-ct-preview { position: relative; display: flex; width: 100%; aspect-ratio: 16 / 10; border-radius: var(--dsw-radius-md); overflow: hidden; background: var(--ct-surface); border: 0.5px solid var(--ct-border); }',
      '.dsh-ct-side { box-sizing: border-box; display: flex; flex-direction: column; gap: 5px; width: 29%; padding: 8px 6px; background: var(--ct-sidebar); border-right: 0.5px solid var(--ct-border); }',
      '.dsh-ct-side-brand { display: block; width: 10px; height: 10px; margin-bottom: 2px; border-radius: 3px; corner-shape: round; background: var(--ct-accent); box-shadow: 0 0 8px var(--ct-glow); }',
      '.dsh-ct-side-item { display: block; height: 3px; border-radius: 99px; corner-shape: round; background: var(--ct-line-soft); }',
      '.dsh-ct-main { display: flex; flex-direction: column; gap: 5px; flex: 1; min-width: 0; padding: 8px; }',
      '.dsh-ct-topbar { display: block; width: 36%; height: 3px; margin-bottom: 2px; border-radius: 99px; corner-shape: round; background: var(--ct-line); }',
      '.dsh-ct-line { display: block; height: 3px; border-radius: 99px; corner-shape: round; background: var(--ct-line-soft); }',
      '.dsh-ct-line-accent { background: var(--ct-accent); }',
      '.dsh-ct-composer { display: flex; align-items: center; gap: 4px; margin-top: auto; padding: 4px 5px; border: 0.5px solid var(--ct-border); border-radius: 6px; corner-shape: round; background: var(--ct-input); }',
      '.dsh-ct-composer-line { display: block; flex: 1; height: 2px; border-radius: 99px; corner-shape: round; background: var(--ct-line-soft); }',
      '.dsh-ct-send { display: block; flex: none; width: 9px; height: 9px; border-radius: 50%; corner-shape: round; background: var(--ct-accent); }',
      '.dsh-ct-check { position: absolute; top: 6px; right: 6px; display: flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 50%; corner-shape: round; background: var(--ct-accent); color: var(--ct-on-accent); box-shadow: 0 2px 6px rgba(0, 0, 0, .25); }',
      '.dsh-ct-check svg { display: block; width: 10px; height: 10px; }',
      '.dsh-ct-preview-matrix::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(0deg, rgba(0, 0, 0, .18) 0, rgba(0, 0, 0, .18) 1px, transparent 1px, transparent 3px); }',
      '.dsh-ct-footer { display: flex; align-items: center; gap: 6px; min-width: 0; }',
      '.dsh-ct-name { min-width: 0; font-size: 13px; line-height: 20px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.dsh-ct-badge { flex: none; padding: 0 6px; border-radius: 99px; corner-shape: round; font-size: 11px; line-height: 18px; background: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-label-on-color); }',
      '.dsh-ct-scheme { flex: none; margin-left: auto; font-size: 11px; line-height: 18px; color: var(--dsw-alias-label-secondary); }',
      '.dsh-ct-actions { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; min-width: 0; }',
      '.dsh-ct-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }',
      '.dsh-ct-reset { flex: none; box-sizing: border-box; padding: 3px 10px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-sm); corner-shape: round; background: transparent; font: inherit; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-primary); cursor: pointer; }',
      '@media (hover: hover) { .dsh-ct-reset:hover { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-border-l4); } }',
      '.dsh-ct-reset:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }',
    ].join('\n');

    // ---------------------------------------------------------------------
    // Components
    // ---------------------------------------------------------------------

    function CheckIcon() {
      return h('svg', {
        viewBox: '0 0 12 12',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      }, h('path', { d: 'M2 6.3 4.8 9 10 3.2' }));
    }

    function ThemePreview(props) {
      var preset = props.preset;
      var style = previewStyle(preset);
      return h('span', {
        className: 'dsh-ct-preview' + (preset.matrix === true ? ' dsh-ct-preview-matrix' : ''),
        style: style,
        'aria-hidden': 'true',
      },
        h('span', { className: 'dsh-ct-side' },
          h('span', { className: 'dsh-ct-side-brand' }),
          h('span', { className: 'dsh-ct-side-item', style: { width: '72%' } }),
          h('span', { className: 'dsh-ct-side-item', style: { width: '56%' } }),
          h('span', { className: 'dsh-ct-side-item', style: { width: '64%' } })
        ),
        h('span', { className: 'dsh-ct-main' },
          h('span', { className: 'dsh-ct-topbar' }),
          h('span', { className: 'dsh-ct-line', style: { width: '82%' } }),
          h('span', { className: 'dsh-ct-line', style: { width: '62%' } }),
          h('span', { className: 'dsh-ct-line dsh-ct-line-accent', style: { width: '44%' } }),
          h('span', { className: 'dsh-ct-composer' },
            h('span', { className: 'dsh-ct-composer-line' }),
            h('span', { className: 'dsh-ct-send' })
          )
        ),
        props.selected ? h('span', { className: 'dsh-ct-check' }, h(CheckIcon)) : null
      );
    }

    function ThemeGallery(props) {
      var activeId = React.useSyncExternalStore(props.subscribe, props.getActivePreset);
      var t = props.t;
      return h('div', { className: 'dsh-ct-group' },
        h('p', { className: 'dsh-ct-desc' }, t('gallery.description')),
        h('div', {
          className: 'dsh-ct-grid',
          role: 'group',
          'aria-label': t('gallery.aria'),
        }, PRESETS.map(function (preset) {
          var selected = activeId === preset.id;
          var schemeLabel = t(preset.scheme === 'dark' ? 'scheme.dark' : 'scheme.light');
          return h('button', {
            key: preset.id,
            type: 'button',
            className: 'dsh-ct-card',
            'aria-pressed': selected,
            'aria-label': preset.name + ', ' + schemeLabel,
            'data-theme-id': preset.id,
            onClick: function () { props.setTheme(preset.id); },
          },
            h(ThemePreview, { preset: preset, selected: selected }),
            h('span', { className: 'dsh-ct-footer' },
              h('span', { className: 'dsh-ct-name' }, preset.name),
              preset.featured === true ? h('span', { className: 'dsh-ct-badge' }, t('badge.featured')) : null,
              h('span', { className: 'dsh-ct-scheme' }, schemeLabel)
            )
          );
        })),
        h('div', { className: 'dsh-ct-actions' },
          h('p', { className: 'dsh-ct-hint' }, t('gallery.hint')),
          activeId !== null
            ? h('button', {
                type: 'button',
                className: 'dsh-ct-reset',
                onClick: function () { props.clearTheme(); },
              }, t('gallery.reset'))
            : null
        )
      );
    }

    // ---------------------------------------------------------------------
    // Browser preference persistence (per-browser; built-in preferences stay
    // owned by the Host settings document).
    // ---------------------------------------------------------------------

    function readSaved() {
      try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage.getItem(STORAGE_KEY);
      } catch (error) {
        return null;
      }
    }

    function writeSaved(id) {
      try {
        if (typeof localStorage === 'undefined') return;
        if (id === null || id === undefined || id === '') localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, id);
      } catch (error) {
        // Storage unavailable (for example a locked-down embed): the theme
        // still applies for this page lifetime.
      }
    }

    // ---------------------------------------------------------------------
    // Plugin
    // ---------------------------------------------------------------------

    function apply(ctx) {
      // Own stylesheet; removed with the plugin.
      ctx.effect(function () {
        var style = document.createElement('style');
        style.dataset.plugin = PACKAGE_ID;
        style.dataset.pluginCss = STYLE_ID;
        style.textContent = CSS;
        document.head.appendChild(style);
        return function () {
          if (style.parentNode !== null) style.parentNode.removeChild(style);
        };
      }, PACKAGE_ID + ': theme gallery styles');

      // Dictionaries.
      ctx.effect(function () {
        return ctx.locale.register(NAMESPACE, LOCALE);
      }, PACKAGE_ID + ': dictionaries');

      // Register the catalog definitions (namespaced ids, for inspection and
      // other theme surfaces). Switching applies an override layer instead of
      // changing the Host-owned light/dark/system preference.
      ctx.effect(function () {
        var disposers = [];
        for (var i = 0; i < PRESETS.length; i += 1) {
          var preset = PRESETS[i];
          var registeredId = 'codex-themes:' + preset.id;
          var existing = ctx.theme.getTheme().themes;
          if (existing.some(function (theme) { return theme.id === registeredId; })) continue;
          try {
            disposers.push(ctx.theme.register({
              id: registeredId,
              colorScheme: preset.scheme,
              tokens: buildTokens(preset),
            }));
          } catch (error) {
            console.warn('[codex-themes] failed to register theme "' + registeredId + '"', error);
          }
        }
        return function () {
          for (var j = disposers.length - 1; j >= 0; j -= 1) disposers[j]();
        };
      }, PACKAGE_ID + ': theme definitions');

      var activePreset = null;
      var layerDispose = null;
      var LAYER_SOURCE = PACKAGE_ID + ':active';

      function pairedTokens(preset) {
        var flat = buildTokens(preset);
        var pairs = {};
        for (var name in flat) {
          if (Object.prototype.hasOwnProperty.call(flat, name)) {
            pairs[name] = { light: flat[name], dark: flat[name] };
          }
        }
        return pairs;
      }

      // Apply a preset on top of the dark base through a token override layer.
      // The Host preference stays a real built-in (`dark`), so settings
      // adoption (font changes, reconnects, pushes) cannot reset the preset.
      function activatePreset(id, persist) {
        var preset = PRESET_BY_ID[id];
        if (preset === undefined) return;
        activePreset = id;
        if (persist !== false) writeSaved(id);
        if (ctx.theme.getTheme().preference !== 'dark') {
          try {
            ctx.theme.setTheme('dark');
          } catch (error) {
            console.warn('[codex-themes] failed to switch the base scheme to dark', error);
          }
        }
        layerDispose = ctx.theme.overrideTokens(LAYER_SOURCE, pairedTokens(preset));
      }

      function clearPreset() {
        activePreset = null;
        writeSaved(null);
        var dispose = layerDispose;
        layerDispose = null;
        if (dispose !== null) dispose();
      }

      // Drop the layer when the plugin unloads. The old layer disposer is a
      // no-op if a newer activation already re-overrode the same source.
      ctx.effect(function () {
        return function () {
          activePreset = null;
          var dispose = layerDispose;
          layerDispose = null;
          if (dispose !== null) dispose();
        };
      }, PACKAGE_ID + ': active preset layer');

      // Switching to a different built-in scheme (Light/System, or a Host
      // preference pushed from elsewhere) drops the preset layer. Font-size
      // and font changes keep `dark` and therefore keep the preset.
      ctx.effect(function () {
        return ctx.on('theme/change', function (snapshot) {
          if (activePreset === null) return;
          if (snapshot.preference !== 'dark') clearPreset();
        });
      }, PACKAGE_ID + ': drop preset on built-in switch');

      // Restore the saved preset after Host preferences load.
      ctx.effect(function () {
        var host = null;
        try {
          host = ctx.configForms.get('ui-theme');
        } catch (error) {
          host = null;
        }
        var restored = false;
        function restore() {
          if (restored) return;
          if (host !== null && host.getSnapshot().status === 'loading') return;
          restored = true;
          var saved = readSaved();
          if (saved !== null && !Object.prototype.hasOwnProperty.call(PRESET_BY_ID, saved)) {
            writeSaved(null);
            saved = null;
          }
          if (saved !== null) activatePreset(saved, false);
        }
        if (host === null) {
          restore();
          return undefined;
        }
        var unsubscribe = host.subscribe(restore);
        restore();
        return unsubscribe;
      }, PACKAGE_ID + ': restore saved preset');

      // Settings → General → Themes gallery.
      var t = ctx.locale.bind(NAMESPACE);
      ctx.slots.inject('settings.general.group', function () {
        return ctx.slots.register({
          name: 'settings.general.group',
          id: GROUP_ID,
          order: 15,
          label: function () { return t('group.label'); },
          locale: NAMESPACE,
          inject: function () {
            return {
              subscribe: function (listener) {
                return ctx.on('theme/change', function () { listener(); });
              },
              getActivePreset: function () { return activePreset; },
              setTheme: function (id) { activatePreset(id, true); },
              clearTheme: function () { clearPreset(); },
            };
          },
        }, ThemeGallery);
      });
    }

    var exportsObject = { apply: apply, inject: ['slots', 'locale', 'theme', 'configForms'] };
    return exportsObject;
  },
});
