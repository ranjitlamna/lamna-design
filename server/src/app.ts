import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { env } from './config/env.js';
import { logger } from './logger.js';
import { prisma } from './db.js';
import { asyncHandler, errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { authMiddleware } from './middleware/auth.js';
import v1Router from './routes/v1/index.js';
import { getOpenApiDocument } from './openapi/openapi-spec.js';
import { httpRequestDuration, prometheusContentType, renderPrometheusText } from './metrics.js';
import { API_KEY_PREFIX } from './lib/apiKeyCrypto.js';
import { renderableFurnitureGlb } from './lib/compressed-furniture-glb.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Per-request id (used by pino + error handler).
  app.use((req, _res, next) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).id = (req.headers['x-request-id'] as string | undefined) ?? randomUUID();
    next();
  });

  app.use(
    pinoHttp({
      logger,
      genReqId: (req: import('http').IncomingMessage) =>
        (req as unknown as { id: string }).id,
      autoLogging: {
        ignore: (req: import('http').IncomingMessage) =>
          req.url?.startsWith('/api/v1/health') ?? false,
      },
      customLogLevel: (
        _req: import('http').IncomingMessage,
        res: import('http').ServerResponse,
        err?: Error
      ) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    })
  );

  // Warn on slow API requests + Prom histogram (ops / perf gate; see ops/perf-budgets.json).
  app.use((req, res, next) => {
    if (!req.path?.startsWith('/api/')) return next();
    const t = Date.now();
    res.on('finish', () => {
      const ms = Date.now() - t;
      if (ms > 2500 && req.path && !req.path.includes('/health')) {
        logger.warn({ method: req.method, path: req.path, ms, status: res.statusCode }, 'slow_api_request');
      }
      const route =
        typeof (req as unknown as { route?: { path?: string } }).route?.path === 'string'
          ? `${req.baseUrl}${(req as unknown as { route: { path: string } }).route.path}`
          : req.path ?? 'unknown';
      try {
        httpRequestDuration.observe(
          { method: req.method, route, status_code: String(res.statusCode) },
          ms / 1000
        );
      } catch {
        /* histogram unavailable in some test doubles */
      }
    });
    next();
  });

  // Production hardening
  app.use(
    helmet({
      contentSecurityPolicy: env.isProd
        ? {
            useDefaults: true,
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
              connectSrc: ["'self'", 'https://*.lamnaplus.com'],
              fontSrc: ["'self'", 'data:'],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
              baseUri: ["'self'"],
              // WS-X-35 — enforce Trusted Types so any DOM XSS sink
              // (innerHTML, document.write, ...) must go through a
              // policy registered in the SPA. Pair with the dompurify
              // policy in `web/src/security/trusted-types.ts`.
              'require-trusted-types-for': ["'script'"],
              'trusted-types': ['lamna-html', 'default'],
            },
          }
        : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
      // WS-X-35 — explicit HSTS opt-in (helmet default is on, but we
      // pin a long max-age + preload so the static CSP check can verify
      // the directive lives in app.ts.)
      strictTransportSecurity: env.isProd
        ? { maxAge: 60 * 60 * 24 * 365, includeSubDomains: true, preload: true }
        : false,
    })
  );
  app.use(compression());

  // CORS allowlist. In dev we additionally accept any private-network LAN
  // origin (10.x, 172.16-31.x, 192.168.x, *.local) so phones / tablets on
  // the same Wi-Fi can hit the API without re-editing .env on every IP
  // change. In production only the explicit CORS_ORIGINS list is honored.
  const PRIVATE_LAN_RE =
    /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|[\w-]+\.local)(?::\d+)?$/i;
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true); // server-to-server, curl, etc.
        if (env.corsOrigins.includes(origin)) return cb(null, true);
        if (!env.isProd && PRIVATE_LAN_RE.test(origin)) return cb(null, true);
        return cb(new Error('CORS: origin not allowed'));
      },
      credentials: true,
      maxAge: 600,
    })
  );

  app.use(express.json({ limit: env.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: false, limit: env.BODY_LIMIT }));
  app.use(cookieParser());

  const sharePathPrefix = '/api/v1/share/designs';
  const bearerOf = (req: { headers: { authorization?: string } }) =>
    (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim();
  const publicShareLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.RATE_LIMIT_SHARE_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: (req) => {
      const u = (req.originalUrl ?? req.url ?? '').split('?')[0] ?? '';
      return !u.startsWith(sharePathPrefix);
    },
  });
  const apiKeyLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.RATE_LIMIT_API_KEY_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: (req) => !bearerOf(req).startsWith(API_KEY_PREFIX),
    keyGenerator: (req) => {
      const t = bearerOf(req);
      return `ak:${createHash('sha256').update(t).digest('hex').slice(0, 32)}`;
    },
  });
  const usesDedicatedLimit = (req: express.Request) =>
    req.originalUrl.split('?')[0]!.startsWith(sharePathPrefix) || bearerOf(req).startsWith(API_KEY_PREFIX);
  const writeLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.RATE_LIMIT_WRITE_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: req => ['GET', 'HEAD', 'OPTIONS'].includes(req.method) || usesDedicatedLimit(req),
  });
  const generalApiLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: usesDedicatedLimit,
  });
  app.use('/api', publicShareLimiter);
  app.use('/api', apiKeyLimiter);
  app.use('/api', generalApiLimiter);
  app.use('/api', writeLimiter);

  // Prometheus scrape (WS-P1-10 / WS-X-34 ops). Optional bearer gate in prod.
  app.get('/metrics', async (req, res) => {
    const want = env.METRICS_TOKEN?.trim();
    if (want) {
      const auth = req.headers.authorization ?? '';
      const ok = auth === `Bearer ${want}`;
      if (!ok) {
        res.status(401).setHeader('WWW-Authenticate', 'Bearer').send('Unauthorized');
        return;
      }
    }
    res.setHeader('Content-Type', prometheusContentType());
    res.send(await renderPrometheusText());
  });

  // Phase C — public machine-readable API index (no auth).
  app.get('/api/openapi.json', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(getOpenApiDocument());
  });

  // Liveness / readiness
  app.get('/api/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/readyz', async (_req, res) => {
    try {
      // A reachable database can still lack the columns required to save the first design.
      await prisma.designVersion.findFirst({ select: { id: true, versionLabel: true } });
      res.json({ status: 'ok' });
    } catch (err) {
      logger.error({ err }, 'readyz failed');
      res.status(503).json({ status: 'unavailable' });
    }
  });

  // Authenticated user echo (legacy compatibility).
  app.get('/api/me', authMiddleware, (req, res) => {
    res.json({ user: req.user });
  });

  app.use('/api/v1', v1Router);

  // Historical work-order CAM files are immutable copies of a once-current revision.
  app.get(/^\/uploads\/work-orders\/[^/]+\/(?:cnc-bundle-|edgeband-)[^/]+$/i, (_req,res)=>{
    res.set('Cache-Control','no-store').status(409).json({error:'Download the current factory artifact from the work order.'});
  });
  // Existing public catalog uploads keep their URLs when a renderer-compatible copy is needed.
  app.get(/^\/uploads\/(?:imports\/)?[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.glb$/i, asyncHandler(async (req, res, next) => {
    const original = path.resolve(env.UPLOAD_DIR, req.path.slice('/uploads/'.length));
    const compatible = await renderableFurnitureGlb(original);
    if (compatible === original) return next();
    res.set('Cross-Origin-Resource-Policy', 'cross-origin').type('model/gltf-binary');
    res.sendFile(compatible, { dotfiles: 'allow', maxAge: '7d' });
  }));
  // Static uploads (Phase 5)
  app.use('/uploads', express.static(path.resolve(env.UPLOAD_DIR), {
    dotfiles: 'ignore',
    maxAge: '7d',
    immutable: false,
    setHeaders: (res) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
