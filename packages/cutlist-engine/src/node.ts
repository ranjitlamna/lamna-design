/**
 * Node-only cutlist-engine exports (filesystem fixtures). Import from
 * `@lamna/cutlist-engine/node` in backend/scripts — not from the browser barrel.
 */
export {
  runYieldBenchmark,
  runYieldBenchmarkSuite,
  loadYieldBenchmarkFixture,
  formatYieldBenchmarkMarkdown,
  type YieldBenchmarkFixture,
  type YieldBenchmarkResult,
  type YieldBenchmarkNestMode,
} from './yieldBenchmark.js';

export {
  loadOemFixture,
  buildOemGoldenExports,
  oemFixturePath,
  goldenArtifactPath,
  type OemGoldenFixture,
  type OemGoldenExports,
} from './oemFixtures.js';
