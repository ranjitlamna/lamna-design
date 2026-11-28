import { appendFileSync } from 'node:fs';
import { commitReservedOffcuts, createProjectLayoutRun, reserveNestOffcuts } from './lamnaplus-cutlist.service.js';

const issueKey = process.env.REPLAY_ISSUE ?? '';
const offcutId = process.env.REPLAY_OFFCUT ?? '';
const receiptFile = process.env.REPLAY_RECEIPT ?? '';

const reserved = await reserveNestOffcuts('rehearsal', [offcutId], issueKey);
if (!reserved.reserved.includes(offcutId)) process.exit(2);
const run = await createProjectLayoutRun('rehearsal', {
  configJson: { issueKey },
  contentHash: `hash-${issueKey}`,
});
try {
  const result = await commitReservedOffcuts('rehearsal', [offcutId], run.id, issueKey);
  if (result.mismatched.length || !result.used.includes(offcutId)) process.exit(4);
} catch {
  process.exit(3);
}
appendFileSync(receiptFile, JSON.stringify({ issueKey, receipt: 'accepted', contentHash: `hash-${issueKey}` }) + '\n');
