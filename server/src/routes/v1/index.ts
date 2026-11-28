import { Router } from 'express';
import meRouter from './me.js';
import projectsRouter from './projects.js';
import designsRouter from './designs.js';
import drawingIssuesRouter from './drawing-issues.js';
import quotesRouter from './quotes.js';
import stylepacksRouter from './stylepacks.js';
import customModulesRouter from './custom-modules.js';
import constructionMethodsRouter from './construction-methods.js';
import materialsRouter from './materials.js';
import catalogRouter from './catalog.js';
import workOrdersRouter from './work-orders.js';
import productionDesignsRouter from './production-designs.js';
import renderRouter from './render.js';
import adminRouter from './admin.js';
import nestingRouter from './nesting.js';
import cncRouter from './cnc.js';
import tracingRouter from './tracing.js';
import commentsRouter from './comments.js';
import lamnaplusRouter from './lamnaplus.js';
import lamnaplusEventsRouter from './lamnaplus-events.js';
import shareRouter from './share.js';
import publicShareRouter from './public-share.js';
import vendorHardwareRouter from './vendor-hardware.js';
import brandingRouter from './branding.js';
import notificationsRouter from './notifications.js';
import iesProfilesRouter from './ies-profiles.js';
import dxfRouter from './dxf.js';
import designLocksRouter from './design-locks.js';
import designTemplatesRouter from './design-templates.js';
import ifcRouter from './ifc.js';
import importsRouter from './imports.js';
import mfgRulesRouter from './mfg-rules.js';
import bakeRouter from './bake.js';
import worldRouter from './world.js';
import aiRouter from './ai.js';
import assetPacksRouter from './asset-packs.js';
import stationsRouter from './stations.js';
import internalEstimatorRouter from '../internal/estimator.js';
import { authMiddleware, requireApiKeyScope } from '../../middleware/auth.js';

const v1 = Router();

// Anonymous
v1.get('/health', (_req, res) => res.json({ status: 'ok' }));
// Anonymous share-token consumer (token is the auth).
v1.use('/', publicShareRouter);
// Plus→Design webhook channel (shared-secret auth, not user JWT) — Phase 0.6.
v1.use('/integrations/lamnaplus', lamnaplusEventsRouter);
// Plus→Design estimator bridge (auto-furnish) — Phase 3.3.
v1.use('/internal/estimator', internalEstimatorRouter);

// Authenticated
v1.use(authMiddleware);
v1.use(requireApiKeyScope);
v1.use('/me', meRouter);
v1.use('/projects', projectsRouter);
v1.use('/designs', designsRouter);
v1.use('/designs', drawingIssuesRouter);
// Same /:id space as designs but mounted separately so the quote endpoints
// stay readable. Resolves /designs/:id/quote(.pdf).
v1.use('/designs', quotesRouter);
// Stylepacks own /stylepacks for catalog reads + /stylepacks/designs/:id/apply
// for the mutation. Mounted at root so routes stay readable.
v1.use('/stylepacks', stylepacksRouter);
v1.use('/custom-modules', customModulesRouter);
v1.use('/construction-methods', constructionMethodsRouter);
v1.use('/materials', materialsRouter);
v1.use('/catalog', catalogRouter);
v1.use('/work-orders', workOrdersRouter);
v1.use('/production-designs', productionDesignsRouter);
v1.use('/render', renderRouter);
v1.use('/nesting', nestingRouter);
v1.use('/cnc', cncRouter);
v1.use('/tracing', tracingRouter);
v1.use('/comments', commentsRouter);
v1.use('/lamnaplus', lamnaplusRouter);
v1.use('/admin', adminRouter);
// Authenticated share-token issuer.
v1.use('/share', shareRouter);
// Bundled vendor hardware catalogs (Hettich/Häfele/Blum/Salice/Grass).
// Read-only fallback for orgs not yet wired to LamnaPlus hardware.
v1.use('/vendor-hardware', vendorHardwareRouter);
// Per-org branding (logo + colors + tagline) — consumed by /share/:id pages.
v1.use('/branding', brandingRouter);
// Notification feed (polled by the bell UI; producers in work-orders/render).
v1.use('/notifications', notificationsRouter);
// IES profile management for the headless renderer (admin-only writes).
v1.use('/ies-profiles', iesProfilesRouter);
// DXF import/export — round-trips a Lamna design via AutoCAD R12 ASCII.
v1.use('/designs', dxfRouter);
// Edit-lock + design-templates + IFC export + bake-view (Phase 12).
v1.use('/designs', designLocksRouter);
v1.use('/design-templates', designTemplatesRouter);
v1.use('/designs', ifcRouter);
v1.use('/designs', bakeRouter);
// .skp / .blend importer — backed by the Blender worker.
v1.use('/imports', importsRouter);
v1.use('/mfg-rules', mfgRulesRouter);
v1.use('/world', worldRouter);
v1.use('/ai', aiRouter);
v1.use('/asset-packs', assetPacksRouter);
v1.use('/stations', stationsRouter);

export default v1;
