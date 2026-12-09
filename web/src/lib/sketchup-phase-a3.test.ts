import { describe, expect, it, beforeEach } from 'vitest';
import { useWorkspaceStore } from '../stores/workspace.store';

describe('sketchUp phase A3 — tray section persistence', () => {
  beforeEach(() => {
    useWorkspaceStore.setState({
      trayOpenSections: ['entity'],
      trayCollapsed: false,
      compactDockActive: false,
    });
  });

  it('toggleTraySection switches sections and lets the active section close', () => {
    useWorkspaceStore.getState().toggleTraySection('materials');
    expect(useWorkspaceStore.getState().trayOpenSections).toEqual(['materials']);
    useWorkspaceStore.getState().toggleTraySection('materials');
    expect(useWorkspaceStore.getState().trayOpenSections).not.toContain('materials');
  });

  it('setTrayOpenSections keeps only the last requested section', () => {
    useWorkspaceStore.getState().setTrayOpenSections(['outliner', 'components']);
    expect(useWorkspaceStore.getState().trayOpenSections).toEqual(['components']);
  });

  it('routes panel commands to just one section even when the Inspector was hidden', () => {
    const store = useWorkspaceStore.getState();
    store.openPanel('outliner', { toggle: false });
    expect(useWorkspaceStore.getState().trayOpenSections).toEqual(['outliner']);
    store.setTrayCollapsed(true);
    store.openPanel('inspector', { toggle: false });
    expect(useWorkspaceStore.getState().trayOpenSections).toEqual(['entity']);
    expect(useWorkspaceStore.getState().trayCollapsed).toBe(false);
    store.openPanel('inspector');
    expect(useWorkspaceStore.getState().trayOpenSections).toEqual([]);
  });
});
