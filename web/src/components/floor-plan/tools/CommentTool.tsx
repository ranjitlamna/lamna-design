import { useWorkspaceStore } from '../../../stores/workspace.store';
import type { ToolHandler } from './types';

/**
 * Drop a comment pin at the click point. The actual API call is owned
 * by the `CommentsPanel` (it has the `designId` from `DesignContext`),
 * so this tool just records the anchor on the workspace store, opens
 * the comments panel and bounces back to the select tool. The user
 * then types the body and posts it from the panel.
 */
export const commentTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ws = useWorkspaceStore.getState();
    ws.setPendingCommentAnchor({ roomId: ctx.roomId, x: world.x, y: world.y });
    ws.setPanelVisible('comments', true);
    ws.setTool('select');
  },
};
