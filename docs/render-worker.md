# Render worker — local dev setup

Every designer should get a **real PNG** from the Render panel. Without Blender, the default button is **Preview** (a viewport grab, not AI). When `BLENDER_PATH` is set and photoreal is ready, the default still is **HD**, with FHD and 4K on the credit ladder. 360° is a separate job. AI enhance is a separate button and runs only when a real provider is configured.

## Quick start (recommended)

1. **Install Blender 3.6+ or 4.x** from [blender.org](https://www.blender.org/download/).

2. **Start Redis** (for queued renders off the API thread):
   ```bash
   docker run -d --name lamna-redis -p 6379:6379 redis:7-alpine
   ```

3. **Configure `server/.env`:**
   ```env
   REDIS_URL=redis://127.0.0.1:6379
   BLENDER_PATH=
   ```
   Leave `BLENDER_PATH` empty — the worker launcher auto-detects common install paths.

4. **Terminal A — API + web:**
   ```bash
   npm run dev
   ```

5. **Terminal B — render worker:**
   ```bash
   npm run render:worker
   ```
   You should see `Starting BullMQ consumer…` and `render-worker: ready, waiting for jobs`.

6. **In the app:** open any design → Render panel. With Blender ready, use **HD still** (default), **FHD**, or **4K**. Without Blender, **Preview** saves the 3D view and is not an AI render. A finished still should reach `done` with an **Open** link to a PNG under `/uploads/renders/…`.

## Blender paths by OS

| OS | Typical path | `server/.env` example |
|----|--------------|------------------------|
| **Windows** | `C:\Program Files\Blender Foundation\Blender 4.2\blender.exe` | `BLENDER_PATH=C:\Program Files\Blender Foundation\Blender 4.2\blender.exe` |
| **macOS** | `/Applications/Blender.app/Contents/MacOS/Blender` | `BLENDER_PATH=/Applications/Blender.app/Contents/MacOS/Blender` |
| **Linux** | `/usr/bin/blender` | `BLENDER_PATH=/usr/bin/blender` |

Auto-detect scans these locations when `BLENDER_PATH` is unset (`server/src/lib/blender-path.ts`).

## Execution modes

| Mode | When | Photoreal? |
|------|------|------------|
| **BullMQ worker** | `REDIS_URL` + worker running + `BLENDER_PATH` | Yes |
| **Inline Blender** | `BLENDER_PATH` only (no Redis) | Yes (blocks API request) |
| **CPU preview** | No Blender | Flat-shaded preview PNG only |

The Render panel shows an **“Render worker offline”** banner in CPU preview mode or when Redis is set but no worker is listening.

Check status: `GET /api/v1/render/worker-health` (authenticated).

## Optional: HDRI lighting

Download CC0 HDRIs from [Poly Haven](https://polyhaven.com/hdris) into a folder and set:

```env
HDRI_DIR=/path/to/hdris
DEFAULT_HDRI=studio_small_03_4k.exr
```

## Docker / devcontainer (snippet)

```yaml
# docker-compose.override.yml (local only)
services:
  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]
```

Blender in Docker is heavy — for dev, install Blender on the host and run `npm run render:worker` on the host with `REDIS_URL` pointing at the container.

## CI

Full Blender renders are **not** run in CI (no Blender on runners). Server unit tests verify that jobs are never marked `done` without an on-disk artifact (`render-queue.service.test.ts`).

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Banner: worker offline, Redis set | Run `npm run render:worker` in a second terminal |
| `BLENDER_PATH not found` | Set explicit path in `server/.env` |
| Job stuck `queued` | Worker not running or Redis unreachable |
| Job `done` but Preview badge | CPU preview mode — configure Blender |
| Job `failed` immediately | Check server logs; verify Blender runs headless: `blender --version` |
