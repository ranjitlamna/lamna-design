import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './logger.js';
import { prisma } from './db.js';
import { attachPresence } from './realtime/presence.js';
import { startOutboxWorker, stopOutboxWorker } from './services/lamnaplus-outbox.service.js';
import {
  startWebhookDeliveryWorker,
  stopWebhookDeliveryWorker,
} from './services/webhook-delivery.service.js';
import { runVendorRegistrySyncJob } from './jobs/vendor-pack-sync.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`Lamna Design API listening on http://localhost:${env.PORT}`);
});
attachPresence(server);
startOutboxWorker();
startWebhookDeliveryWorker();

const registryConfigured =
  !!(env.VENDOR_REGISTRY_URL?.trim() || Object.keys(env.vendorRegistryPackUrls).length > 0);
if (!env.isTest && registryConfigured) {
  const tick = () => {
    void runVendorRegistrySyncJob().catch((err) =>
      logger.error({ err }, 'vendor registry background sync failed')
    );
  };
  setInterval(tick, env.VENDOR_REGISTRY_SYNC_INTERVAL_MS).unref?.();
}

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'shutdown signal received');
  stopOutboxWorker();
  stopWebhookDeliveryWorker();
  server.close(async (err) => {
    if (err) logger.error({ err }, 'error during shutdown');
    await prisma.$disconnect().catch(() => undefined);
    process.exit(err ? 1 : 0);
  });
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'unhandledRejection');
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaughtException');
});
