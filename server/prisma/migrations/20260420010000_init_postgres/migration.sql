-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Org" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "branding" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Org_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "fullName" TEXT,
    "roles" TEXT NOT NULL DEFAULT 'member',
    "layout" TEXT,
    "notificationPrefs" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lamnaPlusProjectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Design" (
    "id" TEXT NOT NULL,
    "projectId" TEXT,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Untitled Design',
    "currentVersionId" TEXT,
    "lamnaPlusProjectId" TEXT,
    "lamnaPlusSpaceId" TEXT,
    "lamnaPlusModuleId" TEXT,
    "lamnaPlusCutlistIds" TEXT,
    "lamnaPlusLastPushAt" TIMESTAMP(3),
    "lamnaPlusLastSyncAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Design_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesignVersion" (
    "id" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesignVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Material" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "edgebandingNotation" TEXT,
    "pricePerSqm" DOUBLE PRECISION,
    "grainDirection" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomModule" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "panels" TEXT NOT NULL,
    "defaultWidth" INTEGER NOT NULL,
    "defaultHeight" INTEGER NOT NULL,
    "defaultDepth" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomModule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogItem" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "defaultWidth" INTEGER NOT NULL,
    "defaultHeight" INTEGER NOT NULL,
    "defaultDepth" INTEGER NOT NULL,
    "defaultThick" INTEGER NOT NULL,
    "defaultShelves" INTEGER NOT NULL DEFAULT 0,
    "defaultDrawers" INTEGER NOT NULL DEFAULT 0,
    "modelUrl" TEXT,
    "thumbnailUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "meta" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrder" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'draft',
    "notes" TEXT,
    "artifacts" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteRevision" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "label" TEXT,
    "authorId" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuoteRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteAcceptance" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "revision" INTEGER,
    "signerName" TEXT NOT NULL,
    "signerEmail" TEXT,
    "note" TEXT,
    "signaturePng" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuoteAcceptance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgStylepack" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgStylepack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "href" TEXT,
    "meta" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RenderJob" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "outputUrl" TEXT,
    "error" TEXT,
    "creditCost" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RenderJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RenderCredits" (
    "orgId" TEXT NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 100,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RenderCredits_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "Comment" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT,
    "body" TEXT NOT NULL,
    "anchorRoomId" TEXT,
    "anchorX" DOUBLE PRECISION,
    "anchorY" DOUBLE PRECISION,
    "anchorModuleId" TEXT,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LamnaPlusMaterialMap" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "lamnaPlusProjectId" TEXT NOT NULL,
    "lamnaMaterialName" TEXT NOT NULL,
    "lpMaterialId" TEXT NOT NULL,
    "lpEdgeBandingMasterId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LamnaPlusMaterialMap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LamnaPlusSpaceLink" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "floorId" TEXT NOT NULL DEFAULT 'ground',
    "lpSpaceId" TEXT NOT NULL,
    "lamnaPlusProjectId" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LamnaPlusSpaceLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LamnaPlusModuleLink" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "lpSpaceItemId" TEXT NOT NULL,
    "lpSpaceId" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LamnaPlusModuleLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LamnaPlusCutlistLink" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "lpSpaceItemId" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "lpCutlistIds" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LamnaPlusCutlistLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LamnaPlusOutbox" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "designId" TEXT,
    "kind" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resultIds" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LamnaPlusOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_orgId_idx" ON "User"("orgId");

-- CreateIndex
CREATE INDEX "Project_orgId_idx" ON "Project"("orgId");

-- CreateIndex
CREATE INDEX "Project_orgId_updatedAt_idx" ON "Project"("orgId", "updatedAt");

-- CreateIndex
CREATE INDEX "Project_lamnaPlusProjectId_idx" ON "Project"("lamnaPlusProjectId");

-- CreateIndex
CREATE UNIQUE INDEX "Design_currentVersionId_key" ON "Design"("currentVersionId");

-- CreateIndex
CREATE INDEX "Design_orgId_updatedAt_idx" ON "Design"("orgId", "updatedAt");

-- CreateIndex
CREATE INDEX "Design_projectId_idx" ON "Design"("projectId");

-- CreateIndex
CREATE INDEX "Design_lamnaPlusProjectId_idx" ON "Design"("lamnaPlusProjectId");

-- CreateIndex
CREATE INDEX "DesignVersion_designId_createdAt_idx" ON "DesignVersion"("designId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DesignVersion_designId_revision_key" ON "DesignVersion"("designId", "revision");

-- CreateIndex
CREATE INDEX "Material_orgId_idx" ON "Material"("orgId");

-- CreateIndex
CREATE INDEX "CustomModule_orgId_idx" ON "CustomModule"("orgId");

-- CreateIndex
CREATE INDEX "CatalogItem_orgId_idx" ON "CatalogItem"("orgId");

-- CreateIndex
CREATE INDEX "AuditLog_orgId_createdAt_idx" ON "AuditLog"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_subjectType_subjectId_idx" ON "AuditLog"("subjectType", "subjectId");

-- CreateIndex
CREATE INDEX "WorkOrder_orgId_state_idx" ON "WorkOrder"("orgId", "state");

-- CreateIndex
CREATE INDEX "QuoteRevision_orgId_designId_idx" ON "QuoteRevision"("orgId", "designId");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteRevision_designId_revision_key" ON "QuoteRevision"("designId", "revision");

-- CreateIndex
CREATE INDEX "QuoteAcceptance_orgId_designId_signedAt_idx" ON "QuoteAcceptance"("orgId", "designId", "signedAt");

-- CreateIndex
CREATE INDEX "OrgStylepack_orgId_idx" ON "OrgStylepack"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "OrgStylepack_orgId_slug_key" ON "OrgStylepack"("orgId", "slug");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "Notification_orgId_createdAt_idx" ON "Notification"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "RenderJob_orgId_status_idx" ON "RenderJob"("orgId", "status");

-- CreateIndex
CREATE INDEX "Comment_designId_createdAt_idx" ON "Comment"("designId", "createdAt");

-- CreateIndex
CREATE INDEX "Comment_orgId_designId_idx" ON "Comment"("orgId", "designId");

-- CreateIndex
CREATE INDEX "LamnaPlusMaterialMap_orgId_lamnaPlusProjectId_idx" ON "LamnaPlusMaterialMap"("orgId", "lamnaPlusProjectId");

-- CreateIndex
CREATE UNIQUE INDEX "LamnaPlusMaterialMap_orgId_lamnaPlusProjectId_lamnaMaterial_key" ON "LamnaPlusMaterialMap"("orgId", "lamnaPlusProjectId", "lamnaMaterialName");

-- CreateIndex
CREATE INDEX "LamnaPlusSpaceLink_orgId_lamnaPlusProjectId_idx" ON "LamnaPlusSpaceLink"("orgId", "lamnaPlusProjectId");

-- CreateIndex
CREATE INDEX "LamnaPlusSpaceLink_designId_idx" ON "LamnaPlusSpaceLink"("designId");

-- CreateIndex
CREATE UNIQUE INDEX "LamnaPlusSpaceLink_designId_roomId_floorId_key" ON "LamnaPlusSpaceLink"("designId", "roomId", "floorId");

-- CreateIndex
CREATE INDEX "LamnaPlusModuleLink_designId_roomId_idx" ON "LamnaPlusModuleLink"("designId", "roomId");

-- CreateIndex
CREATE UNIQUE INDEX "LamnaPlusModuleLink_designId_moduleId_key" ON "LamnaPlusModuleLink"("designId", "moduleId");

-- CreateIndex
CREATE INDEX "LamnaPlusCutlistLink_designId_idx" ON "LamnaPlusCutlistLink"("designId");

-- CreateIndex
CREATE UNIQUE INDEX "LamnaPlusCutlistLink_designId_moduleId_key" ON "LamnaPlusCutlistLink"("designId", "moduleId");

-- CreateIndex
CREATE INDEX "LamnaPlusOutbox_orgId_status_nextAttemptAt_idx" ON "LamnaPlusOutbox"("orgId", "status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "LamnaPlusOutbox_designId_status_idx" ON "LamnaPlusOutbox"("designId", "status");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Design" ADD CONSTRAINT "Design_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Design" ADD CONSTRAINT "Design_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Design" ADD CONSTRAINT "Design_currentVersionId_fkey" FOREIGN KEY ("currentVersionId") REFERENCES "DesignVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignVersion" ADD CONSTRAINT "DesignVersion_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignVersion" ADD CONSTRAINT "DesignVersion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomModule" ADD CONSTRAINT "CustomModule_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LamnaPlusSpaceLink" ADD CONSTRAINT "LamnaPlusSpaceLink_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LamnaPlusModuleLink" ADD CONSTRAINT "LamnaPlusModuleLink_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LamnaPlusCutlistLink" ADD CONSTRAINT "LamnaPlusCutlistLink_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LamnaPlusOutbox" ADD CONSTRAINT "LamnaPlusOutbox_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design"("id") ON DELETE CASCADE ON UPDATE CASCADE;

