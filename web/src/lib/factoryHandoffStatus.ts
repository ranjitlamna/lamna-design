import type { PlusLinkState } from './plusOfflineStatus';

export type FactoryHandoffStatusId =
  | 'unlinked'
  | 'plus_down'
  | 'blocker'
  | 'cutlist_blocked'
  | 'pending_verify'
  | 'released_drift'
  | 'released'
  | 'idle'
  | 'loading';

export interface FactoryHandoffStatus {
  id: FactoryHandoffStatusId;
  label: string;
  detail: string;
  tone: 'neutral' | 'warn' | 'danger' | 'ok';
  cta?: 'link-plus' | 'reconnect' | 'verify' | 'open-bell' | 'fix-rules' | 'republish';
}

export function resolveFactoryHandoffStatus(input: {
  plusLink: PlusLinkState;
  plusReachable: boolean;
  pendingVerify: boolean;
  released: boolean;
  hasBlocker: boolean;
  publishBlocked?: number;
  drifted?: boolean;
  pinnedRevision?: number | null;
  liveRevision?: number | null;
}): FactoryHandoffStatus {
  if (input.plusLink === 'loading' || input.plusLink === 'unknown') {
    return {
      id: 'loading',
      label: 'Checking factory link…',
      detail: 'Reading LamnaPlus link and work-order state.',
      tone: 'neutral',
    };
  }
  if (input.plusLink === 'unlinked') {
    return {
      id: 'unlinked',
      label: 'Unlinked',
      detail: 'Link a LamnaPlus project to release labels and live nest. Local nest preview stays available.',
      tone: 'warn',
      cta: 'link-plus',
    };
  }
  if (!input.plusReachable) {
    return {
      id: 'plus_down',
      label: 'Plus down',
      detail: 'LamnaPlus unreachable. Local nest preview OK — labels and release disabled until reconnect.',
      tone: 'danger',
      cta: 'reconnect',
    };
  }
  if (input.hasBlocker) {
    return {
      id: 'blocker',
      label: 'Factory blocker',
      detail: 'Shop raised a blocker. Resolve it before the next release.',
      tone: 'danger',
      cta: 'open-bell',
    };
  }
  const blocked = input.publishBlocked ?? 0;
  if (blocked > 0) {
    const pin =
      input.released && input.pinnedRevision != null
        ? ` Shop still has pinned r${input.pinnedRevision}.`
        : '';
    return {
      id: 'cutlist_blocked',
      label: 'Live cutlist blocked',
      detail: `${blocked} row(s) block republish.${pin} Fix manufacturing rules or the oversized panels.`,
      tone: 'warn',
      cta: 'fix-rules',
    };
  }
  if (input.pendingVerify) {
    return {
      id: 'pending_verify',
      label: 'Pending verify',
      detail: 'Handoff pinned. Production must verify before the shop downloads outputs.',
      tone: 'warn',
      cta: 'verify',
    };
  }
  if (input.released && input.drifted) {
    const pin = input.pinnedRevision != null ? `r${input.pinnedRevision}` : 'the pin';
    const live = input.liveRevision != null ? `r${input.liveRevision}` : 'live';
    return {
      id: 'released_drift',
      label: 'Released (drift)',
      detail: `Shop is on ${pin}. Live is ${live}. Republish when you want the factory on this revision.`,
      tone: 'warn',
      cta: 'republish',
    };
  }
  if (input.released) {
    return {
      id: 'released',
      label: 'Released',
      detail: 'Work order published. Station scans advance this revision.',
      tone: 'ok',
    };
  }
  return {
    id: 'idle',
    label: 'Awaiting factory checks',
    detail: 'Plus is linked. Stock, tape, labels and board layout are verified during handoff.',
    tone: 'neutral',
  };
}

/** One line: pinned revision + live head + cutlist hash + Plus nest util %. */
export function formatFactoryPinLine(input: {
  pinnedRevision?: number | null;
  liveRevision?: number | null;
  cutlistHash?: string | null;
  nestUtilizationPct?: number | null;
  scopeName?: string | null;
}): string | null {
  if (input.pinnedRevision == null && !input.cutlistHash && input.liveRevision == null) return null;
  const parts: string[] = [];
  if (input.scopeName) parts.push(input.scopeName);
  if (input.pinnedRevision != null) parts.push(`Pinned r${input.pinnedRevision}`);
  if (
    input.liveRevision != null &&
    (input.pinnedRevision == null || input.liveRevision !== input.pinnedRevision)
  ) {
    parts.push(`Live r${input.liveRevision}`);
  }
  if (input.cutlistHash) {
    const hash = input.cutlistHash;
    parts.push(hash.length > 18 ? `${hash.slice(0, 15)}…` : hash);
  }
  if (input.nestUtilizationPct != null && Number.isFinite(input.nestUtilizationPct)) {
    parts.push(`nest ${input.nestUtilizationPct.toFixed(1)}%`);
  }
  return parts.join(' · ');
}
