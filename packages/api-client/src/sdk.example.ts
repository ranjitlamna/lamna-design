/**
 * Compile-checked examples for docs/api-sdk.md (X2).
 */
import { createGeneratedClient, GENERATED_OPENAPI_PATHS } from './generated.js';

export function exampleGeneratedClient() {
  const client = createGeneratedClient({
    baseUrl: 'http://localhost:3000/api/v1',
    getToken: () => 'lmk_replace_me',
  });
  return client.request('GET', '/me');
}

export function generatedPathCount(): number {
  return GENERATED_OPENAPI_PATHS.length;
}
