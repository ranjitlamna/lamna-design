-- Persist render enqueue payload so retries use original settings.
ALTER TABLE "RenderJob" ADD COLUMN "payload" JSONB;
