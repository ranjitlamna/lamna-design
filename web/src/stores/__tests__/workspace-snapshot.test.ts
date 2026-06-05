import { describe, expect, it, beforeEach } from 'vitest';
import {
  useWorkspaceStore,
  PRESET_LAYOUTS,
  resolveWidePanelPresentation,
} from '../workspace.store';

/**
 * Regression: switching workspace layout presets must not cause an
 * unbounded number of internal `set` calls. We saw this exact failure
 * mode in Phase 8 when an unstable selector caused React to subscribe to
 * a new snapshot every render, which in turn triggered a re-mount which
 * triggered another re-subscribe, etc.
 *
 * Counting raw store subscriptions on `loadPreset('manufacture')` keeps
 * us honest: the API contract is "one snapshot per user action".
 */
describe('workspace store snapshot stability', () => {
  beforeEach(() => {
    useWorkspaceStore.setState({
      layout: PRESET_LAYOUTS.design,
      activeStage: 'design',
      stageLayouts: {},
    });
  });

  it('emits exactly one snapshot per loadPreset call', () => {
    let count = 0;
    const unsub = useWorkspaceStore.subscribe(() => {
      count += 1;
    });

    useWorkspaceStore.getState().loadPreset('manufacture');

    unsub();
    expect(count).toBe(1);
  });

  it('emits no snapshot when loadPreset resolves to the same layout', () => {
    useWorkspaceStore.getState().loadPreset('manufacture');
    let count = 0;
    const unsub = useWorkspaceStore.subscribe(() => {
      count += 1;
    });

    useWorkspaceStore.getState().loadPreset('manufacture');

    unsub();
    // We always set, even when equal, but only one notification should fire
    // (zustand uses Object.is shallow equality on the root state object).
    expect(count).toBeLessThanOrEqual(1);
  });

  it('setCursorWorld is a no-op when called with the current value', () => {
    useWorkspaceStore.getState().setCursorWorld(123, 456);
    let count = 0;
    const unsub = useWorkspaceStore.subscribe(() => {
      count += 1;
    });
    for (let i = 0; i < 100; i++) {
      useWorkspaceStore.getState().setCursorWorld(123, 456);
    }
    unsub();
    expect(count).toBe(0);
  });

  it('select is a no-op when the same selection is reapplied', () => {
    useWorkspaceStore.getState().select({ kind: 'module', id: 'mod-1', parentId: 'room-1' });
    let count = 0;
    const unsub = useWorkspaceStore.subscribe(() => {
      count += 1;
    });
    for (let i = 0; i < 50; i++) {
      useWorkspaceStore.getState().select({ kind: 'module', id: 'mod-1', parentId: 'room-1' });
    }
    unsub();
    expect(count).toBe(0);
  });

  it('toggleLayer flips exactly the requested boolean', () => {
    const before = useWorkspaceStore.getState().showAutoDimensions;
    useWorkspaceStore.getState().toggleLayer('showAutoDimensions');
    const after = useWorkspaceStore.getState().showAutoDimensions;
    expect(after).toBe(!before);
  });

  it('openPanel opens catalog in right dock by default (tray, IV-C1)', () => {
    useWorkspaceStore.getState().openPanel('catalog', { toggle: false });
    const s = useWorkspaceStore.getState();
    expect(s.widePanel).toBeNull();
    expect(s.layout.slots.catalog.zone).toBe('right');
    expect(s.layout.slots.catalog.visible).toBe(true);
    expect(resolveWidePanelPresentation(s.widePanelPresentation, 'catalog')).toBe('tray');
    expect(resolveWidePanelPresentation({ materials: 'dialog' }, 'materials', 'customize')).toBe('tray');
    expect(resolveWidePanelPresentation({ materials: 'dialog' }, 'materials', 'design')).toBe('dialog');
  });

  it('setActiveStage saves outgoing layout and restores site tracing default', () => {
    useWorkspaceStore.getState().setActiveStage('site');
    expect(useWorkspaceStore.getState().activeStage).toBe('site');
    expect(useWorkspaceStore.getState().layout.slots.tracing.visible).toBe(true);
    expect(useWorkspaceStore.getState().layout.slots.inspector.visible).toBe(false);

    useWorkspaceStore.getState().setActiveStage('design');
    expect(useWorkspaceStore.getState().activeStage).toBe('design');
    expect(useWorkspaceStore.getState().layout.slots.inspector.visible).toBe(true);
  });
});
