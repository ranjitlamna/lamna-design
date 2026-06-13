import type { ReactNode } from 'react';
import { DockManager } from '../dock/DockManager';
import { ToolRail } from '../ToolRail';
import { PanelRail } from '../PanelRail';
import { StageBar } from '../StageBar';

interface StagedLayoutProps {
  topBar: ReactNode;
  center: ReactNode;
}

/** Classic staged shell: left tool rail, docked panels, stage bar, panel rail. */
export function StagedLayout({ topBar, center }: StagedLayoutProps) {
  return (
    <DockManager
      topBar={topBar}
      center={center}
      leftRail={<ToolRail />}
      rightRail={<PanelRail />}
      bottomBar={<StageBar />}
    />
  );
}
