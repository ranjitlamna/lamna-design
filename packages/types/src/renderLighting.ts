import { z } from 'zod';

export const BACKDROP_EXPOSURE_LIMIT_EV = 10;
export const DaylightBalanceLevelsSchema = z.object({
  hdriStrength: z.number().min(0).max(20),
  fixtureOutputPercent: z.number().int().min(0).max(100),
});
export type DaylightBalanceLevels = z.infer<typeof DaylightBalanceLevelsSchema>;
// Absolute plan X, plan Y and elevation, in design millimetres.
const studioPoint = z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().min(0).max(100000) });

export const RenderLightingSchema = z
  .object({
    interiorProfile: z.literal('photographic-v1').optional(),
    timeOfDay: z.enum(['dawn', 'noon', 'dusk', 'night']).optional(),
    hdri: z.string().max(200).optional(),
    backdropHdri: z.enum(['park.hdr', 'city.hdr', 'courtyard.hdr', 'suburban-garden.hdr', 'night.hdr', 'city-night.hdr']).optional(),
    highDetailBackdrop: z.literal(true).optional(),
    backdropExposure: z.number().min(-BACKDROP_EXPOSURE_LIMIT_EV).max(BACKDROP_EXPOSURE_LIMIT_EV).optional(),
    backdropReflectionExposure: z.number().min(-BACKDROP_EXPOSURE_LIMIT_EV).max(BACKDROP_EXPOSURE_LIMIT_EV).optional(),
    backdropColorPercent: z.number().int().min(0).max(100).optional(),
    independentBackdropExposure: z.boolean().optional(),
    protectBackdropHighlights: z.boolean().optional(),
    backdropHighlightMode: z.enum(['exposure', 'rolloff']).optional(),
    backdropReflections: z.boolean().optional(),
    backdropElevationDeg: z.number().min(-20).max(20).optional(),
    backdropRotationDeg: z.number().min(0).max(360).optional(),
    environmentRotationDeg: z.number().min(0).max(360).optional(),
    skyColorPercent: z.number().int().min(0).max(100).optional(),
    removeSkySun: z.boolean().optional(),
    highlightGlow: z.number().int().min(0).max(100).optional(),
    cyclesDetail: z.boolean().optional(),
    refractedShadows: z.boolean().optional(),
    cyclesProof: z.boolean().optional(),
    physicalWindowLight: z.boolean().optional(),
    balanceDaylight: z.boolean().optional(),
    balanceDaylightPreserveSky: z.boolean().optional(),
    daylightFixtureSharePercent: z.number().int().min(15).max(75).optional(),
    autoCutawayDaylight: z.literal(true).optional(),
    meterWhiteBalance: z.boolean().optional(),
    whiteBalanceCorrectionPercent: z.number().int().min(0).max(100).optional(),
    autoExposure: z.boolean().optional(),
    nightHighlightRolloff: z.boolean().optional(),
    daylightHighlightRolloff: z.boolean().optional(),
    daylightHighlightRolloffPercent: z.number().int().min(0).max(100).optional(),
    daylightWideShoulder: z.boolean().optional(),
    presentationFill: z.boolean().optional(),
    presentationFillPercent: z.number().min(.01).max(200).optional(),
    softbox: z.object({
      widthMm: z.number().min(50).max(10000), heightMm: z.number().min(50).max(10000),
      sideMm: z.number().min(-30000).max(30000), forwardMm: z.number().min(-30000).max(30000),
      riseMm: z.number().min(-30000).max(30000), reflections: z.boolean(),
      reflectionPercent: z.number().int().min(0).max(100).optional(),
      aimSideMm: z.number().min(-30000).max(30000).optional(), aimForwardMm: z.number().min(-30000).max(30000).optional(),
      aimRiseMm: z.number().min(-30000).max(30000).optional(), kelvin: z.number().int().min(1800).max(12000).optional(),
      ambientPercent: z.number().min(.1).max(100).optional(),
      spreadDeg: z.number().min(1).max(180).optional(),
      rollDeg: z.number().min(-180).max(180).optional(),
      meterAtAim: z.boolean().optional(),
      shadowFloorPercent: z.number().min(10).max(75).optional(),
      roomTarget: studioPoint.optional(),
      roomPosition: studioPoint.optional(),
      fixedPowerW: z.number().positive().max(100000).optional(),
    }).refine(box => box.fixedPowerW == null || box.ambientPercent == null, {
      path: ['fixedPowerW'], message: 'Choose fixed softbox power or automatic metering.',
    }).optional(),
    hdriStrength: z.number().min(0).max(20).optional(),
    exposure: z.number().min(-10).max(10).optional(),
    whiteBalanceKelvin: z.number().int().min(2500).max(10000).optional(),
    whiteBalanceTint: z.number().int().min(-50).max(50).optional(),
    fixtureWarmthPercent: z.number().int().min(0).max(100).optional(),
    tone: z.enum(['soft', 'balanced', 'crisp', 'high-contrast', 'pbr-neutral']).optional(),
    eeveeIndirect: z.boolean().optional(),
    fixtureOutputPercent: z.number().int().min(0).max(100).optional(),
    sunDiameterDeg: z.number().min(.53).max(10).optional(),
    projectSunOutputPercent: z.number().min(0).max(100).optional(),
    fixtureOutputOverrides: z.record(z.string().min(1).max(128), z.number().int().min(0).max(100))
      .refine(outputs => Object.keys(outputs).length <= 1000, 'Too many fixture outputs').optional(),
    connectedFixtureOutputOverrides: z.record(z.string().min(1).max(128), z.number().int().min(0).max(100))
      .refine(outputs => Object.keys(outputs).length <= 1000, 'Too many connected fixture outputs').optional(),
    sun: z
      .object({
        azimuthDeg: z.number().min(0).max(360),
        elevationDeg: z.number().min(-90).max(90),
        strength: z.number().min(0).max(50),
        color: z.string().max(16).optional(),
      })
      .optional(),
  });

export type RenderLightingInput = z.infer<typeof RenderLightingSchema>;

export const RenderStillFocusSchema = z.object({
  apertureFStop: z.number().min(1.4).max(16),
  distanceM: z.number().min(.25).max(50).optional(),
});
export type RenderStillFocus = z.infer<typeof RenderStillFocusSchema>;

export const RenderNearClipSchema = z.number().min(.05).max(15);

const RoomStillFramingSchema = z.object({
  camera: z.union([z.enum(['viewport', 'photo', 'furniture', 'lighting']), z.string().max(256).regex(/^(saved|detail):.+$/)]),
  format: z.enum(['landscape', 'portrait', 'square']),
  keepVerticals: z.boolean(),
  nearClipM: RenderNearClipSchema.optional(),
});

export interface RoomRenderSetup {
  engine: 'eevee' | 'cycles-cpu' | 'cycles-gpu';
  sunSource: 'project' | 'custom' | 'diffuse';
  lighting: RenderLightingInput;
  stillFocus?: RenderStillFocus;
  stillFraming?: z.infer<typeof RoomStillFramingSchema>;
}

export const RoomRenderSetupSchema: z.ZodType<RoomRenderSetup> = z.object({
  engine: z.enum(['eevee', 'cycles-cpu', 'cycles-gpu']),
  sunSource: z.enum(['project', 'custom', 'diffuse']),
  lighting: RenderLightingSchema,
  stillFocus: RenderStillFocusSchema.optional(),
  stillFraming: RoomStillFramingSchema.optional(),
});
