import { CAMERA_PRESETS } from './cameraRig';
import { joinNames, recipientNames } from './message';
import type { LightingMode } from './scene';

export interface UIHandlers {
  onLighting(mode: LightingMode): void;
  onToggleSnow(enabled: boolean): void;
  onToggleAutoOrbit(enabled: boolean): void;
  onToggleDrift(enabled: boolean): void;
  onPreset(presetId: string): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function group(label: string): HTMLElement {
  const wrap = el('div', 'group');
  wrap.appendChild(el('div', 'group-label', label));
  return wrap;
}

export function buildUI(handlers: UIHandlers): void {
  const panel = el('div', 'panel');
  panel.id = 'tree-panel';

  const head = el('div', 'panel-head');
  head.appendChild(el('div', 'panel-title', 'Scene'));
  const collapse = el('button', 'icon-btn', '–');
  collapse.setAttribute('aria-label', 'Collapse panel');
  head.appendChild(collapse);
  panel.appendChild(head);

  const body = el('div', 'panel-body');

  // lighting modes
  const lightGroup = group('Lighting');
  const lightRow = el('div', 'seg-row');
  const modes: Array<[LightingMode, string]> = [
    ['dusk', 'Dusk'],
    ['night', 'Night'],
    ['festive', 'Festive'],
  ];
  for (const [mode, label] of modes) {
    const btn = el('button', '', label);
    btn.setAttribute('aria-pressed', mode === 'dusk' ? 'true' : 'false');
    btn.addEventListener('click', () => {
      for (const other of lightRow.querySelectorAll('button')) {
        other.setAttribute('aria-pressed', 'false');
      }
      btn.setAttribute('aria-pressed', 'true');
      handlers.onLighting(mode);
    });
    lightRow.appendChild(btn);
  }
  lightGroup.appendChild(lightRow);
  body.appendChild(lightGroup);

  // toggles
  const toggleGroup = group('Atmosphere');
  const toggleRow = el('div', 'toggle-row');
  const toggles: Array<[string, boolean, (enabled: boolean) => void]> = [
    ['Snow', true, handlers.onToggleSnow],
    ['Drift', true, handlers.onToggleDrift],
    ['Orbit', false, handlers.onToggleAutoOrbit],
  ];
  for (const [label, initial, handler] of toggles) {
    const btn = el('button', '', label);
    btn.setAttribute('aria-pressed', initial ? 'true' : 'false');
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', next ? 'true' : 'false');
      handler(next);
    });
    toggleRow.appendChild(btn);
  }
  toggleGroup.appendChild(toggleRow);
  body.appendChild(toggleGroup);

  // camera presets
  const presetGroup = group('Viewpoints');
  const presetRow = el('div', 'seg-row');
  for (const preset of CAMERA_PRESETS) {
    const btn = el('button', '', preset.label);
    btn.setAttribute('aria-pressed', preset.id === 'full' ? 'true' : 'false');
    btn.addEventListener('click', () => {
      for (const other of presetRow.querySelectorAll('button')) {
        other.setAttribute('aria-pressed', 'false');
      }
      btn.setAttribute('aria-pressed', 'true');
      handlers.onPreset(preset.id);
    });
    presetRow.appendChild(btn);
  }
  presetGroup.appendChild(presetRow);
  body.appendChild(presetGroup);

  // hide UI
  const hideRow = el('div', 'toggle-row');
  const hideBtn = el('button', '', 'Hide UI');
  hideBtn.addEventListener('click', () => {
    document.body.classList.add('ui-hidden');
  });
  hideRow.appendChild(hideBtn);
  body.appendChild(hideRow);

  panel.appendChild(body);

  collapse.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('collapsed');
    collapse.textContent = collapsed ? '+' : '–';
    collapse.setAttribute('aria-label', collapsed ? 'Expand panel' : 'Collapse panel');
  });

  document.body.appendChild(panel);

  // controls start hidden; the restore chip keeps them discoverable
  document.body.classList.add('ui-hidden');

  // ?preview=1 renders a clean frame with a title card for social link previews
  if (new URLSearchParams(window.location.search).has('preview')) {
    document.body.classList.add('preview-mode');
    const overlay = el('div', 'preview-overlay');
    const title = el('div', 'preview-title', 'Merry Christmas');
    const sub = el(
      'div',
      'preview-sub',
      `${joinNames(recipientNames())} · from Hazel the Dog`,
    );
    overlay.appendChild(title);
    overlay.appendChild(sub);
    document.body.appendChild(overlay);
  }

  const chip = el('button', 'restore-chip', 'Show controls');
  chip.addEventListener('click', () => {
    document.body.classList.remove('ui-hidden');
  });
  document.body.appendChild(chip);
}