# Render workflow coverage

[The Playwright workflow](../../e2e/render-proof-workflow.spec.ts) drives the Lamna editor against an in-memory design and render API.

| Editor action | Assertion |
| --- | --- |
| Save room render settings | The design save uses the expected revision and writes the selected room's Cycles proof quality, camera mode, portrait format, vertical correction, aperture and focus distance. It also writes the HDR environment, contrast, room-light output, automatic exposure and softbox metering. The second fixture room has no render setup. |
| Reload the design | The API returns the saved revision. The visible controls restore the selected framing, lighting and quality. |
| Queue an HD still | The request names the saved revision and room and carries the selected Cycles proof quality, lighting, format, focus and camera. Mock history displays the completed proof's recorded exposure and softbox power. |
| Save a different contrast and promote the earlier proof | The design moves to a later revision. High Detail sends the completed proof's ID with `useSourceRevision` and `finalizeLightingProof`. The request carries no current revision or overrides, and promotion performs no design write. |

Run with the repository's Playwright Chromium installation. Choose an unused frontend port. The browser supplies the fixture responses and blocks service workers and WebSocket connections. No design API, Redis or render worker is needed.

```powershell
$env:QA_E2E_PORT = '5187'
$env:VITE_DESIGN_API_URL = '/api/v1'
$env:VITE_AUTH_API_URL = '/lamna-auth/api'
$env:VITE_CRM_API_URL = '/lamna-auth/api'
npm run test:e2e -- e2e/render-proof-workflow.spec.ts --project=chromium --reporter=line --output="$env:TEMP/lamna-render-workflow-playwright"
```

The fixture supplies the completed proof and both meter values. [The existing server integration spec](../../server/test/render-proof-final.test.ts) asserts the pinned revision, copied camera and focus, frozen catalogue swatches, resolved exposure and fixed softbox power in the queued payload. Native scene identity, output agreement and proof timing remain acceptance checks in the [reference protocol](rendering-reference-protocol.md).
