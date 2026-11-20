import { describe, expect, it } from 'vitest';
import { formatFactoryPinLine, resolveFactoryHandoffStatus } from './factoryHandoffStatus';

describe('resolveFactoryHandoffStatus', () => {
  it('returns unlinked when no Plus project', () => {
    expect(
      resolveFactoryHandoffStatus({
        plusLink: 'unlinked',
        plusReachable: true,
        pendingVerify: false,
        released: false,
        hasBlocker: false,
      })
    ).toMatchObject({ id: 'unlinked' });
  });

  it('returns plus_down when linked but Plus is unreachable', () => {
    expect(
      resolveFactoryHandoffStatus({
        plusLink: 'linked',
        plusReachable: false,
        pendingVerify: true,
        released: false,
        hasBlocker: false,
      })
    ).toMatchObject({ id: 'plus_down' });
  });

  it('returns blocker over pending verify when a factory comment is open', () => {
    expect(
      resolveFactoryHandoffStatus({
        plusLink: 'linked',
        plusReachable: true,
        pendingVerify: true,
        released: true,
        hasBlocker: true,
      })
    ).toMatchObject({ id: 'blocker' });
  });

  it('returns pending_verify before released', () => {
    expect(
      resolveFactoryHandoffStatus({
        plusLink: 'linked',
        plusReachable: true,
        pendingVerify: true,
        released: true,
        hasBlocker: false,
      })
    ).toMatchObject({ id: 'pending_verify' });
  });

  it('returns released when verified and no open issues', () => {
    expect(
      resolveFactoryHandoffStatus({
        plusLink: 'linked',
        plusReachable: true,
        pendingVerify: false,
        released: true,
        hasBlocker: false,
      })
    ).toMatchObject({ id: 'released' });
  });

  it('returns cutlist_blocked over released when live rows still gate publish', () => {
    expect(
      resolveFactoryHandoffStatus({
        plusLink: 'linked',
        plusReachable: true,
        pendingVerify: false,
        released: true,
        hasBlocker: false,
        publishBlocked: 35,
        pinnedRevision: 57,
        liveRevision: 76,
      })
    ).toMatchObject({ id: 'cutlist_blocked', cta: 'fix-rules', tone: 'warn' });
  });

  it('returns released_drift when shop pin lags live and cutlist is clear', () => {
    expect(
      resolveFactoryHandoffStatus({
        plusLink: 'linked',
        plusReachable: true,
        pendingVerify: false,
        released: true,
        hasBlocker: false,
        drifted: true,
        pinnedRevision: 57,
        liveRevision: 76,
      })
    ).toMatchObject({ id: 'released_drift', cta: 'republish' });
  });
});

describe('formatFactoryPinLine', () => {
  it('joins pin + short hash + nest util', () => {
    expect(
      formatFactoryPinLine({
        pinnedRevision: 3,
        cutlistHash: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        nestUtilizationPct: 72.4,
      })
    ).toBe('Pinned r3 · sha256:aaaaaaaa… · nest 72.4%');
  });

  it('adds Live r when drifted', () => {
    expect(
      formatFactoryPinLine({
        pinnedRevision: 57,
        liveRevision: 76,
        cutlistHash: 'sha256:aa79606c',
      })
    ).toBe('Pinned r57 · Live r76 · sha256:aa79606c');
  });

  it('returns null when nothing is pinned', () => {
    expect(formatFactoryPinLine({})).toBeNull();
  });
});
