import { expect, it } from 'vitest';
import { powerForSoftboxLock } from './softboxPower';

const jobs = [
  { id: 'newest', status: 'done' as const, payload: { softboxMeter: { mode: 'fixed' as const, watts: .25 } } },
  { id: 'original', status: 'done' as const, payload: { softboxMeter: { mode: 'metered' as const, watts: .034052238 } } },
];
it('uses only the selected reading, or a known manual value even after history eviction', () => {
  expect(powerForSoftboxLock({ jobId: 'original' }, jobs)).toBe(.034052238);
  expect(powerForSoftboxLock({ watts: 1.25 }, [])).toBe(1.25);
  expect(powerForSoftboxLock({}, jobs)).toBeUndefined();
});
it('does not substitute another job for an unfinished, invalid, or missing measurement', () => {
  expect(powerForSoftboxLock({ jobId:'original' }, [jobs[0]!, {...jobs[1]!,status:'running'}])).toBeUndefined();
  expect(powerForSoftboxLock({ jobId:'original' }, [{...jobs[1]!,payload:{...jobs[1]!.payload,previewFallback:true}}])).toBeUndefined();
  for (const watts of [0, Infinity, NaN, 100001]) expect(powerForSoftboxLock({ watts }, jobs)).toBeUndefined();
});
