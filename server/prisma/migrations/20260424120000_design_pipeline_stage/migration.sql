-- T-W10a: Project hub pipeline stage per design
ALTER TABLE "Design" ADD COLUMN "pipelineStage" TEXT NOT NULL DEFAULT 'concept';
