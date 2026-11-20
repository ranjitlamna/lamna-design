# Design API SDK

Hand-written helpers in `@lamna/api-client` stay for share / nest / asset packs. **X2** adds a generated client from `server/src/openapi/openapi.generated.json`.

## Auth

- JWT: `Authorization: Bearer <lamnaplus jwt>`
- Integrator key (X1): `Authorization: Bearer lmk_…` — mint in Admin → API keys. Secret shown once.

## Generate

```bash
npm -w server run openapi:generate
npm run api-client:generate
```

CI fails if `packages/api-client/src/generated.ts` drifts.

## Example

```ts
import { createGeneratedClient } from '@lamna/api-client';

const client = createGeneratedClient({
  baseUrl: 'https://design.example/api/v1',
  getToken: () => process.env.LAMNA_API_KEY!,
});

await client.request('GET', '/me');
```

`packages/api-client/src/sdk.example.ts` compiles in `npm -w @lamna/api-client run build`.
