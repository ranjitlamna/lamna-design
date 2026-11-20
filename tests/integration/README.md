# Integration tests

HTTP and database integration tests live in [`server/test/`](../../server/test/) and colocated [`server/src/**/*.test.ts`](../../server/src/).

This folder is reserved for cross-workspace integration smoke tests. Run server integration tests with:

```bash
npm run test:server
npm run test:server:unit
```
