# Self-hosted n8n for Lamna Design

This folder contains a Docker Compose file that runs a single-node n8n
instance with its own Postgres, sized for a small studio (≤50 active
workflows). For HA / scale-out, see the upstream n8n queue-mode docs.

## Quick start

```bash
cd integrations/n8n
cp .env.example .env
# edit .env (set N8N_ENCRYPTION_KEY, postgres password)
docker compose up -d
# Open http://localhost:5678 and create the owner account
```

## First-time wiring to Lamna

1. **Mint a long-lived service token.** Run the helper next to the server:

   ```bash
   cd ../../server
   node ./scripts/mint-service-jwt.mjs --org <ORG_ID> --role admin --ttl 365d
   # copy the printed JWT
   ```

2. **Add it as an n8n credential.** In the n8n UI:
   - *Credentials → New → Header Auth*
   - Name: `Lamna API`
   - Header name: `Authorization`
   - Header value: `Bearer <paste the JWT>`

3. **Import a starter workflow** from `../templates/`:
   - Settings → Workflows → Import from file
   - Pick `n8n-design-create-to-hubspot.json` (or any other)
   - Open the HTTP nodes and select the `Lamna API` credential you just made

4. **Set the API base** if your container can't reach `host.docker.internal`:
   edit `LAMNA_BASE` in `.env` and `docker compose up -d` again.

## Operational notes

- **Backups:** snapshot both volumes (`n8n_pgdata`, `n8n_data`) — credentials
  live in `n8n_data` (encrypted with `N8N_ENCRYPTION_KEY`), executions live in
  `n8n_pgdata`.
- **Updates:** `docker compose pull && docker compose up -d` — n8n migrates
  its DB on boot.
- **Reverse proxy:** terminate TLS at Caddy/Nginx and set
  `N8N_PROTOCOL=https` + `N8N_HOST=automation.example.com`. Webhooks must be
  reachable from the public internet for any 3rd-party trigger.
- **Keep separate from Lamna DB:** n8n uses its own Postgres on purpose so a
  hot-loop workflow can't bring down the design service.
