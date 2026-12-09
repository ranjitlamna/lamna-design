import type { ComponentType, ReactNode } from 'react';
import {
  Squares2X2Icon,
  AdjustmentsHorizontalIcon,
  ArchiveBoxIcon,
  PaintBrushIcon,
  Square3Stack3DIcon,
  HomeIcon,
  PhotoIcon,
  MapIcon,
} from '@heroicons/react/24/outline';
import type { PanelId } from '../../../stores/workspace.store';

export interface PanelDescriptor {
  id: PanelId;
  title: string;
  /** Heroicon component or any ReactNode, used in headers + tabs. */
  icon: ComponentType<{ className?: string }>;
  /** Lazy-loaded body component. Shared bodies use the panel ID to choose the active view. */
  Component: ComponentType | ComponentType<{ panelId: PanelId }>;
  /** Default min size in px when docked. */
  minSize?: number;
  /** Title shown in the command palette when toggling. */
  description?: string;
}

interface PanelRegistry {
  get: (id: PanelId) => PanelDescriptor | undefined;
  all: () => PanelDescriptor[];
  register: (descriptor: PanelDescriptor) => void;
}

const map = new Map<PanelId, PanelDescriptor>();

export const panelRegistry: PanelRegistry = {
  get: (id) => map.get(id),
  all: () => Array.from(map.values()),
  register: (descriptor) => {
    map.set(descriptor.id, descriptor);
  },
};

export const PanelIcon = {
  inspector: AdjustmentsHorizontalIcon,
  catalog: Squares2X2Icon,
  cutlist: ArchiveBoxIcon,
  render: PaintBrushIcon,
  rooms: HomeIcon,
  tracing: PhotoIcon,
  minimap: MapIcon,
  toolRail: Square3Stack3DIcon,
} as const;

/** Convenience for consumers that want to render any panel by id. */
export function PanelBody({ id }: { id: PanelId }): ReactNode {
  const d = panelRegistry.get(id);
  if (!d) return null;
  const C = d.Component;
  return <C panelId={id} />;
}
