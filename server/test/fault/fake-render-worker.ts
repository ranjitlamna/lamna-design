/**
 * Render-worker gate for fault-injection tests (R-02, R-14).
 *
 * Wraps the real `enqueueRender` from `render-queue.service`. While `blocked`,
 * jobs are held (the worker is "busy" or dead); `release()` hands every held
 * job to the real queue adapter, which then runs the real processing path
 * (CPU preview / inline Blender) against whatever is in the database *now*.
 *
 * Wire it with:
 *   vi.mock('../../src/services/render-queue.service.js', async (orig) => {
 *     const actual = await orig<typeof import('../../src/services/render-queue.service.js')>();
 *     const { renderGate } = await import('../fault/fake-render-worker.js');
 *     return { ...actual, enqueueRender: renderGate.wrap(actual.enqueueRender) };
 *   });
 */
import type { EnqueueParams } from '../../src/services/render-queue.service.js';

type Enqueue = (params: EnqueueParams) => Promise<void>;

export interface RenderGate {
  blocked: boolean;
  held: EnqueueParams[];
  wrap(real: Enqueue): Enqueue;
  /** Hand all held jobs to the real queue (in FIFO order). */
  release(): Promise<void>;
  /** Drop held jobs without running them (simulates a worker that died before start). */
  drop(): EnqueueParams[];
  reset(): void;
}

function createRenderGate(): RenderGate {
  let realEnqueue: Enqueue | null = null;
  const gate: RenderGate = {
    blocked: false,
    held: [],
    wrap(real) {
      realEnqueue = real;
      return async (params) => {
        if (gate.blocked) {
          gate.held.push(params);
          return;
        }
        await real(params);
      };
    },
    async release() {
      if (!realEnqueue) throw new Error('renderGate.wrap() was never called — is the vi.mock wired?');
      gate.blocked = false;
      const jobs = gate.held.splice(0);
      for (const job of jobs) await realEnqueue(job);
    },
    drop() {
      return gate.held.splice(0);
    },
    reset() {
      gate.blocked = false;
      gate.held.length = 0;
    },
  };
  return gate;
}

export const renderGate = createRenderGate();
