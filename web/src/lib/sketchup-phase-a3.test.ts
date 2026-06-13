import { describe, expect, it, beforeEach } from 'vitest';
import { useWorkspaceStore } from '../stores/workspace.store';

describe('sketchUp phase A3 — tray section persistence', () => {
  beforeEach(() => {
    useWorkspaceStore.setState({
      trayOpenSections: ['entity', 'scenes'],
    });
  });

  it('toggleTraySection adds and removes sections', () => {
    useWorkspaceStore.getState().toggleTraySection('materials');
    expect(useWorkspaceStore.getState().trayOpenSections).toContain('materials');
    useWorkspaceStore.getState().toggleTraySection('materials');
    expect(useWorkspaceStore.getState().trayOpenSections).not.toContain('materials');
  });

  it('setTrayOpenSections replaces open set', () => {
    useWorkspaceStore.getState().setTrayOpenSections(['outliner', 'components']);
    expect(useWorkspaceStore.getState().trayOpenSections).toEqual(['outliner', 'components']);
  });
});
