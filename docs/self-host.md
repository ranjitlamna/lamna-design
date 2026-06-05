# Self-host Lamna (BI-W10)

This document describes a **single-VM** install suitable for evaluation. Production hardening (TLS at the edge, secrets rotation, HA Postgres/Redis, off-site backups) is out of scope.

## Prerequisites

- Node 20+
- Docker (for the compose path) **or** a Kubernetes cluster with Helm 3
- SMTP / object storage optional (use your own for mail and file uploads)

## One VM on k3s (worked example)

1. Install [k3s](https://docs.k3s.io/) on a Linux VM.
2. Build and push container images for `web` and `server` to your registry (or load locally on the node).
3. Install the chart from `deploy/helm/lamna/`:

```bash
helm upgrade --install lamna ./deploy/helm/lamna -n lamna --create-namespace \
  --set server.image.repository=your.registry/lamna-server \
  --set server.image.tag=main \
  --set web.image.repository=your.registry/lamna-web \
  --set web.image.tag=main
```

4. Point `DATABASE_URL` and `REDIS_URL` at managed services or in-cluster endpoints.
5. Run Prisma migrations before or as an init job (see upgrade play below).

## Docker Compose fallback

For a single host without Kubernetes:

```bash
docker compose -f deploy/docker-compose.self-host.yml up -d --build
```

Set `JWT_SECRET`, `DATABASE_URL`, and `REDIS_URL` in `.env` or the compose `environment` block.

## Upgrade play

1. Build new images and push (or `docker compose build`).
2. `helm upgrade lamna ./deploy/helm/lamna` with updated `image.tag`.
3. **Database:** run Prisma migrations in order before traffic hits the new server binary:

```bash
cd server && npx prisma migrate deploy
```

4. Smoke the API (see `scripts/self-host-smoke.sh`).

## Blender worker (optional)

If you use server-side mesh or DWG conversion with Blender, run a **separate** worker Deployment/Service that shares the same `REDIS_URL` queue and mount for temp files. The bundled chart ships placeholder values only; wire your job processor to those env vars in your fork.
