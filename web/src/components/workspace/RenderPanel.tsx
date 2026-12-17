import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { ChevronDownIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { Vector2, Vector3 } from 'three';
import { toast } from 'sonner';
import { designApi } from '../../lib/api';
import {
  useEnqueueRender,
  useRenderCredits,
  useRenderJobs,
  useRenderWorkerHealth,
  useRetryRenderJob,
  useRefineRenderJob,
  useAcceptRenderRefine,
  type RenderEngineId,
  type RenderJob,
  type RenderLightingInput,
  type StillFormat,
} from '../../hooks/useRender';
import { useEnqueueBakeAll } from '../../hooks/useBakeView';
import { useDesignStore } from '../../stores/design.store';
import { buildTourShareUrl, useCreateShareToken, type ShareToken } from '../../hooks/useShare';
import type { CameraBookmark, DesignTour, RoomRenderSetup } from '@lamna/types';
import { BACKDROP_EXPOSURE_LIMIT_EV, RenderNearClipSchema } from '@lamna/types';
import { SaveViewButton } from './SaveViewButton';
import { runClientRenderFlow } from '../../lib/clientRenderFlow';
import { CLIENT_PRESENTATION_RENDER, enqueueClientRender, renderAccessoryClearance, renderAccessoryClearances, renderWorktopClearances } from '../../lib/clientRenderOneClick';
import { formatUserFacingError } from '../../lib/apiErrors';
import { useSavedDesignSnapshot } from '../../hooks/useSavedDesignSnapshot';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { useMobileLayout } from '../../hooks/useMobileLayout';
import { RenderModelCompare } from './RenderModelCompare';
import { RenderRevisionCompare } from './RenderRevisionCompare';
import { checkLocalRenderWorker, finishLocalRender, type LocalRenderHealth } from '../../lib/localRender';
import { renderFixtureName, stillComparisonKey } from '../../lib/renderStillComparison';
import { captureStillFraming, captureViewportSnapshotDataUrl, waitForAnimationFrames, waitForSupplierInstances, waitForViewportCaptureReady, waitForViewportMaterialTextures } from '../../lib/previewViewportSnapshot';
import { getPreviewCameraPoseOrNull } from '../../lib/previewCameraBookmark';
import { stillAspect, stillFocusDistance, stillFramingCamera, viewportPoseToBlenderCamera } from '../../lib/viewportBlenderCamera';
import type { BlenderCamera } from '@lamna/parametric';
import { currentSurfaceTarget, sunReachesSurfaceFront } from '../../lib/previewSurfaceTarget';
import { shortenSoftboxDistance } from '../../lib/softboxDistance';
import { diningFill } from '../../lib/diningFill';
import { furnitureFill, supportsFurnitureFill } from '../../lib/furnitureFill';
import { powerForSoftboxLock, type SoftboxPowerSource } from '../../lib/softboxPower';
import { clippedDaylightWindows } from '../../lib/renderWindowFit';
import { cabinetDetailView, furnishedLightingView, furnishedRoomView } from '../../lib/sceneBounds3d';
import { moduleDisplayName } from '../../lib/moduleDisplayName';
import { architecturalHeadOutput, closedRoomBoundary, drawingUnitNumbers, furnitureLampSettings, placedFurnitureModel, productionRoom, refrigeratorWorktopConflicts, resolveCeilingDownlights, resolveRenderPassage, sunThroughWindow } from '@lamna/parametric';
import { ColorField, NumberField } from './inspector/Field';
import { PreviewLighting, CabinetLighting } from './panels/ProjectLighting';
import { CeilingLighting } from './inspector/FalseCeilingInspector';
import { LightingPanel, SunControls } from './panels/LightingPanel';
import { FixtureSpecification, RenderAppearanceControls } from './RenderAppearanceControls';
import { RenderLaminateCoverage } from './RenderLaminateCoverage';
import { RenderLegacyFinishes } from './RenderLegacyFinishes';

interface Props {
  inTray?: boolean;
  lightingTab?: boolean;
  designId: string;
}

type StudioPoint = NonNullable<NonNullable<RenderLightingInput['softbox']>['roomPosition']>;

function RoomPointFields({ label, point, onChange, validate, constrainHeight = true, unitInLabel = false, disabled }: {
  label: string;
  point: StudioPoint;
  onChange: (point: StudioPoint) => void;
  validate?: (point: StudioPoint) => string | undefined;
  constrainHeight?: boolean;
  unitInLabel?: boolean;
  disabled?: boolean;
}) {
  return (['x', 'y', 'z'] as const).map(axis => <NumberField key={axis}
    label={label + (axis === 'z' ? ' height' : ' plan ' + axis.toUpperCase()) + (unitInLabel ? ' (mm)' : '')}
    unit={unitInLabel ? '' : 'mm'} value={point[axis]} disabled={disabled}
    min={constrainHeight && axis === 'z' ? 0 : undefined} max={constrainHeight && axis === 'z' ? 100000 : undefined} precision={0}
    validate={validate && (value => validate({ ...point, [axis]: value }))}
    onChange={value => onChange({ ...point, [axis]: value })} />);
}

function SavedCameraPoseFields({ view, disabled }: { view: CameraBookmark; disabled: boolean }) {
  return (
    <details className="rounded border border-slate-200 p-2">
      <summary className="cursor-pointer">Saved camera position and target</summary>
      {(['position', 'target'] as const).map(key => {
        const [x, height, y] = view[key];
        return <RoomPointFields key={key} label={key === 'position' ? 'Camera' : 'Target'}
          point={{ x: x * 1000, y: y * 1000, z: height * 1000 }} constrainHeight={false} unitInLabel disabled={disabled}
          validate={point => {
            const other = key === 'position' ? view.target : view.position;
            if (Math.hypot(point.x / 1000 - other[0], point.z / 1000 - other[1], point.y / 1000 - other[2]) < .0001) {
              return 'Camera and target need different positions.';
            }
          }}
          onChange={point => {
            useDesignStore.getState().updateCameraBookmark(view.id, { [key]: [point.x / 1000, point.z / 1000, point.y / 1000] });
          }} />;
      })}
    </details>
  );
}

type TimeOfDay = 'dawn' | 'noon' | 'dusk' | 'night';
const TIME_OF_DAY_OPTIONS: { id: TimeOfDay; label: string }[] = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'noon', label: 'Noon' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' },
];
const ENVIRONMENTS = [
  ['', 'Project lighting'], ['park.hdr', 'Park daylight'], ['city.hdr', 'City daylight'],
  ['courtyard.hdr', 'Residential courtyard'], ['suburban-garden.hdr', 'Suburban garden'],
  ['dawn.hdr', 'Dawn sky'], ['sunset.hdr', 'Sunset sky'], ['night.hdr', 'Night sky'],
  ['city-night.hdr', 'City skyline at night'],
] as const;
const NATIVE_EXPOSURE_DEFAULT: Record<TimeOfDay, number> = { dawn: -.5, noon: 0, dusk: -.3, night: -1 };
const NATIVE_SKY_STRENGTH: Record<TimeOfDay, number> = { dawn: .4, noon: 1, dusk: .5, night: .035 };
const DEFAULT_CUSTOM_SUN = { azimuthDeg: 180, elevationDeg: 25, strength: 4.6 };
const CITY_NIGHT_SKY_STRENGTH = .006;
const NIGHT_BACKDROP_EXPOSURE = -4.83; // Approximately the native night sky's 0.035 strength, in EV.
const BACKDROPS = [
  ['', 'Use lighting environment'], ['park.hdr', 'Park'], ['city.hdr', 'City'], ['courtyard.hdr', 'Residential courtyard'],
  ['suburban-garden.hdr', 'Suburban garden'], ['night.hdr', 'Night sky'],
  ['city-night.hdr', 'City skyline at night'],
] as const;
type Backdrop = (typeof BACKDROPS)[number][0];
const HIGH_DETAIL_BACKDROPS = new Set<Backdrop>(['city-night.hdr', 'courtyard.hdr', 'suburban-garden.hdr']);

type RenderPreset = {
  id: string;
  label: string;
  timeOfDay: TimeOfDay;
  exposure: number;
  engine?: RenderEngineId;
  autoExposure?: boolean;
  tone?: NonNullable<RenderLightingInput['tone']>;
  backdropHdri?: RenderLightingInput['backdropHdri'];
  backdropExposure?: number;
  highlightGlow?: number;
  daylightPhotograph?: boolean;
  physicalWindowLight?: boolean;
  cyclesDetail?: boolean;
  interiorProfile?: RenderLightingInput['interiorProfile'];
  environment?: string;
  hdriStrength?: number;
  sunSource?: 'project' | 'diffuse';
  sunDiameterDeg?: number;
  whiteBalanceKelvin?: number;
  whiteBalanceTint?: number;
};

const RENDER_PRESETS: RenderPreset[] = [
  { id: 'daylight-photograph', label: 'Daylight photograph', timeOfDay: 'noon', exposure: 0.6, engine: 'cycles-gpu', daylightPhotograph: true },
  { id: 'window-daylight', label: 'Window daylight', timeOfDay: 'noon', exposure: .45, engine: 'cycles-gpu',
    daylightPhotograph: true, physicalWindowLight: true, tone: 'balanced', whiteBalanceKelvin: 6500,
    environment: 'park.hdr', backdropHdri: 'park.hdr', backdropExposure: -3.5 },
  { id: 'client-presentation', label: 'Client Presentation', engine: CLIENT_PRESENTATION_RENDER.engine, ...CLIENT_PRESENTATION_RENDER.lighting },
  { id: 'interior-day', label: 'Interior Day', timeOfDay: 'noon', exposure: 0 },
  { id: 'kitchen-showcase', label: 'Kitchen Showcase', timeOfDay: 'noon', exposure: 1.5, engine: 'cycles-gpu',
    environment: 'courtyard.hdr', hdriStrength: 1.2, backdropHdri: 'courtyard.hdr', backdropExposure: 1.5,
    physicalWindowLight: true, cyclesDetail: true, tone: 'balanced',
    sunSource: 'project', sunDiameterDeg: 3, whiteBalanceKelvin: 5000, whiteBalanceTint: 0 },
  { id: 'evening-mood', label: 'Evening Mood', timeOfDay: 'dusk', exposure: -0.2 },
  { id: 'night-interior', label: 'Night Interior', timeOfDay: 'night', exposure: 0, autoExposure: true, engine: 'cycles-gpu', highlightGlow: 25 },
];

const METERED_DAYLIGHT: RenderLightingInput = {
  timeOfDay: 'noon', exposure: 0, tone: 'balanced', fixtureOutputPercent: 100,
  hdri: 'courtyard.hdr', backdropHdri: 'courtyard.hdr', backdropExposure: 3,
  physicalWindowLight: true, balanceDaylight: true, meterWhiteBalance: true,
  autoExposure: true, independentBackdropExposure: true, backdropReflections: true,
};

const STATUS_TONE: Record<string, string> = {
  queued: 'text-amber-600 bg-amber-50',
  running: 'text-blue-600 bg-blue-50',
  done: 'text-emerald-700 bg-emerald-50',
  failed: 'text-red-700 bg-red-50',
};

const EMPTY_TOURS: DesignTour[] = [];
const EMPTY_CAMERA_BOOKMARKS: CameraBookmark[] = [];

function sunColorForPicker(color?: string) {
  const hex = color?.replace(/^#+/, '').slice(0, 6);
  if (hex && /^[\da-f]{6}$/i.test(hex)) return '#' + hex;
  if (hex && /^[\da-f]{3}$/i.test(hex)) return '#' + [...hex].map(channel => channel.repeat(2)).join('');
  return '#ffffff';
}

function RenderGroup({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <details className="group/setting border-t border-slate-200">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded px-1 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-blue-600">
        {title}
        <ChevronDownIcon aria-hidden="true" className="size-3.5 shrink-0 group-open/setting:rotate-180" />
      </summary>
      <div className="space-y-2 px-1 pb-3">{children}</div>
    </details>
  );
}

export function RenderPanel({ designId, inTray = false, lightingTab = false }: Props) {
  const [standaloneLighting, setStandaloneLighting] = useState(false);
  const lightingMode = inTray ? lightingTab : standaloneLighting;
  const isMobile = useMobileLayout();
  const [fixturePick, setFixturePick] = useState('');
  const credits = useRenderCredits();
  const workerHealth = useRenderWorkerHealth();
  const jobs = useRenderJobs(designId);
  const enqueue = useEnqueueRender();
  const captureSnapshot = useSavedDesignSnapshot();
  const retryJob = useRetryRenderJob();
  const refineJob = useRefineRenderJob();
  const acceptRefine = useAcceptRenderRefine();
  const bakeAll = useEnqueueBakeAll(designId);
  const activeRoom = useDesignStore(s => s.state.rooms.find(room => room.id === s.selectedRoomId) ?? s.state.rooms[0]);
  const floorRooms = useDesignStore(s => s.state.rooms);
  const refrigeratorClashes = activeRoom?.decor?.filter(item => refrigeratorWorktopConflicts(activeRoom, item).length) ?? [];
  const misalignedWorktops = useMemo(() => renderWorktopClearances(activeRoom), [activeRoom]);
  const misalignedAccessories = useMemo(() => renderAccessoryClearances(activeRoom), [activeRoom]);
  const updateWorktop = useDesignStore(s => s.updateWorktop);
  const workflowLocked = useDesignStore(s => s.workflowLocked);
  const [savingRoomLighting, setSavingRoomLighting] = useState(false);
  const bookmarks = useDesignStore(s => s.state.cameraBookmarks) ?? EMPTY_CAMERA_BOOKMARKS;
  const tours = useDesignStore((s) => s.state.tours) ?? EMPTY_TOURS;
  const createTourShare = useCreateShareToken();
  const requestZoomExtents = useWorkspaceStore((s) => s.requestZoomExtents);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const setRenderSlideshowOpen = useWorkspaceStore((s) => s.setRenderSlideshowOpen);
  const renderSceneCount = useDesignStore(
    (s) => (s.state.cameraBookmarks ?? []).filter((b) => b.renderCompareUrl).length
  );
  const [clientRenderBusy, setClientRenderBusy] = useState(false);
  const [aiRenderBusy, setAiRenderBusy] = useState(false);
  const [compareStill, setCompareStill] = useState<{ shot: RenderJob; alternatives?: RenderJob[] }>();
  const [recoveryTargets, setRecoveryTargets] = useState<Record<string, number | undefined>>({});
  const [tourQr, setTourQr] = useState<{ tourId: string; token: ShareToken; svg: string } | null>(null);

  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [exposure, setExposure] = useState(0);
  const [whiteBalanceKelvin, setWhiteBalanceKelvin] = useState<number>();
  const [whiteBalanceTint, setWhiteBalanceTint] = useState(10);
  const [fixtureWarmthPercent, setFixtureWarmthPercent] = useState(15);
  const [meterWhiteBalance, setMeterWhiteBalance] = useState(false);
  const [whiteBalanceCorrectionPercent, setWhiteBalanceCorrectionPercent] = useState(75);
  const [tone, setTone] = useState<NonNullable<RenderLightingInput['tone']>>('crisp');
  const [dayFixtureOutput, setDayFixtureOutput] = useState(100);
  const [fixtureBalances, setFixtureBalances] = useState<Record<string, Record<string, number>>>({});
  const [nightFixtureOutput, setNightFixtureOutput] = useState(100);
  const fixtureOutputPercent = timeOfDay === 'night' ? nightFixtureOutput : dayFixtureOutput;
  const setFixtureOutputPercent = timeOfDay === 'night' ? setNightFixtureOutput : setDayFixtureOutput;
  const [environment, setEnvironment] = useState('');
  const [environmentRotation, setEnvironmentRotation] = useState(0);
  const [skyColorPercent, setSkyColorPercent] = useState(100);
  const [removeSkySun, setRemoveSkySun] = useState(false);
  const [hdriStrength, setHdriStrength] = useState<number>();
  const [backdrop, setBackdrop] = useState<Backdrop>('');
  const [highDetailBackdrop, setHighDetailBackdrop] = useState(false);
  const [backdropExposure, setBackdropExposure] = useState(0);
  const [backdropReflectionExposure, setBackdropReflectionExposure] = useState<number>();
  const [backdropColorPercent, setBackdropColorPercent] = useState(100);
  const [backdropHighlightMode, setBackdropHighlightMode] = useState<'exposure' | 'rolloff'>('exposure');
  const [independentBackdropExposure, setIndependentBackdropExposure] = useState(false);
  const [protectBackdropHighlights, setProtectBackdropHighlights] = useState(false);
  const [backdropReflections, setBackdropReflections] = useState(false);
  const [backdropRotation, setBackdropRotation] = useState(0);
  const [backdropElevation, setBackdropElevation] = useState(0);
  const [highlightGlow, setHighlightGlow] = useState(0);

  const [presentationFill, setPresentationFill] = useState(false);
  const [presentationFillPercent, setPresentationFillPercent] = useState(100);
  const [softbox, setSoftbox] = useState<RenderLightingInput['softbox']>();
  const [physicalWindowLight, setPhysicalWindowLight] = useState(false);
  const [balanceDaylight, setBalanceDaylight] = useState(false);
  const [balanceDaylightPreserveSky, setBalanceDaylightPreserveSky] = useState(false);
  const [daylightFixtureSharePercent, setDaylightFixtureSharePercent] = useState(45);
  const [autoExposure, setAutoExposure] = useState(false);
  const [nightHighlightRolloff, setNightHighlightRolloff] = useState<boolean>();
  const [daylightHighlightRolloff, setDaylightHighlightRolloff] = useState(false);
  const [daylightHighlightRolloffPercent, setDaylightHighlightRolloffPercent] = useState(50);
  const [daylightWideShoulder, setDaylightWideShoulder] = useState(false);
  const previousExposure = useRef<{ manual?: number; compensation?: number }>({});
  const softboxPowerSource = useRef<SoftboxPowerSource>({});
  const [sunSource, setSunSource] = useState<'project' | 'custom' | 'diffuse'>('project');
  const [sunDiameterDeg, setSunDiameterDeg] = useState(.53);
  const [projectSunOutputPercent, setProjectSunOutputPercent] = useState(100);
  const [customSun, setCustomSun] = useState<NonNullable<RenderLightingInput['sun']>>(DEFAULT_CUSTOM_SUN);
  const [stillCamera, setStillCamera] = useState('viewport');
  const [keepVerticals, setKeepVerticals] = useState(true);
  const [stillFormat, setStillFormat] = useState<StillFormat>('landscape');
  const [aperture, setAperture] = useState(0);
  const [focusDistance, setFocusDistance] = useState('');
  const [foregroundClip, setForegroundClip] = useState('');
  const [framingPreview, setFramingPreview] = useState<{
    url: string; camera: BlenderCamera; room: typeof activeRoom; mode: string; verticals: boolean; format: StillFormat; view?: CameraBookmark;
    backdrop: Backdrop; backdropExposure: number; backdropRotation: number; backdropElevation: number;
  }>();
  const [framingBusy, setFramingBusy] = useState(false);
  const aimPickerRef = useRef<HTMLButtonElement>(null);
  const [pickSunWindow, setPickSunWindow] = useState<string>();
  const [pickHighlight, setPickHighlight] = useState(false);
  const [pickFocus, setPickFocus] = useState(false);
  const [highlightDistanceMm, setHighlightDistanceMm] = useState(1000);
  const focusAimPicker = useRef(false);
  useEffect(() => {
    if (framingPreview && focusAimPicker.current && aimPickerRef.current) {
      aimPickerRef.current.focus();
      focusAimPicker.current = false;
    }
  }, [framingPreview]);
  useEffect(() => {
    if (pickFocus) aimPickerRef.current?.focus();
  }, [pickFocus]);
  const [renderDestination, setRenderDestination] = useState<'server' | 'local'>('server');
  const [workerCode, setWorkerCode] = useState(() => sessionStorage.getItem('lamna-local-worker-code') ?? '');
  const [localHealth, setLocalHealth] = useState<LocalRenderHealth>();
  const [checkingLocal, setCheckingLocal] = useState(false);
  const [checkingResult, setCheckingResult] = useState(false);
  const usingLocal = renderDestination === 'local';
  const connectLocalWorker = async () => {
    setCheckingLocal(true);
    setLocalHealth(undefined);
    try {
      setLocalHealth(await checkLocalRenderWorker(workerCode));
      sessionStorage.setItem('lamna-local-worker-code', workerCode.trim());
    } catch (error) {
      toast.error(formatUserFacingError(error, 'Could not connect the local worker'));
    } finally {
      setCheckingLocal(false);
    }
  };
  const [engineChoice, setEngine] = useState<RenderEngineId>();
  const health = workerHealth.data;
  const serverCyclesEngine: RenderEngineId = health?.cyclesDevice === 'gpu' || health?.cyclesDevice === 'mixed' ? 'cycles-gpu' : 'cycles-cpu';
  const preferredCyclesEngine = usingLocal ? (localHealth?.cyclesDevice === 'gpu' ? 'cycles-gpu' : 'cycles-cpu') : serverCyclesEngine;
  const selectedEngine = engineChoice ?? (usingLocal || health?.photorealReady ? preferredCyclesEngine : 'eevee');
  const engine = usingLocal && selectedEngine !== 'eevee' ? preferredCyclesEngine : selectedEngine;
  const [cyclesQuality, setCyclesQuality] = useState<'standard' | 'detailed' | 'proof'>('standard');
  const [refractedShadows, setRefractedShadows] = useState<boolean>();
  const [keepBlend, setKeepBlend] = useState(false);
  const [keepSceneLinear, setKeepSceneLinear] = useState(false);
  const canKeepBlend = !usingLocal && engine !== 'eevee' && (cyclesQuality === 'proof' || cyclesQuality === 'detailed');
  const [photographicProfile, setPhotographicProfile] = useState(false);
  const cyclesDetail = cyclesQuality === 'detailed';
  const [eeveeIndirect, setEeveeIndirect] = useState(true);
  const [panoRes, setPanoRes] = useState<'4k' | '6k' | '8k'>('4k');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [useProjectMaterials, setUseProjectMaterials] = useState(true);
  const [stylePrompt, setStylePrompt] = useState('');
  const [referenceImageDataUrl, setReferenceImageDataUrl] = useState<string | null>(null);
  const savedViews = bookmarks.filter(view => !view.roomId || view.roomId === activeRoom?.id);
  const hasUploadedIes = activeRoom?.lights?.some(fixture => !fixture.hidden && fixture.on !== false
    && fixture.iesUrl?.startsWith('data:')) || activeRoom?.decor?.some(item =>
      item.lamp?.on && item.lamp.iesUrl?.startsWith('data:'));
  const savedView = savedViews.find(view => `saved:${view.id}` === stillCamera);
  const detailCabinets = (activeRoom?.modules ?? []).filter(module => !module.hidden && !module.excludedFromProduction && module.type !== 'massing');
  const detailCabinet = detailCabinets.find(module => `detail:${module.id}` === stillCamera);
  const unitNumbers = activeRoom && detailCabinets.length ? drawingUnitNumbers(activeRoom) : undefined;
  const cameraMode = (stillCamera.startsWith('saved:') && !savedView) || (stillCamera.startsWith('detail:') && !detailCabinet)
    ? 'viewport' : stillCamera;
  const fixtureBalanceKey = (time: TimeOfDay) => `${activeRoom?.id ?? ''}:${time === 'night' ? 'night' : 'day'}`;
  const balanceKey = fixtureBalanceKey(timeOfDay);
  const automaticDownlights = useMemo(() =>
    activeRoom ? resolveCeilingDownlights(activeRoom).generated : [], [activeRoom]);
  const roomFixtures = [...(activeRoom?.lights ?? []), ...automaticDownlights]
    .filter(fixture => !fixture.hidden && fixture.on !== false);
  const furnitureLamps = (activeRoom?.decor ?? []).filter(item => furnitureLampSettings(item)?.on);
  const diningTables = timeOfDay === 'night' ? (activeRoom?.decor ?? []).filter(item =>
    placedFurnitureModel(item)?.decorKind === 'dining') : [];
  const fillFurniture = (activeRoom?.decor ?? []).filter(supportsFurnitureFill);
  const adjustableFixtures = [
    ...roomFixtures.map((fixture, index) => ({ id: fixture.id, label: renderFixtureName(fixture, index) })),
    ...furnitureLamps.map((item, index) => ({ id: item.id, label: (placedFurnitureModel(item)?.name ?? 'Lamp') + ' · ' + (index + 1) })),
  ];
  const passage = useMemo(() => {
    if (!activeRoom || engine === 'eevee') return;
    const doors = activeRoom.doors?.filter(door => !door.hidden && door.renderPassage) ?? [];
    if (doors.length === 1) return resolveRenderPassage(activeRoom, doors[0]!, floorRooms);
  }, [activeRoom, engine, floorRooms]);
  const connectedRoom = floorRooms.find(room => room.id === passage?.adjacentRoomId);
  const connectedFixtures = useMemo(() => connectedRoom ? [
    ...[...(connectedRoom.lights ?? []), ...resolveCeilingDownlights(connectedRoom).generated]
      .filter(fixture => !fixture.hidden && fixture.on !== false)
      .map((fixture, index) => ({ id: fixture.id, label: renderFixtureName(fixture, index) })),
    ...(connectedRoom.decor ?? []).filter(item => furnitureLampSettings(item)?.on)
      .map((item, index) => ({ id: item.id, label: (placedFurnitureModel(item)?.name ?? 'Lamp') + ' · ' + (index + 1) })),
  ] : [], [connectedRoom]);
  const connectedBalanceKey = balanceKey + ':connected';
  const connectedFixtureOutputOverrides = Object.fromEntries(connectedFixtures.flatMap(fixture => {
    const output = fixtureBalances[connectedBalanceKey]?.[fixture.id];
    return output !== undefined && output !== 100 ? [[fixture.id, output]] : [];
  }));
  const hasConnectedFixtureBalance = Object.keys(connectedFixtureOutputOverrides).length > 0;
  const fixtureOutputOverrides = Object.fromEntries(adjustableFixtures.flatMap(fixture => {
    const output = fixtureBalances[balanceKey]?.[fixture.id];
    return output !== undefined && output !== 100 ? [[fixture.id, output]] : [];
  }));
  const hasFixtureBalance = Object.keys(fixtureOutputOverrides).length > 0;
  const hasRoomLighting = roomFixtures.some(fixture => fixtureOutputOverrides[fixture.id] !== 0 &&
    [0, 1, 2].some(head => architecturalHeadOutput(fixture, head) > 0)) ||
    furnitureLamps.some(item => fixtureOutputOverrides[item.id] !== 0) ||
    (activeRoom?.falseCeiling?.enabled && (activeRoom.falseCeiling.coveHeightMm ?? 0) > 0);

  const stillPrice = (kind: 'still_hd' | 'still_fhd' | 'still_4k', renderEngine: RenderEngineId) => {
    const price = credits.data?.pricing;
    if (kind === 'still_hd') return price?.stillHdByEngine?.[renderEngine] ?? price?.stillHd;
    if (kind === 'still_fhd') return price?.stillFhdByEngine?.[renderEngine] ?? price?.stillFhd;
    return price?.still[renderEngine];
  };
  const stillCost = usingLocal ? 0 : stillPrice('still_4k', engine);
  const stillHdCost = usingLocal ? 0 : stillPrice('still_hd', engine);
  const stillFhdCost = usingLocal ? 0 : stillPrice('still_fhd', engine);
  const panoCost = credits.data?.pricing?.pano[panoRes][usingLocal ? serverCyclesEngine : engine];
  const aiViewportCost = credits.data?.pricing?.aiViewport;
  const balance = credits.data?.balance;
  const fmtCr = (n?: number) => n === undefined ? 'price unavailable' : n === 0 ? 'free' : `${n} cr`;
  const canAfford = (cost?: number) => balance !== undefined && cost !== undefined && balance >= cost;
  const localReady = !!localHealth && !localHealth.busy;
  const canAffordStill = usingLocal ? localReady : canAfford(stillCost);
  const canAffordHd = usingLocal ? localReady : canAfford(stillHdCost);
  const canAffordFhd = usingLocal ? localReady : canAfford(stillFhdCost);
  const canAffordPano = canAfford(panoCost);
  const canAffordAiViewport = canAfford(aiViewportCost);

  const sunForRender = (time: TimeOfDay): RenderLightingInput['sun'] => {
    if (time === 'night' || sunSource === 'project') return undefined;
    return sunSource === 'custom' ? customSun : { ...customSun, strength: 0 };
  };
  const sunWindows = timeOfDay !== 'night' && sunSource === 'custom' && activeRoom
    ? (activeRoom.windows ?? []).flatMap((window, index) => {
      const aim = sunThroughWindow(activeRoom, window.id);
      return aim ? [{ id: window.id, label: 'Window ' + (index + 1), aim }] : [];
    }) : [];
  const sunFacesAwayFromWindows = customSun.strength > 0 && customSun.elevationDeg > 0 &&
    sunWindows.length > 0 && sunWindows.every(({ aim }) =>
      Math.cos((customSun.azimuthDeg - aim.azimuthDeg) * Math.PI / 180) < -.02);
  const previewBackdropExposure = backdropExposure + (!independentBackdropExposure && !autoExposure ? exposure : 0);
  const useCitySky = environment === 'city-night.hdr';
  const renderSettings = {
    engine,
    sunSource,
    lighting: { timeOfDay, exposure, whiteBalanceKelvin, tone, eeveeIndirect,
      whiteBalanceTint: whiteBalanceKelvin === undefined ? undefined : whiteBalanceTint,
      ...(timeOfDay === 'night' && whiteBalanceKelvin === undefined && !meterWhiteBalance &&
        fixtureWarmthPercent !== 15 && { fixtureWarmthPercent }),
      ...(meterWhiteBalance && engine !== 'eevee' && whiteBalanceKelvin === undefined && {
        meterWhiteBalance: true,
        ...(whiteBalanceCorrectionPercent !== 75 && { whiteBalanceCorrectionPercent }),
      }),
      fixtureOutputPercent, presentationFill,
      hdriStrength: hdriStrength ?? (useCitySky ? CITY_NIGHT_SKY_STRENGTH : undefined),
      ...(environmentRotation !== 0 && { environmentRotationDeg: environmentRotation }),
      ...(environment && engine !== 'eevee' && skyColorPercent < 100 && { skyColorPercent }),
      ...(environment && engine !== 'eevee' && removeSkySun && { removeSkySun }),
      ...(presentationFill && presentationFillPercent !== 100 && { presentationFillPercent }),
      ...(presentationFill && softbox && { softbox }),
      ...(timeOfDay !== 'night' && physicalWindowLight && { physicalWindowLight }),
      ...(balanceDaylight && timeOfDay !== 'night' && physicalWindowLight && environment && backdrop && engine !== 'eevee' && {
        balanceDaylight: true,
        ...(balanceDaylightPreserveSky && { balanceDaylightPreserveSky: true }),
        ...(daylightFixtureSharePercent !== 45 && { daylightFixtureSharePercent }),
      }),
      ...(autoExposure && { autoExposure }),
      ...(timeOfDay === 'night' && nightHighlightRolloff !== undefined && { nightHighlightRolloff }),
      ...(timeOfDay !== 'night' && daylightHighlightRolloff && {
        daylightHighlightRolloff,
        ...(daylightHighlightRolloffPercent !== 50 && { daylightHighlightRolloffPercent }),
        ...(daylightWideShoulder && { daylightWideShoulder }),
      }),
      ...(hasFixtureBalance && { fixtureOutputOverrides }),
      ...(hasConnectedFixtureBalance && { connectedFixtureOutputOverrides }),
      ...(backdrop && { backdropHdri: backdrop, backdropExposure, ...(backdropRotation && { backdropRotationDeg: backdropRotation }),
        ...(HIGH_DETAIL_BACKDROPS.has(backdrop) && highDetailBackdrop && { highDetailBackdrop: true as const }),
        ...(backdropColorPercent < 100 && { backdropColorPercent }),
        ...(backdropElevation && { backdropElevationDeg: backdropElevation }),
        ...(independentBackdropExposure && { independentBackdropExposure }),
        ...(protectBackdropHighlights && engine !== 'eevee' && timeOfDay !== 'night' && {
          protectBackdropHighlights,
          ...((independentBackdropExposure || backdropHighlightMode === 'rolloff') && { backdropHighlightMode: 'rolloff' as const }),
        }),
        ...(backdropReflections && {
          backdropReflections: true,
          ...(backdropReflectionExposure !== undefined && { backdropReflectionExposure }),
        }) }),
      ...(highlightGlow > 0 && { highlightGlow }),
      ...(timeOfDay !== 'night' && sunSource !== 'diffuse' && sunDiameterDeg !== .53 && { sunDiameterDeg }),
      ...(timeOfDay !== 'night' && sunSource === 'project' && projectSunOutputPercent !== 100 && { projectSunOutputPercent }),
      ...(engine !== 'eevee' && cyclesDetail && { cyclesDetail }),
      ...(engine !== 'eevee' && refractedShadows !== undefined && { refractedShadows }),
      ...(engine !== 'eevee' && cyclesQuality === 'proof' && { cyclesProof: true }),
      ...(engine !== 'eevee' && photographicProfile && { interiorProfile: 'photographic-v1' as const }),
      // An explicitly neutral night sky differs from the legacy night HDRI default.
      sun: sunForRender(timeOfDay), ...((environment || timeOfDay === 'night') && { hdri: environment }) },
    useProjectMaterials,
    ...(stylePrompt.trim() ? { stylePrompt: stylePrompt.trim() } : {}),
    ...(referenceImageDataUrl ? { referenceImageDataUrl } : {}),
  };
  const refractedShadowsControl = engine !== 'eevee' && (
    <label className="mt-2 flex items-start gap-2 text-[11px] text-slate-600">
      <input type="checkbox" aria-label="Refracted glass shadows" checked={refractedShadows ?? false}
        onChange={event => setRefractedShadows(event.target.checked)} />
      <span>Refracted glass shadows <span className="text-slate-500">(can take longer)</span></span>
    </label>
  );
  const stillFocus = aperture > 0 ? {
    apertureFStop: aperture,
    ...(focusDistance && { distanceM: Number(focusDistance) }),
  } : undefined;
  const distanceM = stillFocus?.distanceM;
  const invalidFocus = distanceM != null && (!Number.isFinite(distanceM) || distanceM < .25 || distanceM > 50);
  const nearClipM = foregroundClip ? Number(foregroundClip) : undefined;
  const invalidClip = nearClipM !== undefined && !RenderNearClipSchema.safeParse(nearClipM).success;
  const clipError = 'Enter a foreground clip between 0.05 and 15 m, or leave it blank for the standard view.';
  const buildPayload = (kind: 'still_hd' | 'still_fhd' | 'still_4k' | 'panorama_360') => ({
    designId,
    roomId: useDesignStore.getState().selectedRoomId ?? undefined,
    kind,
    ...renderSettings,
    ...(kind !== 'panorama_360' && usingLocal && { localWorkerCode: workerCode }),
    ...(kind === 'panorama_360' && usingLocal && { engine: serverCyclesEngine }),
    ...(kind !== 'panorama_360' && canKeepBlend && keepBlend && {
      keepBlend: true,
      ...(keepSceneLinear && { keepSceneLinear: true }),
    }),
    ...(kind === 'panorama_360' ? { panoResolution: panoRes } : { stillFormat, stillFocus, nearClipM }),
    ...(kind !== 'panorama_360'
      ? (() => {
          if (savedView) return { cameraBookmark: { id: savedView.id, keepVerticals } };
          const { state, selectedRoomId } = useDesignStore.getState();
          const selected = state.rooms.find(r => r.id === selectedRoomId) ?? state.rooms[0];
          const room = selected && productionRoom(selected);
          const aspect = stillAspect(stillFormat);
          if (detailCabinet) {
            const camera = room && cabinetDetailView(room, detailCabinet.id, aspect);
            if (!camera) throw new Error('There is no clear camera position in front of this cabinet. Try a different still format or use the current designer view.');
            return { camera: { ...camera, keepVerticals } };
          }
          const camera = cameraMode !== 'viewport' && room && (
            cameraMode === 'lighting' ? furnishedLightingView(room, aspect)
              : furnishedRoomView(room, aspect, cameraMode === 'photo'));
          if (camera) return { camera: { ...camera, ...(keepVerticals && { keepVerticals: true }) } };
          const pose = getPreviewCameraPoseOrNull();
          return pose ? { camera: { ...viewportPoseToBlenderCamera(pose), ...(keepVerticals && { keepVerticals: true }) } } : {};
        })()
      : {}),
  });

  const onEnqueue = async (kind: 'still_hd' | 'still_fhd' | 'still_4k' | 'panorama_360') => {
    if (kind !== 'panorama_360' && invalidClip) {
      toast.error(clipError);
      return;
    }
    if (kind !== 'panorama_360' && invalidFocus) {
      toast.error('Enter a focus distance between 0.25 and 50 m, or leave it blank for automatic focus.');
      return;
    }
    try {
      const source = softboxPowerSource.current;
      const result = await enqueue.mutateAsync(buildPayload(kind));
      if (kind !== 'panorama_360' && presentationFill && softbox && source === softboxPowerSource.current)
        softboxPowerSource.current = { jobId: result.id, watts: softbox.fixedPowerW };
      toast.success(result.payload?.destination === 'local' ? 'Local render saved to this project' : 'Render queued');
    } catch (error) {
      toast.error(formatUserFacingError(error, 'Failed to enqueue render'));
    }
  };

  const renderSavedShot = async (job: RenderJob, options: {
    engine?: RenderEngineId; recoverMissingSwatches?: boolean; finalizeLightingProof?: boolean; captureArtifacts?: boolean;
  } = {}) => {
    const source = job.payload;
    if (!source?.roomId || !source.camera || job.kind === 'ai_viewport' || job.kind === 'panorama_360') return;
    try {
      await enqueue.mutateAsync({
        designId,
        kind: job.kind,
        sourceStillId: job.id,
        ...(usingLocal && !options.captureArtifacts && { localWorkerCode: workerCode }),
        ...(options.engine && { engine: options.engine, useSourceRevision: true }),
        ...(options.finalizeLightingProof && { finalizeLightingProof: true, useSourceRevision: true,
          ...(options.captureArtifacts && { keepBlend: true, keepSceneLinear: true }) }),
        ...(options.recoverMissingSwatches && { recoverMissingSwatches: true, recoverSwatchId: recoveryTargets[job.id], useSourceRevision: true }),
      });
      toast.success(usingLocal && !options.captureArtifacts ? 'Local render saved to this project' : options.finalizeLightingProof ? 'High Detail queued from the original proof' :
        options.recoverMissingSwatches ? 'Selected photos recovered. Original shot queued.' :
        options.engine ? 'Original shot queued in Cycles' : 'Same shot queued for the latest design revision');
    } catch (error) {
      toast.error(formatUserFacingError(error, 'Could not queue the saved shot'));
    }
  };

  const applyLighting = useCallback((lighting: RenderLightingInput, selectedEngine: RenderEngineId | undefined, roomId: string, source?: 'project' | 'custom' | 'diffuse') => {
    const time = lighting.timeOfDay ?? 'noon';
    setActivePresetId(null);
    setTimeOfDay(time);
    setEngine(selectedEngine);
    setCyclesQuality(lighting.cyclesDetail ? 'detailed' : lighting.cyclesProof ? 'proof' : 'standard');
    setRefractedShadows(lighting.refractedShadows);
    setPhotographicProfile(lighting.interiorProfile === 'photographic-v1');
    setEnvironment(lighting.hdri ?? (time === 'night' ? 'night.hdr' : ''));
    setHdriStrength(lighting.hdriStrength);
    setEnvironmentRotation(lighting.environmentRotationDeg ?? 0);
    setSkyColorPercent(lighting.skyColorPercent ?? 100);
    setRemoveSkySun(lighting.removeSkySun ?? false);
    setBackdrop(lighting.backdropHdri ?? '');
    setHighDetailBackdrop(lighting.highDetailBackdrop === true);
    setBackdropExposure(lighting.backdropExposure ?? 0);
    setBackdropReflectionExposure(lighting.backdropReflectionExposure);
    setBackdropColorPercent(lighting.backdropColorPercent ?? 100);
    setBackdropHighlightMode(lighting.backdropHighlightMode ?? 'exposure');
    setIndependentBackdropExposure(lighting.independentBackdropExposure ?? false);
    setProtectBackdropHighlights(lighting.protectBackdropHighlights ?? false);
    setBackdropReflections(lighting.backdropReflections ?? false);
    setBackdropRotation(lighting.backdropRotationDeg ?? 0);
    setBackdropElevation(lighting.backdropElevationDeg ?? 0);
    setHighlightGlow(lighting.highlightGlow ?? 0);
    setPresentationFill(lighting.presentationFill ?? false);
    setPresentationFillPercent(lighting.presentationFillPercent ?? 100);
    setSoftbox(lighting.softbox);
    softboxPowerSource.current = { watts: lighting.softbox?.fixedPowerW };
    setPickSunWindow(undefined);
    setPickHighlight(false);
    setPhysicalWindowLight(lighting.physicalWindowLight ?? false);
    setBalanceDaylight(lighting.balanceDaylight ?? false);
    setBalanceDaylightPreserveSky(lighting.balanceDaylightPreserveSky ?? false);
    setDaylightFixtureSharePercent(lighting.daylightFixtureSharePercent ?? 45);
    previousExposure.current = {};
    setAutoExposure(lighting.autoExposure ?? false);
    setNightHighlightRolloff(lighting.nightHighlightRolloff);
    setDaylightHighlightRolloff(lighting.daylightHighlightRolloff ?? false);
    setDaylightHighlightRolloffPercent(lighting.daylightHighlightRolloffPercent ?? 50);
    setDaylightWideShoulder(lighting.daylightWideShoulder ?? false);
    setExposure(lighting.exposure ?? NATIVE_EXPOSURE_DEFAULT[time]);
    setWhiteBalanceKelvin(lighting.whiteBalanceKelvin);
    setWhiteBalanceTint(lighting.whiteBalanceTint ?? 10);
    setFixtureWarmthPercent(lighting.fixtureWarmthPercent ?? 15);
    setMeterWhiteBalance(lighting.meterWhiteBalance ?? false);
    setWhiteBalanceCorrectionPercent(lighting.whiteBalanceCorrectionPercent ?? 75);
    setTone(lighting.tone ?? 'crisp');
    setEeveeIndirect(lighting.eeveeIndirect ?? true);
    (time === 'night' ? setNightFixtureOutput : setDayFixtureOutput)(lighting.fixtureOutputPercent ?? 100);
    const fixtureKey = roomId + ':' + (time === 'night' ? 'night' : 'day');
    setFixtureBalances(prev => ({ ...prev, [fixtureKey]: lighting.fixtureOutputOverrides ?? {},
      [fixtureKey + ':connected']: lighting.connectedFixtureOutputOverrides ?? {} }));
    const sun = lighting.sun;
    setSunDiameterDeg(lighting.sunDiameterDeg ?? .53);
    setProjectSunOutputPercent(lighting.projectSunOutputPercent ?? 100);
    // An explicit sun reached the native renderer in older saves even when
    // the editor's source field said project. Keep that light on reopen.
    const savedSunSource = sun ? (sun.strength === 0 ? 'diffuse' : 'custom') : 'project';
    setSunSource(source && source !== 'project' ? source : savedSunSource);
    setCustomSun(sun ?? DEFAULT_CUSTOM_SUN);
  }, []);

  const applyRoomSetup = useCallback((setup: RoomRenderSetup, roomId: string) => {
    applyLighting(setup.lighting, setup.engine, roomId, setup.sunSource);
    setAperture(setup.stillFocus?.apertureFStop ?? 0);
    setPickFocus(false);
    setFocusDistance(setup.stillFocus?.distanceM?.toString() ?? '');
    setStillCamera(setup.stillFraming?.camera ?? 'viewport');
    setStillFormat(setup.stillFraming?.format ?? 'landscape');
    setKeepVerticals(setup.stillFraming?.keepVerticals ?? true);
    setForegroundClip(setup.stillFraming?.nearClipM?.toString() ?? '');
  }, [applyLighting]);

  const loadedRoom = useRef<{ key: string; saved: boolean } | undefined>(undefined);
  const roomId = activeRoom?.id;
  const savedSetup = activeRoom?.renderSetup;
  const hasClearExteriorWindow = useMemo(() => {
    if (!activeRoom) return false;
    const room = productionRoom(activeRoom);
    return Boolean(closedRoomBoundary(room)) && (room.windows ?? []).some(window =>
      !window.hidden && window.glazing !== 'frosted' && room.walls.some(wall => wall.id === window.wallId && !wall.hidden));
  }, [activeRoom]);
  useEffect(() => {
    if (!roomId) return;
    const key = designId + '/' + roomId;
    const previous = loadedRoom.current;
    loadedRoom.current = { key, saved: Boolean(savedSetup) };
    if (previous?.key === key && (previous.saved || !savedSetup)) return;
    previousExposure.current = {};
    softboxPowerSource.current = {};
    if (savedSetup) applyRoomSetup(savedSetup, roomId);
    else {
      if (previous?.saved) applyLighting({}, undefined, roomId, 'project');
      setPhotographicProfile(false);
      setAperture(0);
      setFocusDistance('');
      setStillCamera('viewport');
      setStillFormat('landscape');
      setKeepVerticals(true);
      setForegroundClip('');
    }
  }, [applyLighting, applyRoomSetup, designId, roomId, savedSetup]);

  const saveRoomSetup = async (scope: 'all' | 'framing' | 'lighting' = 'all') => {
    const framingOnly = scope === 'framing';
    const lightingOnly = scope === 'lighting';
    if (!roomId || workflowLocked || savingRoomLighting) return;
    if (!lightingOnly && invalidClip) {
      toast.error(clipError);
      return;
    }
    if (!lightingOnly && invalidFocus) {
      toast.error('Enter a focus distance between 0.25 and 50 m, or leave it blank for automatic focus.');
      return;
    }
    setSavingRoomLighting(true);
    try {
      const camera = lightingOnly ? {
        stillFocus: savedSetup?.stillFocus, stillFraming: savedSetup?.stillFraming,
      } : {
        stillFocus, stillFraming: { camera: cameraMode, format: stillFormat, keepVerticals, nearClipM },
      };
      // A first lighting save must not reload the saved framing over an unsaved camera.
      if (lightingOnly) loadedRoom.current = { key: designId + '/' + roomId, saved: true };
      useDesignStore.getState().setRoomRenderSetup(roomId, {
        ...(framingOnly ? { engine: savedSetup?.engine ?? engine, sunSource: savedSetup?.sunSource ?? sunSource,
          lighting: savedSetup?.lighting ?? {} } : { engine: lightingOnly && savedSetup ? savedSetup.engine : engine, sunSource, lighting: {
          ...renderSettings.lighting,
          ...(lightingOnly && savedSetup && {
            cyclesProof: savedSetup.lighting.cyclesProof,
            cyclesDetail: savedSetup.lighting.cyclesDetail,
            interiorProfile: savedSetup.lighting.interiorProfile,
          }),
          // Store placement and output even when the room's presentation fill is switched off.
          ...(softbox && { softbox }),
          ...(presentationFillPercent !== 100 && { presentationFillPercent }),
        } }),
        ...camera,
      });
      await captureSnapshot(designId);
      toast.success(lightingOnly ? 'Room lighting saved' : framingOnly ? 'Room framing saved' : 'Room render settings saved');
    } catch (error) {
      toast.error(formatUserFacingError(error, 'Could not save room render settings'));
    } finally {
      setSavingRoomLighting(false);
    }
  };

  const applyJobLighting = (job: RenderJob) => {
    if (!job.payload?.lighting || !roomId) return;
    applyLighting(job.payload.lighting, job.payload.engine ?? 'eevee', roomId);
    softboxPowerSource.current = { jobId: job.id, watts: job.payload.softboxMeter?.watts ?? job.payload.lighting.softbox?.fixedPowerW };

    toast.success('Lighting and engine applied to the current shot');
  };

  const onViewport = (intent: 'preview' | 'enhance') => {
    setAiRenderBusy(true);
    void runClientRenderFlow({
      designId,
      requestZoomExtents,
      setViewMode,
      stylePrompt,
      referenceImageDataUrl,
      useProjectMaterials,
      intent,
    })
      .then(async ({ job, statusLine }) => {
        await jobs.refetch();
        await credits.refetch();
        toast.success(statusLine || `Preview started (${job.id.slice(0, 8)}…)`);
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Preview failed'))
      .finally(() => setAiRenderBusy(false));
  };

  const onFramingPreview = async () => {
    if (invalidClip) {
      toast.error(clipError);
      return;
    }
    setFramingBusy(true);
    setFramingPreview(undefined);
    try {
      const viewMode = useWorkspaceStore.getState().viewMode;
      if (!['3d', 'split', 'triple', 'quad', 'walkthrough'].includes(viewMode)) setViewMode('3d');
      await waitForViewportCaptureReady();
      await waitForSupplierInstances(activeRoom ? productionRoom(activeRoom).decor ?? [] : []);
      await waitForViewportMaterialTextures();
      await waitForAnimationFrames(3);
      const { state, selectedRoomId } = useDesignStore.getState();
      const room = state.rooms.find(candidate => candidate.id === selectedRoomId) ?? state.rooms[0];
      if (room !== activeRoom) return;
      const pose = savedView ? { ...viewportPoseToBlenderCamera(savedView), keepVerticals } : buildPayload('still_hd').camera;
      const camera = pose && { ...pose, nearClipM };
      const url = camera && await captureStillFraming(camera, stillFormat, backdrop ? {
        hdri: backdrop, exposure: previewBackdropExposure, rotationDeg: backdropRotation, elevationDeg: backdropElevation,
      } : undefined);
      if (!url) throw new Error('The 3D view could not capture this camera. Try again once the room has loaded.');
      setFramingPreview({ url, camera, room: activeRoom, mode: cameraMode, verticals: keepVerticals, format: stillFormat, view: savedView,
        backdrop, backdropExposure: previewBackdropExposure, backdropRotation, backdropElevation });
    } catch (error) {
      focusAimPicker.current = false;
      toast.error(formatUserFacingError(error, 'Could not preview the still camera'));
    } finally {
      setFramingBusy(false);
    }
  };

  const sunPick = lightingMode ? sunWindows.find(window => window.id === pickSunWindow) : undefined;
  const aimFromFrame = (event: MouseEvent<HTMLButtonElement>) => {
    if (!framingPreview || !roomId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const ndc = event.detail === 0 ? new Vector2() : new Vector2(
      2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height,
    );
    const placingHighlight = !focusing && pickHighlight && presentationFill && softbox && !sunPick;
    const camera = stillFramingCamera(framingPreview.camera, framingPreview.format);
    const hit = currentSurfaceTarget(roomId, { camera, ndc, clearGlass: focusing || !!backdrop,
      highlightDistanceMm: placingHighlight ? highlightDistanceMm : undefined, includeNormal: !focusing && !!sunPick,
      highlightRadiusMm: placingHighlight ? Math.hypot(softbox.widthMm, softbox.heightMm) / 2 : undefined });
    if (!hit) { toast('Choose a visible room surface in the preview.'); return; }
    const { reflectionSource, surfaceNormal, ...roomTarget } = hit;
    if (focusing) {
      const distance = stillFocusDistance(camera, roomTarget);
      if (!distance) { toast.error('Pick a surface with a focus distance between 0.25 and 50 m.'); return; }
      setFocusDistance(distance);
      setPickFocus(false);
    } else if (sunPick && activeRoom) {
      const direction = sunThroughWindow(activeRoom, sunPick.id, { x: roomTarget.x, y: roomTarget.y, height: roomTarget.z });
      if (!direction) { toast.error('Pick an interior surface with a clear path from higher in the window.'); return; }
      if (surfaceNormal && !sunReachesSurfaceFront(surfaceNormal, direction, sunDiameterDeg)) {
        toast.error('This face points away from the window. Pick a facing wall or floor to bounce the light.');
        return;
      }
      setCustomSun(sun => ({ ...sun, ...direction }));
      setPickSunWindow(undefined);
      toast.success('Sun direction set through ' + sunPick.label.toLowerCase() + '.' +
        (customSun.strength === 0 ? ' Increase sun intensity to light the room.' : ''));
    } else if (placingHighlight) {
      if (!reflectionSource) { toast.error('Too little clearance for a light at this surface. Pick a different point.'); return; }
      setSoftbox({ ...softbox, roomTarget, roomPosition: reflectionSource, reflections: true });
      setPickHighlight(false);
      toast.success('Softbox positioned for this camera and surface.');
    } else if (softbox) setSoftbox({ ...softbox, roomTarget });
    setActivePresetId(null);
  };
  const roomAim = softbox?.roomTarget;
  const roomSource = softbox?.roomPosition;
  const aimMarker = roomAim && framingPreview && new Vector3(roomAim.x / 1000, roomAim.z / 1000, roomAim.y / 1000)
    .project(stillFramingCamera(framingPreview.camera, framingPreview.format));
  const aimVisible = aimMarker && Math.abs(aimMarker.x) <= 1 && Math.abs(aimMarker.y) <= 1 && Math.abs(aimMarker.z) <= 1;

  const onHdStill = () => {
    if (invalidClip) {
      toast.error(clipError);
      return;
    }
    if (invalidFocus) {
      toast.error('Enter a focus distance between 0.25 and 50 m, or leave it blank for automatic focus.');
      return;
    }
    if (detailCabinet) {
      void onEnqueue('still_hd');
      return;
    }
    setClientRenderBusy(true);
    void enqueueClientRender({
      designId, localWorkerCode: usingLocal ? workerCode : undefined, captureSnapshot, setViewMode, fitFurniture: !savedView && cameraMode !== 'viewport', photograph: cameraMode === 'photo',
      fitLighting: cameraMode === 'lighting', keepVerticals, nearClipM,
      ...(savedView && { cameraBookmark: { id: savedView.id, keepVerticals } }),
      settings: { ...renderSettings, stillFormat, stillFocus },
    })
      .then(async (job) => {
        await jobs.refetch();
        await credits.refetch();
        toast.success(usingLocal ? 'Local render saved to this project' : `HD still queued — job ${job.id.slice(-8)}`);
      })
      .catch((err) => toast.error(formatUserFacingError(err, 'Render failed')))
      .finally(() => setClientRenderBusy(false));
  };

  const applyPreset = (preset: RenderPreset) => {
    previousExposure.current = {};
    softboxPowerSource.current = {};
    setActivePresetId(preset.id);
    setTimeOfDay(preset.timeOfDay);
    setPickSunWindow(undefined);
    setPickHighlight(false);
    setExposure(preset.exposure);
    if (preset.engine) {
      setEngine(preset.engine);
      setCyclesQuality(preset.cyclesDetail ? 'detailed' : 'standard');
    }
    if (preset.interiorProfile) setPhotographicProfile(true);
    setTone(preset.tone ?? 'crisp');
    setDaylightHighlightRolloff(false);
    setEeveeIndirect(true);
    setSunSource(preset.sunSource ?? (preset.physicalWindowLight ? 'diffuse' : 'project'));
    setSunDiameterDeg(preset.sunDiameterDeg ?? .53);
    setProjectSunOutputPercent(100);
    setWhiteBalanceKelvin(preset.whiteBalanceKelvin ?? (preset.physicalWindowLight ? 7000 : undefined));
    setWhiteBalanceTint(preset.whiteBalanceTint ?? 10);
    setFixtureWarmthPercent(15);
    setMeterWhiteBalance(false);
    setWhiteBalanceCorrectionPercent(75);
    if (preset.daylightPhotograph) {
      if (!savedView && !detailCabinet) {
        setStillCamera('photo');
        setKeepVerticals(true);
      }
    }
    if (preset.timeOfDay === 'night') setNightFixtureOutput(100);
    else setDayFixtureOutput(preset.daylightPhotograph ? 0 : 100);
    setPresentationFill(!!preset.daylightPhotograph && !preset.physicalWindowLight);
    setPresentationFillPercent(100);
    setSoftbox(undefined);
    setPhysicalWindowLight(!!preset.physicalWindowLight);
    setBalanceDaylight(false);
    setDaylightFixtureSharePercent(45);
    setAutoExposure(preset.autoExposure ?? !!preset.physicalWindowLight);
    setNightHighlightRolloff(undefined);
    setHdriStrength(preset.hdriStrength);
    setSkyColorPercent(100);
    setRemoveSkySun(false);
    setEnvironmentRotation(0);
    const fixedNight = preset.id === 'night-interior' && hasClearExteriorWindow;
    const presetBackdrop = preset.backdropHdri ?? (fixedNight ? 'night.hdr' : '');
    setBackdrop(presetBackdrop);
    setHighDetailBackdrop(false);
    setBackdropExposure(preset.backdropExposure ?? (fixedNight ? NIGHT_BACKDROP_EXPOSURE : 0));
    setBackdropReflectionExposure(undefined);
    setBackdropColorPercent(100);
    setBackdropHighlightMode('exposure');
    setIndependentBackdropExposure(presetBackdrop === 'night.hdr');
    setProtectBackdropHighlights(false);
    setBackdropReflections(false);
    setBackdropRotation(0);
    setBackdropElevation(0);
    setHighlightGlow(preset.highlightGlow ?? 0);
    setEnvironment(preset.environment ?? (preset.daylightPhotograph && !preset.physicalWindowLight
      ? 'park.hdr' : preset.timeOfDay === 'night' ? 'night.hdr' : ''));
  };

  const onRetryFailed = (jobId: string) =>
    retryJob.mutate(jobId, {
      onSuccess: () => toast.success('Render re-queued (original settings)'),
       
      onError: (err: any) => {
        if (err?.response?.status === 409) toast.error('Insufficient render credits');
        else if (err?.response?.status === 400)
          toast.error(
            err?.response?.data?.error ?? err?.response?.data?.message ?? 'Cannot retry this job'
          );
        else toast.error('Failed to re-queue render');
      },
    });

  const freeM = credits.data?.freeCreditsPerUser ?? credits.data?.freeCreditsPerMonth ?? 200;
  const spentM = credits.data?.renderCreditsSpentThisMonth ?? 0;
  const freeAtt = credits.data?.freeTierAttributedThisMonth ?? Math.min(freeM, spentM);
  const paidAtt = credits.data?.paidCreditsAttributedThisMonth ?? Math.max(0, spentM - freeM);
  const freeRemaining = credits.data?.freeRemaining ?? Math.max(0, freeM - spentM);
  const pricing = credits.data?.pricing;

  const onReferenceFile = (file: File | null) => {
    if (!file) {
      setReferenceImageDataUrl(null);
      return;
    }
    if (file.size > 400_000) {
      toast.error('Reference image must be under 400 KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = typeof reader.result === 'string' ? reader.result : null;
      setReferenceImageDataUrl(data);
    };
    reader.readAsDataURL(file);
  };

  const onBakeAllRooms = () => {
    bakeAll.mutate(undefined, {
      onSuccess: (d) => toast.success(`Queued ${d.count} room bake${d.count === 1 ? '' : 's'}`),
      onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to queue bakes'),
    });
  };

  const mintTourQr = async (tour: DesignTour) => {
    try {
      const token = await createTourShare.mutateAsync({ designId, scope: 'tour', tourId: tour.id });
      const url = buildTourShareUrl(token, tour.id);
      const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, width: 180 });
      setTourQr({ tourId: tour.id, token, svg });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create tour link');
    }
  };

  useEffect(() => {
    if (tourQr && !tours.some((t) => t.id === tourQr.tourId)) {
      setTourQr(null);
    }
  }, [tours, tourQr]);

  const recentJobs = jobs.data ?? [];
  const comparableStills = new Map<string, RenderJob[]>();
  const stillKeys = new Map<string, string>();
  for (const job of recentJobs) {
    const key = stillComparisonKey(job);
    if (!key) continue;
    stillKeys.set(job.id, key);
    const group = comparableStills.get(key) ?? [];
    group.push(job);
    comparableStills.set(key, group);
  }
  const recentFailures = recentJobs.slice(0, 5).filter((j) => j.status === 'failed').length;
  const photorealDefault = usingLocal || Boolean(health?.photorealReady);
  const enhanceReady = Boolean(credits.data?.aiEnhanceReady);
  const showWorkerBanner =
    !usingLocal && workerHealth.isSuccess && health && !health.photorealReady;
  const showCpuPreviewDefault =
    !usingLocal && workerHealth.isSuccess && health?.mode === 'cpu-preview' && !health.photorealReady;
  const focusing = !lightingMode && pickFocus && aperture > 0 && !showCpuPreviewDefault;
  const showPhotorealOnboarding =
    workerHealth.isSuccess &&
    health &&
    (health.photorealReady || health.mode === 'cpu-preview' || health.mode === 'inline-blender');
  const showInlineFallbackBanner =
    workerHealth.isSuccess &&
    health?.photorealReady &&
    health.mode === 'bullmq' &&
    !health.workerListening;
  const showFailureBanner = recentFailures >= 3;

  const framePreview = framingPreview?.room === activeRoom && framingPreview?.mode === cameraMode && framingPreview?.camera.nearClipM === nearClipM &&
      framingPreview?.verticals === keepVerticals && framingPreview?.format === stillFormat && framingPreview?.view === savedView &&
      framingPreview.backdrop === backdrop && framingPreview.backdropExposure === previewBackdropExposure &&
      framingPreview.backdropRotation === backdropRotation && framingPreview.backdropElevation === backdropElevation && (
      <figure>
        <div className="relative mx-auto w-fit max-w-full">
          <img src={framingPreview.url} alt="Still camera framing preview" className="block max-h-80 max-w-full rounded" />
          {(focusing || (lightingMode && (sunPick || (presentationFill && softbox)))) && <button type="button" ref={aimPickerRef} className="absolute inset-0 cursor-crosshair rounded focus-visible:ring-2"
            aria-label={focusing ? 'Focus on preview surface' : sunPick ? 'Aim sunlight at preview surface' : pickHighlight ? 'Place reflected highlight on preview surface' : 'Aim softbox at preview surface'} onClick={aimFromFrame}>
            {!focusing && !sunPick && aimMarker && aimVisible && <span aria-hidden="true" className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_black]"
              style={{ left: `${(aimMarker.x + 1) * 50}%`, top: `${(1 - aimMarker.y) * 50}%` }} />}
          </button>}
        </div>
        <figcaption className="text-[11px] text-slate-500">
          {focusing ? <>Pick a surface to keep sharp. Enter picks the centre. <button type="button" className="underline" onClick={() => setPickFocus(false)}>Cancel</button></> : sunPick ? <>Pick where sunlight through {sunPick.label.toLowerCase()} should land. Enter picks the centre. <button type="button" className="underline" onClick={() => setPickSunWindow(undefined)}>Cancel</button></> : pickHighlight && lightingMode && presentationFill && softbox ? <>Pick a reflective surface to place the softbox. Enter picks the centre. <button type="button" className="underline" onClick={() => setPickHighlight(false)}>Cancel</button></> : lightingMode && presentationFill && softbox ? 'Click a surface to aim the softbox. Enter picks the centre.' :
            `Final lighting, reflections, finish detail${aperture > 0 ? ', and depth of field' : ''} are resolved during rendering.`}
          {!focusing && !sunPick && presentationFill && roomAim && !aimVisible && ' The saved target is outside this view.'}
        </figcaption>
        {!lightingMode && !focusing && aperture > 0 && !showCpuPreviewDefault && <button type="button" className="ws-btn" onClick={() => {
          setPickSunWindow(undefined);
          setPickHighlight(false);
          setPickFocus(true);
        }}>Pick focus point</button>}
      </figure>
  );
  const tabs = !inTray && (
    <div className="mb-3 flex gap-2">
      <button type="button" className="ws-btn" aria-pressed={!lightingMode} onClick={() => setStandaloneLighting(false)}>Render</button>
      <button type="button" className="ws-btn" aria-pressed={lightingMode} onClick={() => setStandaloneLighting(true)}>Lighting</button>
    </div>
  );
  const panelClass = 'bg-white p-3 text-slate-800 [&_.ws-btn]:rounded-md [&_.ws-btn]:border [&_.ws-btn]:border-slate-300 [&_.ws-btn]:px-2 [&_.ws-btn]:py-1 [&_.ws-btn]:text-[11px] [&_.ws-btn:hover]:bg-slate-50 [overflow-wrap:anywhere] [&_select]:max-w-full';
  if (lightingMode) return (
    <section key="lighting" className={panelClass} data-testid="lighting-panel">
      {tabs}
      <div className="mb-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <strong className="truncate">{activeRoom?.name ?? 'Room lighting'}</strong>
          <button type="button" className="ws-btn shrink-0" disabled={!roomId || workflowLocked || savingRoomLighting}
            onClick={() => void saveRoomSetup('lighting')}>{savingRoomLighting ? 'Saving…' : 'Save lighting'}</button>
        </div>
        <p className="font-medium">Time of day</p>
        <div className="flex items-center gap-1">
          {TIME_OF_DAY_OPTIONS.map((t) => (
            <button
              key={t.id}
              aria-pressed={timeOfDay === t.id}
              type="button"
              onClick={() => {
                useWorkspaceStore.getState().setDaylightHour({ dawn: 6, noon: 12, dusk: 18, night: 22 }[t.id]);
                if (t.id === timeOfDay) return;
                setActivePresetId(null);
                previousExposure.current = {};
                setTimeOfDay(t.id);
                setPickSunWindow(undefined);
                if (t.id === 'night') {
                  const fixedNight = autoExposure && hasClearExteriorWindow;
                  setEnvironment('night.hdr');
                  setHdriStrength(undefined);
                  setEnvironmentRotation(0);
                  setBackdrop(fixedNight ? 'night.hdr' : '');
                  setBackdropColorPercent(100);
                  if (fixedNight) {
                    setBackdropExposure(NIGHT_BACKDROP_EXPOSURE);
                    setBackdropReflectionExposure(undefined);
                    setIndependentBackdropExposure(true);
                    setBackdropRotation(0);
                    setBackdropElevation(0);
                    setBackdropReflections(false);
                  }
                  setPresentationFill(false);
                  setExposure(autoExposure ? 0 : 1);
                  if (engine === 'eevee') setEngine('cycles-gpu');
                } else if (timeOfDay === 'night' || environment === 'night.hdr') {
                  setEnvironment('');
                  setHdriStrength(undefined);
                  setEnvironmentRotation(0);
                  if (backdrop === 'night.hdr') setBackdrop('');
                  if (timeOfDay === 'night') setExposure(0);
                }
              }}
              className={`flex-1 text-xs py-1 rounded border ${
                timeOfDay === t.id
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title={`Render at ${t.label.toLowerCase()}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {timeOfDay === 'night' && fixtureOutputPercent === 0 && (
          <p className="text-[11px] text-slate-500">Room lights are off for this night render.</p>
        )}
        {activeRoom && timeOfDay !== 'night' && clippedDaylightWindows(activeRoom).map(w =>
          <div key={w.id} className="text-xs text-amber-800" data-testid="render-window-fit">
            {w.tag}: {Math.round(w.width)} of {Math.round(w.specified)} mm fits on the wall.
            {' '}<button type="button" className="underline" aria-label={'Inspect ' + w.tag} onClick={() => {
              const workspace = useWorkspaceStore.getState();
              workspace.select({ kind: 'window', id: w.id, parentId: activeRoom.id });
              workspace.closeWidePanel();
              workspace.openPanel('inspector', { toggle: false });
            }}>Inspect opening</button>
          </div>)}
        {timeOfDay === 'night' && fixtureOutputPercent > 0 && activeRoom && !hasRoomLighting && (
          <p className="text-[11px] text-slate-500">No architectural fixtures are on in {activeRoom.name}. Add a fixture below or switch one on.</p>
        )}
        <div className="border-y border-slate-200 py-1">
          <NumberField label="Sky light strength" unit="×" value={hdriStrength ?? (useCitySky ? CITY_NIGHT_SKY_STRENGTH : NATIVE_SKY_STRENGTH[timeOfDay])}
            min={0} max={20} precision={3} step={useCitySky ? .001 : .05} onChange={value => { setHdriStrength(value); setActivePresetId(null); }} />
          {hdriStrength !== undefined && <button type="button" className="text-[11px] underline"
            onClick={() => setHdriStrength(undefined)}>Reset sky strength</button>}
        </div>
        <p className="font-semibold">Artificial lighting</p>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Room fixture shortcuts">
          <button type="button" className="ws-btn aria-pressed:border-blue-600 aria-pressed:bg-blue-50" aria-pressed={fixtureOutputPercent === 0}
            onClick={() => { setFixtureOutputPercent(0); setActivePresetId(null); }}>
            {timeOfDay === 'night' ? 'Fixtures off' : 'Daylight only'}
          </button>
          <button type="button" className="ws-btn aria-pressed:border-blue-600 aria-pressed:bg-blue-50" aria-pressed={fixtureOutputPercent === 100}
            onClick={() => { setFixtureOutputPercent(100); setActivePresetId(null); }}>
            {timeOfDay === 'night' ? 'Use room lights' : 'Daylight + room lights'}
          </button>
        </div>
        <NumberField label="Room light output" unit="%" value={fixtureOutputPercent} min={0} max={100}
          precision={0} onChange={value => { setFixtureOutputPercent(value); setActivePresetId(null); }} />
        <p className="text-[11px] text-slate-500">Scales fixtures that are switched on in the room for this render.</p>
        {inTray ? <LightingPanel key={roomId} pick={fixturePick} setPick={setFixturePick} /> : activeRoom && (
          <fieldset className="min-w-0 text-xs" disabled={workflowLocked}>
            <FixtureSpecification room={activeRoom} pick={fixturePick} setPick={setFixturePick} />
          </fieldset>
        )}
      </div>
      <h3 className="pb-2 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Advanced settings</h3>
      {adjustableFixtures.length > 0 && <details className="my-2 rounded border border-slate-200 p-2">
        <summary className="cursor-pointer text-xs font-medium">Individual fixture output</summary>
        <div className="mt-2 space-y-2">
          <p className="text-[11px] text-slate-500">Applies to this render and scales with the room light output.</p>
          {adjustableFixtures.map(fixture => {
            return <NumberField key={fixture.id} label={fixture.label}
              unit="%" value={fixtureOutputOverrides[fixture.id] ?? 100} min={0} max={100} precision={0} onChange={output => {
              setFixtureBalances(prev => ({ ...prev, [balanceKey]: { ...prev[balanceKey], [fixture.id]: output } }));
              setActivePresetId(null);
            }} />;
          })}
          {hasFixtureBalance && <button type="button" className="ws-btn" onClick={() =>
            setFixtureBalances(prev => ({ ...prev, [balanceKey]: {} }))}>Reset fixture outputs</button>}
        </div>
      </details>}
      {connectedRoom && connectedFixtures.length > 0 && <details className="my-2 rounded border border-slate-200 p-2">
        <summary className="cursor-pointer text-xs font-medium">Connected room lights · {connectedRoom.name}</summary>
        <div className="mt-2 space-y-2">
          <p className="text-[11px] text-slate-500">Percent of each fixture's saved output for this Cycles still.</p>
          {connectedFixtures.map(fixture => <NumberField key={fixture.id} label={fixture.label}
            unit="%" value={connectedFixtureOutputOverrides[fixture.id] ?? 100} min={0} max={100} precision={0}
            onChange={output => {
              setFixtureBalances(prev => ({ ...prev, [connectedBalanceKey]: { ...prev[connectedBalanceKey], [fixture.id]: output } }));
              setActivePresetId(null);
            }} />)}
          {hasConnectedFixtureBalance && <button type="button" className="ws-btn" onClick={() => {
            setFixtureBalances(prev => ({ ...prev, [connectedBalanceKey]: {} }));
            setActivePresetId(null);
          }}>Reset connected room outputs</button>}
        </div>
      </details>}
      <details className="rounded border border-slate-200 p-2">
        <summary className="cursor-pointer text-xs font-medium">Soft fill & softbox{presentationFill && " · On"}</summary>
        <div className="mt-2 space-y-2">
          <label className="block text-[11px] text-slate-500">
            <input type="checkbox" checked={presentationFill}
              onChange={e => { setPresentationFill(e.target.checked); setPickHighlight(false); setActivePresetId(null); }} />{' '}
            Add soft fill for presentation renders
          </label>
          {presentationFill && (
            <>
            {fillFurniture.length > 0 && <label className="block text-[11px] text-slate-500">
              Place metered fill by furniture
              <select className="ws-input" value="" onChange={event => {
                const item = fillFurniture.find(candidate => candidate.id === event.target.value);
                if (!activeRoom || !item) return;
                try {
                  const camera = savedView ? viewportPoseToBlenderCamera(savedView) : buildPayload('still_hd').camera;
                  if (!camera) { toast.info('Choose a still camera before placing the fill.'); return; }
                  const fill = furnitureFill(activeRoom, item, camera, timeOfDay === 'night');
                  if (!fill) { toast.info('The softbox cannot fit on the visible side of this furniture.'); return; }
                  softboxPowerSource.current = {};
                  setSoftbox(fill);
                  setPresentationFillPercent(15);
                  setPickHighlight(false);
                  setActivePresetId(null);
                } catch (error) {
                  toast.error(formatUserFacingError(error, 'Could not place furniture fill'));
                }
              }}>
                <option value="">Choose a bed, sofa or chair</option>
                {fillFurniture.map((item, index) => <option value={item.id} key={item.id}>
                  {placedFurnitureModel(item)?.name} · {index + 1}
                </option>)}
              </select>
            </label>}
            {diningTables.length > 0 && <label className="block text-[11px] text-slate-500">
              Place fill by dining table
              <select className="ws-input" value="" onChange={event => {
                const table = diningTables.find(item => item.id === event.target.value);
                if (!activeRoom || !table) return;
                try {
                  const camera = savedView ? viewportPoseToBlenderCamera(savedView) : buildPayload('still_hd').camera;
                  if (!camera) { toast.info('Choose a still camera or open the 3D view to place dining fill.'); return; }
                  const fill = diningFill(activeRoom, table, camera);
                  if (!fill) { toast.info('There is too little room on this side of the table to place the fill.'); return; }
                  setSoftbox(fill);
                  setPickHighlight(false);
                  setActivePresetId(null);
                } catch (error) {
                  toast.error(formatUserFacingError(error, 'Could not place dining fill'));
                }
              }}>
                <option value="">Choose a table</option>
                {diningTables.map((item, index) => <option value={item.id} key={item.id}>
                  {placedFurnitureModel(item)?.name ?? 'Dining table'} · {index + 1}
                </option>)}
              </select>
            </label>}
            {softbox?.fixedPowerW == null && <NumberField label="Presentation fill strength" unit="%" value={presentationFillPercent} min={.01} max={200}
              step={.1} precision={2} onChange={value => { setPresentationFillPercent(value); setActivePresetId(null); }} />}
            <label className="block text-[11px] text-slate-500">
              <input type="checkbox" checked={!!softbox} onChange={event => {
                setSoftbox(event.target.checked ? { widthMm: 900, heightMm: 1600, sideMm: 0, forwardMm: 0, riseMm: 0, reflections: false, kelvin: timeOfDay === 'night' ? 3000 : 5600 } : undefined);
                setPickHighlight(false);
                setActivePresetId(null);
              }} /> Custom rectangular softbox
            </label>
            {softbox && <fieldset className="space-y-1 rounded border border-slate-200 p-2">
              <legend className="px-1 text-xs">Softbox placement</legend>
              <p className="text-[11px] text-slate-500">Position the softbox in the room or relative to the camera. Pick a surface in the still preview to aim it.</p>
              <button type="button" className="ws-btn" disabled={framingBusy} onClick={() => {
                setPickFocus(false);
                focusAimPicker.current = true;
                setPickSunWindow(undefined);
                setPickHighlight(false);
                void onFramingPreview();
              }}>Pick target in still preview</button>
              <NumberField label="Highlight distance" unit="mm" value={highlightDistanceMm} min={100} max={10000} onChange={setHighlightDistanceMm} />
              <button type="button" className="ws-btn" disabled={framingBusy}
                title="Place the light along the camera’s reflected ray. Nearby surfaces can shorten the distance."
                onClick={() => {
                setPickFocus(false);
                focusAimPicker.current = true;
                setPickSunWindow(undefined);
                setPickHighlight(true);
                void onFramingPreview();
              }}>Place reflected highlight</button>
              {roomSource && roomAim && softbox.reflections && engine !== 'eevee' && softbox.ambientPercent == null &&
                <button type="button" className="ws-btn" onClick={() => {
                  if (softbox.fixedPowerW != null) softboxPowerSource.current = { watts: softbox.fixedPowerW };
                  setSoftbox({ ...softbox, fixedPowerW: undefined, shadowFloorPercent: undefined,
                    meterAtAim: true, ambientPercent: 75, spreadDeg: softbox.spreadDeg ?? 45 });
                  setActivePresetId(null);
                }} title="Meter the selected surface. Starts at 45° when no spread was set.">Meter highlight at target</button>}
              {roomSource && roomAim && softbox.fixedPowerW != null && <button type="button" className="ws-btn"
                title="Move to the entered highlight distance. Source size and power scale together to preserve the highlight at the target."
                onClick={() => {
                  const closer = shortenSoftboxDistance(softbox, highlightDistanceMm);
                  if (!closer) { toast('Choose a shorter distance that keeps both source dimensions at least 50 mm.'); return; }
                  setSoftbox(closer); setActivePresetId(null);
                }}>Move closer and preserve highlight</button>}
              {([
                ['widthMm', 'Source width', 50, 10000], ['heightMm', 'Source height', 50, 10000],
                ['sideMm', 'Right offset', -30000, 30000], ['forwardMm', 'Forward offset', -30000, 30000],
                ['riseMm', 'Up offset', -30000, 30000],
                ['aimSideMm', 'Aim right', -30000, 30000], ['aimForwardMm', 'Aim forward', -30000, 30000],
                ['aimRiseMm', 'Aim up', -30000, 30000],
              ] as const).filter(([key]) => key.startsWith('aim') ? !roomAim :
                !roomSource || key === 'widthMm' || key === 'heightMm').map(([key, label, min, max]) => <NumberField key={key} label={label} unit="mm"
                value={softbox[key] ?? 0} min={min} max={max} precision={0}
                onChange={value => { setSoftbox({ ...softbox, [key]: value }); setActivePresetId(null); }} />)}
              <NumberField label="Softbox temperature" unit="K" min={1800} max={12000} value={softbox.kelvin ?? 6500}
                precision={0} onChange={kelvin => { setSoftbox({ ...softbox, kelvin }); setActivePresetId(null); }} />
              <NumberField label="Rotate softbox about beam" unit="°" min={-180} max={180}
                value={softbox.rollDeg ?? 0} onChange={rollDeg => { setSoftbox({ ...softbox, rollDeg }); setActivePresetId(null); }} />
              <button type="button" className="ws-btn" onClick={() => {
                const pose = getPreviewCameraPoseOrNull();
                if (!pose) { toast('Open the 3D view to place the softbox at your viewpoint.'); return; }
                const [x, y, z] = viewportPoseToBlenderCamera(pose).pos.map(v => Math.round(v * 1000));
                if (z < 0 || z > 100000) { toast('Choose a viewpoint between floor level and 100 m high.'); return; }
                setSoftbox({ ...softbox, roomPosition: { x, y, z } }); setActivePresetId(null);
              }}>Place softbox at 3D viewpoint</button>
              {roomSource && <>
                <RoomPointFields label="Light" point={roomSource} onChange={roomPosition => {
                  setSoftbox({ ...softbox, roomPosition }); setActivePresetId(null);
                }} />
                <button type="button" className="ws-btn" onClick={() => { setSoftbox({ ...softbox, roomPosition: undefined }); setActivePresetId(null); }}>Move softbox with camera</button>
              </>}
              {roomAim && <>
                <RoomPointFields label="Target" point={roomAim} onChange={roomTarget => {
                  setSoftbox({ ...softbox, roomTarget }); setActivePresetId(null);
                }} />
                <button type="button" className="ws-btn" onClick={() => { setSoftbox({ ...softbox, roomTarget: undefined }); setActivePresetId(null); }}>Use camera-relative aim</button>
              </>}
              {roomSource && roomAim && roomAim.z > roomSource.z && engine !== 'eevee' &&
                <button type="button" className="ws-btn" title="Use a wide, low-power beam aimed at the selected surface."
                  onClick={() => {
                    softboxPowerSource.current = {};
                    setSoftbox({
                      ...softbox,
                      widthMm: 1600,
                      heightMm: 520,
                      spreadDeg: 120,
                      fixedPowerW: 3,
                      ambientPercent: undefined,
                      meterAtAim: undefined,
                      shadowFloorPercent: undefined,
                      reflections: true,
                      reflectionPercent: undefined,
                    });
                    setActivePresetId(null);
                  }}>Use broad bounce fill</button>}
              {engine !== 'eevee' && <>
                <NumberField label="Beam spread" unit="°" min={1} max={180} value={softbox.spreadDeg ?? 180}
                  precision={0} onChange={spreadDeg => { setSoftbox({ ...softbox, spreadDeg }); setActivePresetId(null); }} />
                <p className="text-[11px] text-slate-500">Narrow the beam to concentrate fill on the subject. At 180° the softbox lights the full hemisphere.</p>
              </>}
              <label className="block text-xs"><input type="checkbox" checked={softbox.ambientPercent != null}
                onChange={event => {
                  if (softbox.fixedPowerW != null) softboxPowerSource.current = { watts: softbox.fixedPowerW };
                  setSoftbox({ ...softbox, fixedPowerW: undefined, shadowFloorPercent: undefined, ambientPercent: event.target.checked ? 12 : undefined }); setActivePresetId(null);
                }} /> Meter fill against existing room light</label>
              <label className="block text-xs"><input type="checkbox" checked={softbox.fixedPowerW != null}
                onChange={event => {
                  const watts = powerForSoftboxLock(softboxPowerSource.current, recentJobs);
                  if (!event.target.checked) softboxPowerSource.current = { watts: softbox.fixedPowerW };
                  else if (watts == null) toast('No softbox reading selected. Manual power starts at 10 W.');
                  setSoftbox({ ...softbox, ambientPercent: undefined, shadowFloorPercent: undefined, fixedPowerW: event.target.checked ? watts ?? 10 : undefined });
                  setActivePresetId(null);
                }} /> Lock softbox power between renders</label>
              {softbox.fixedPowerW != null && <NumberField label="Softbox radiant power" unit="W" min={.000001} max={100000}
                step={.01} value={softbox.fixedPowerW} onChange={fixedPowerW => { setSoftbox({ ...softbox, fixedPowerW }); setActivePresetId(null); }} />}
              {softbox.ambientPercent != null && <>
                <label className="block text-xs"><input type="checkbox" checked={!!softbox.meterAtAim}
                  onChange={event => { setSoftbox({ ...softbox, meterAtAim: event.target.checked, shadowFloorPercent: undefined }); setActivePresetId(null); }} /> Meter at the beam target</label>
                <NumberField label="Fill relative to room light" unit="%" value={softbox.ambientPercent} min={.1} max={100} precision={1}
                  onChange={ambientPercent => { setSoftbox({ ...softbox, ambientPercent }); setActivePresetId(null); }} />
                <p className="text-[11px] text-slate-500">{softbox.meterAtAim ? 'Measures the visible surface around the aim point. Keep the target in the frame.' : 'Measures midtones across the central area of the frame.'} Interior stills use visible room surfaces. Manual strength applies if the fill cannot be measured.</p>
                {softbox.meterAtAim && <label className="block text-xs"><input type="checkbox" checked={softbox.shadowFloorPercent != null}
                  onChange={event => { setSoftbox({ ...softbox, shadowFloorPercent: event.target.checked ? 35 : undefined }); setActivePresetId(null); }} /> Lift dark surfaces toward room midtones</label>}
                {softbox.meterAtAim && softbox.shadowFloorPercent != null && <NumberField label="Target brightness relative to room midtones" unit="%"
                  value={softbox.shadowFloorPercent} min={10} max={75} precision={0}
                  onChange={shadowFloorPercent => { setSoftbox({ ...softbox, shadowFloorPercent }); setActivePresetId(null); }} />}
              </>}
              <label className="block text-xs"><input type="checkbox" checked={softbox.reflections}
                onChange={event => { setSoftbox({ ...softbox, reflections: event.target.checked }); setActivePresetId(null); }} /> Visible in reflections</label>
              {softbox.reflections && <NumberField label="Reflection strength" unit="%" min={0} max={100} precision={0}
                value={softbox.reflectionPercent ?? 100} onChange={reflectionPercent => {
                  setSoftbox({ ...softbox, reflectionPercent }); setActivePresetId(null);
                }} />}
            </fieldset>}
            </>
          )}
        </div>
      </details>
      {activeRoom?.falseCeiling?.enabled && <RenderGroup title="Ceiling lights & cove"><CeilingLighting room={activeRoom} /></RenderGroup>}
      {activeRoom && <RenderGroup title="Cabinet LED strips"><CabinetLighting key={activeRoom.id} room={activeRoom} /></RenderGroup>}
      <RenderGroup title="Lighting presets">
        <div className="mb-3">
          <p className="text-[11px] text-slate-500 mb-1">Interior Day and Evening Mood keep your selected engine and quality.</p>
          <div className="flex flex-wrap gap-1">
            {RENDER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`render-preset-${preset.id}`}
                onClick={() => applyPreset(preset)}
                aria-pressed={activePresetId === preset.id}
                className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white"
                title={preset.id === 'client-presentation'
                  ? 'Path-traced daylight with balanced contrast and room lights on'
                  : preset.engine ? `${preset.label} · ${preset.engine} · ${preset.timeOfDay}`
                    : `${preset.label} · uses the selected render engine`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        {hasClearExteriorWindow && roomId && (
          <button type="button" className="ws-btn mt-2"
            aria-pressed={activePresetId === 'metered-daylight'}
            onClick={() => {
              applyLighting(METERED_DAYLIGHT, preferredCyclesEngine, roomId, 'project');
              setActivePresetId('metered-daylight');
            }}>
            Use metered daylight
          </button>
        )}
      </RenderGroup>
      <RenderGroup title="Environment & backdrop">
        <label className="block text-[11px] text-slate-500">
          Render environment
          <select aria-label="Render environment" className="ws-input" value={environment} onChange={e => setEnvironment(e.target.value)}>
            {ENVIRONMENTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            {environment && !ENVIRONMENTS.some(([value]) => value === environment) && <option value={environment}>{environment}</option>}
          </select>
        </label>
        <NumberField label="Sky light rotation" unit="°" value={environmentRotation} min={0} max={360}
          onChange={v => { setEnvironmentRotation(v); setActivePresetId(null); }} />
        {environment && engine !== 'eevee' && (
          <>
            <NumberField label="Sky light colour" unit="%" value={skyColorPercent} min={0} max={100} precision={0}
              onChange={value => { setSkyColorPercent(value); setActivePresetId(null); }} />
            <label className="flex items-center gap-2 text-[11px] text-slate-500"
              title="Removes a detectable sun disk from the HDRI lighting while keeping the visible sky.">
              <input type="checkbox" checked={removeSkySun}
                onChange={event => { setRemoveSkySun(event.target.checked); setActivePresetId(null); }} />
              Remove sun disk from sky light
            </label>
          </>
        )}
        <label className="block text-[11px] text-slate-500">
          Exterior backdrop
          <select aria-label="Exterior backdrop" className="ws-input" value={backdrop} onChange={event => {
            const selected = event.target.value as Backdrop;
            setBackdrop(selected);
            setHighDetailBackdrop(false);
            setBackdropExposure(selected === 'city-night.hdr' ? -5 : 0);
            setBackdropReflectionExposure(undefined);
            setBackdropColorPercent(100);
            setIndependentBackdropExposure(selected === 'night.hdr' || selected === 'city-night.hdr');
            setProtectBackdropHighlights(false);
            setBackdropRotation(0);
            setBackdropElevation(0);
            setActivePresetId(null);
          }}>
            {BACKDROPS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        {backdrop && <>
          {HIGH_DETAIL_BACKDROPS.has(backdrop) && engine !== 'eevee' && (
            <label className="flex items-start gap-2 text-[11px] text-slate-600">
              <input type="checkbox" checked={highDetailBackdrop} onChange={event => {
                setHighDetailBackdrop(event.target.checked);
                setActivePresetId(null);
              }} />
              {backdrop === 'city-night.hdr' ? 'High-detail skyline in stills' : 'High-detail backdrop in stills'}
            </label>
          )}
          <NumberField label="Backdrop exposure" unit="EV" value={backdropExposure} min={-BACKDROP_EXPOSURE_LIMIT_EV} max={BACKDROP_EXPOSURE_LIMIT_EV} step={.25}
            precision={2} onChange={value => { setBackdropExposure(value); setActivePresetId(null); }} />
          <NumberField label="Backdrop colour in renders" unit="%" value={backdropColorPercent} min={0} max={100} precision={0}
            onChange={value => { setBackdropColorPercent(value); setActivePresetId(null); }} />
          <label className="flex items-start gap-2 text-[11px] text-slate-600">
            <input type="checkbox" checked={independentBackdropExposure && (!autoExposure || engine !== 'eevee')}
              disabled={autoExposure && engine === 'eevee'} onChange={event => {
              setIndependentBackdropExposure(event.target.checked);
              setActivePresetId(null);
            }} />
            {autoExposure && engine === 'eevee' ? 'Fixed backdrop brightness with auto exposure requires Cycles' : 'Keep backdrop brightness fixed'}
          </label>
          {engine !== 'eevee' && timeOfDay !== 'night' && <>
            <label className="flex items-start gap-2 text-[11px] text-slate-600">
              <input type="checkbox" checked={protectBackdropHighlights} onChange={event => {
                setProtectBackdropHighlights(event.target.checked);
                setActivePresetId(null);
              }} />
              {independentBackdropExposure ? 'Compress exterior highlights in Cycles stills' : 'Protect bright exterior detail in Cycles stills'}
            </label>
            {protectBackdropHighlights && !independentBackdropExposure && <label className="block text-[11px] text-slate-500">
              Exterior highlight protection method
              <select className="ws-input" value={backdropHighlightMode} onChange={event => {
                setBackdropHighlightMode(event.target.value === 'rolloff' ? 'rolloff' : 'exposure');
                setActivePresetId(null);
              }}>
                <option value="exposure">Lower backdrop exposure</option>
                <option value="rolloff">Compress highlights</option>
              </select>
            </label>}
          </>}
          <NumberField label="Backdrop rotation" unit="°" value={backdropRotation} min={0} max={360} step={1}
            onChange={value => { setBackdropRotation(value); setActivePresetId(null); }} />
          <NumberField label="Backdrop view elevation" unit="°" value={backdropElevation} min={-20} max={20} step={1}
            onChange={value => { setBackdropElevation(value); setActivePresetId(null); }} />
          <label className="flex items-start gap-2 text-[11px] text-slate-600">
            <input type="checkbox" disabled={engine === 'eevee'} checked={backdropReflections} onChange={event => {
              setBackdropReflections(event.target.checked);
              setActivePresetId(null);
            }} />
            Reflect exterior backdrop in Cycles stills
          </label>
          {engine !== 'eevee' && backdropReflections && <div className="space-y-1">
            <NumberField label="Reflected backdrop exposure" unit="EV" value={backdropReflectionExposure ?? backdropExposure}
              min={-BACKDROP_EXPOSURE_LIMIT_EV} max={BACKDROP_EXPOSURE_LIMIT_EV} step={.25} precision={2}
              onChange={value => { setBackdropReflectionExposure(value); setActivePresetId(null); }} />
            {backdropReflectionExposure !== undefined && <button type="button" className="ws-btn"
              onClick={() => { setBackdropReflectionExposure(undefined); setActivePresetId(null); }}>
              Use backdrop exposure for reflections
            </button>}
          </div>}
        </>}
      </RenderGroup>
      <RenderGroup title="Project sun & location"><SunControls /></RenderGroup>
      {timeOfDay !== 'night' && (
        <RenderGroup title="Sun & daylight">
          <div className="space-y-1">
            <label className="block text-[11px] text-slate-500">
              Direct sunlight
              <select aria-label="Direct sunlight" className="ws-input" value={sunSource}
                onChange={event => { setPickSunWindow(undefined); setSunSource(event.target.value as typeof sunSource); }}>
                <option value="project">Use project sun</option>
                <option value="custom">Set direction for this render</option>
                <option value="diffuse">Turn off sun lamp</option>
              </select>
            </label>
            {sunSource === 'diffuse' && environment && backdrop && (
              <button type="button" className="ws-btn" onClick={() => {
                setEnvironment('');
                setHdriStrength(undefined);
                setActivePresetId(null);
              }}>
                Use diffuse sky with this backdrop
              </button>
            )}
            {sunSource === 'diffuse' && !environment && backdrop && engine !== 'eevee' &&
              !(autoExposure && meterWhiteBalance) && (
                <button type="button" className="ws-btn" onClick={() => {
                  if (!autoExposure) {
                    previousExposure.current.manual = exposure;
                    setExposure(CLIENT_PRESENTATION_RENDER.lighting.exposure);
                    setAutoExposure(true);
                  }
                  setWhiteBalanceKelvin(undefined);
                  setMeterWhiteBalance(true);
                  setActivePresetId(null);
                }}>
                  Meter diffuse exposure and white balance
                </button>
            )}
            {sunSource === 'custom' && <>
              {sunWindows.length > 0 && <label className="block text-[11px] text-slate-500">
                Aim sunlight through a window
                <select className="ws-input" value="" onChange={event => {
                  const choice = event.currentTarget.value;
                  const separator = choice.indexOf(':');
                  if (separator < 0) return;
                  const mode = choice.slice(0, separator);
                  const windowId = choice.slice(separator + 1);
                  if (mode === 'pick') {
                    setPickFocus(false);
                    setPickHighlight(false);
                    setPickSunWindow(windowId);
                    focusAimPicker.current = true;
                    void onFramingPreview();
                    return;
                  }
                  setPickSunWindow(undefined);
                  let aim = sunWindows.find(window => window.id === windowId)?.aim;
                  if ((mode === 'target' || mode === 'saved') && activeRoom) {
                    const pose = mode === 'saved' ? savedView : getPreviewCameraPoseOrNull();
                    if (!pose) {
                      toast.error(mode === 'saved' ? 'Select a saved still view to aim at its target.' : 'Open the 3D view and frame the point to light.');
                      return;
                    }
                    const [x, depth, height] = viewportPoseToBlenderCamera(pose).target;
                    aim = sunThroughWindow(activeRoom, windowId, { x: x * 1000, y: depth * 1000, height: height * 1000 });
                    if (!aim) { toast.error('Choose an interior point with a clear path from higher in the window.'); return; }
                  }
                  if (aim) { setCustomSun(sun => ({ ...sun, ...aim })); setActivePresetId(null); }
                }}>
                  <option value="">Choose a window</option>
                  <optgroup label="Into the room">{sunWindows.map(window => (
                    <option key={window.id} value={'room:' + window.id}>{window.label}</option>
                  ))}</optgroup>
                  <optgroup label="Toward the 3D orbit target">{sunWindows.map(window => (
                    <option key={window.id} value={'target:' + window.id}>{window.label} to orbit target</option>
                  ))}</optgroup>
                  {savedView && <optgroup label="Toward the saved still view target">{sunWindows.map(window => (
                    <option key={window.id} value={'saved:' + window.id}>{window.label} to saved still target</option>
                  ))}</optgroup>}
                  <optgroup label="Pick a surface in the still preview">{sunWindows.map(window => (
                    <option key={window.id} value={'pick:' + window.id}>{window.label} to picked surface</option>
                  ))}</optgroup>
                </select>
              </label>}
              {sunFacesAwayFromWindows && <p className="text-[11px] text-slate-500">
                The sun is on the back side of every window in this room. Use the window selector to aim it through a window.
              </p>}
              <NumberField label="Sun direction" unit="°" value={customSun.azimuthDeg} min={0} max={360}
                onChange={azimuthDeg => setCustomSun(sun => ({ ...sun, azimuthDeg }))} />
              <NumberField label="Sun height" unit="°" value={customSun.elevationDeg} min={0} max={89}
                onChange={elevationDeg => setCustomSun(sun => ({ ...sun, elevationDeg }))} />
              <NumberField label="Sun intensity" unit="" value={customSun.strength} min={0} max={50} step={0.1}
                onChange={strength => setCustomSun(sun => ({ ...sun, strength }))} />
              <ColorField label="Sun color" value={sunColorForPicker(customSun.color)}
                onChange={color => {
                  setCustomSun(sun => ({ ...sun, color }));
                  setActivePresetId(null);
                }} />
            </>}
            {sunSource !== 'diffuse' && (
              <NumberField label="Sun size" unit="°" value={sunDiameterDeg} min={.53} max={10} step={.1}
                precision={2} onChange={value => { setSunDiameterDeg(value); setActivePresetId(null); }} />
            )}
            {sunSource === 'project' && (
              <NumberField label="Project sun output" unit="%" value={projectSunOutputPercent} min={0} max={100} step={1}
                onChange={value => { setProjectSunOutputPercent(value); setActivePresetId(null); }} />
            )}
          </div>
          <label className="block text-[11px] text-slate-500">
            <input type="checkbox" checked={physicalWindowLight} onChange={event => {
              setPhysicalWindowLight(event.target.checked); setActivePresetId(null);
            }} />{' '}
            Use sky light through glazing
          </label>
          {physicalWindowLight && environment && backdrop && engine !== 'eevee' && (
            <>
              <label className="block text-[11px] text-slate-500">
                <input type="checkbox" checked={balanceDaylight} onChange={event => {
                  setBalanceDaylight(event.target.checked); setActivePresetId(null);
                }} />{' '}Balance daylight and room fixtures
              </label>
              {balanceDaylight && <label className="block text-[11px] text-slate-500">
                <input type="checkbox" checked={balanceDaylightPreserveSky} onChange={event => {
                  setBalanceDaylightPreserveSky(event.target.checked); setActivePresetId(null);
                }} />{' '}Keep sky strength fixed
              </label>}
              {balanceDaylight && <NumberField label="Maximum fixture share" unit="%" min={15} max={75} step={1}
                value={daylightFixtureSharePercent} onChange={value => {
                  setDaylightFixtureSharePercent(Math.round(value));
                  setActivePresetId(null);
                }} />}
              {!(balanceDaylight && meterWhiteBalance) && (
                <button type="button" className="ws-btn" onClick={() => {
                  setBalanceDaylight(true);
                  setMeterWhiteBalance(true);
                  setWhiteBalanceKelvin(undefined);
                  setActivePresetId(null);
                }}>Meter daylight and white balance</button>
              )}
            </>
          )}
        </RenderGroup>
      )}
      <RenderGroup title="Exposure & white balance">
        <label className="block text-[11px] text-slate-500">
          <input type="checkbox" checked={autoExposure} onChange={event => {
            const auto = event.target.checked;
            previousExposure.current[auto ? 'manual' : 'compensation'] = exposure;
            setExposure(auto ? previousExposure.current.compensation ?? 0 :
              previousExposure.current.manual ?? NATIVE_EXPOSURE_DEFAULT[timeOfDay]);
            setAutoExposure(auto); setActivePresetId(null);
          }} />{' '}
          Auto exposure for stills
        </label>
        {timeOfDay === 'night' && <label className="block text-[11px] text-slate-500">
          <input type="checkbox" checked={nightHighlightRolloff ?? autoExposure} onChange={event => {
            setNightHighlightRolloff(event.target.checked); setActivePresetId(null);
          }} /> Night highlight roll-off for stills
        </label>}
        {timeOfDay !== 'night' && <label className="block text-[11px] text-slate-500">
          <input type="checkbox" checked={daylightHighlightRolloff} onChange={event => {
            setDaylightHighlightRolloff(event.target.checked); setActivePresetId(null);
          }} /> Daylight highlight roll-off for stills
        </label>}
        {timeOfDay !== 'night' && daylightHighlightRolloff && <label className="block text-[11px] text-slate-500">
          Daylight roll-off strength <span className="font-mono">{daylightHighlightRolloffPercent}%</span>
          <input
            aria-label="Daylight roll-off strength"
            type="range"
            min={0}
            max={100}
            step={1}
            value={daylightHighlightRolloffPercent}
            onChange={event => {
              setDaylightHighlightRolloffPercent(Number(event.target.value)); setActivePresetId(null);
            }}
            className="block w-full mt-0.5"
          />
        </label>}
        {timeOfDay !== 'night' && daylightHighlightRolloff && <label className="block text-[11px] text-slate-500">
          <input type="checkbox" checked={daylightWideShoulder} onChange={event => {
            setDaylightWideShoulder(event.target.checked); setActivePresetId(null);
          }} /> Wide daylight highlight shoulder
        </label>}
        <label className="block text-[11px] text-slate-500">
          {autoExposure ? 'Exposure compensation' : 'Exposure'} <span className="font-mono">{exposure.toFixed(2)} EV</span>
          <input
            type="range"
            min={-10}
            max={10}
            step={0.01}
            value={exposure}
            onChange={(e) => setExposure(Number(e.target.value))}
            className="block w-full mt-0.5"
          />
        </label>
        <label className="block text-[11px] text-slate-500">
          Render contrast
          <select className="ws-input" value={tone} onChange={event => setTone(event.target.value as typeof tone)}>
            <option value="soft">Soft</option>
            <option value="balanced">Balanced</option>
            <option value="crisp">Crisp</option>
            <option value="high-contrast">High contrast (AgX)</option>
            <option value="pbr-neutral">Khronos PBR Neutral</option>
          </select>
        </label>
        <NumberField label="Highlight glow" unit="%" value={highlightGlow} min={0} max={100} precision={0}
          onChange={value => { setHighlightGlow(value); setActivePresetId(null); }} />
        <p className="text-[11px] text-slate-500">Softens bright highlights in still images. 0 turns the effect off.</p>
        <label className="flex items-center gap-2 text-[11px] text-slate-500">
          <input
            type="checkbox"
            checked={whiteBalanceKelvin !== undefined}
            onChange={e => {
              setWhiteBalanceKelvin(e.target.checked ? (timeOfDay === 'night' ? 4100 : 6500) : undefined);
              if (e.target.checked) setMeterWhiteBalance(false);
            }}
          />
          Custom render white balance
        </label>
        {engine !== 'eevee' && <label className="flex items-center gap-2 text-[11px] text-slate-500">
          <input type="checkbox" checked={meterWhiteBalance} onChange={e => {
            setMeterWhiteBalance(e.target.checked);
            if (e.target.checked) setWhiteBalanceKelvin(undefined);
          }} />
          Meter white balance from the room
        </label>}
        {engine !== 'eevee' && meterWhiteBalance && whiteBalanceKelvin === undefined && (
          <NumberField label="White-balance correction" unit="%" value={whiteBalanceCorrectionPercent}
            min={0} max={100} precision={0} onChange={setWhiteBalanceCorrectionPercent} />
        )}
        {timeOfDay === 'night' && whiteBalanceKelvin === undefined && !meterWhiteBalance && (
          <>
            <NumberField label="Keep fixture warmth" unit="%" value={fixtureWarmthPercent}
              min={0} max={100} precision={0} onChange={setFixtureWarmthPercent} />
            <p className="text-[11px] text-slate-500">Lower values correct more of the warm cast from active fixtures. The default keeps 15%.</p>
          </>
        )}
        {whiteBalanceKelvin !== undefined && (
          <>
            <NumberField label="White balance" unit="K" value={whiteBalanceKelvin}
              min={2500} max={10000} precision={0} onChange={setWhiteBalanceKelvin} />
            <NumberField label="White balance tint" unit="" value={whiteBalanceTint}
              min={-50} max={50} precision={0} onChange={setWhiteBalanceTint} />
            <p className="text-[11px] text-slate-500">Temperature adjusts warm and cool tones. Tint corrects green or magenta casts.</p>
          </>
        )}
        {engine === 'eevee' && <label className="mt-2 flex items-start gap-2 text-[11px] text-slate-600">
          <input type="checkbox" checked={eeveeIndirect} onChange={event => setEeveeIndirect(event.target.checked)} />
          <span>Bounced light and reflections <span className="text-slate-500">(slower)</span></span>
        </label>}
        {engine === 'eevee' && hasUploadedIes && <p className="mt-2 text-[11px] text-slate-600">
          Choose Cycles to render the uploaded IES distribution. EEVEE uses the fixture’s default light shape.
        </p>}
      {recentJobs.some(j => j.status === 'done' && j.payload?.lighting && !j.payload.previewFallback) && (
        <RenderGroup title="Lighting from past renders">
          {recentJobs.filter(j => j.status === 'done' && j.payload?.lighting && !j.payload.previewFallback).map(j => (
            <div key={j.id} className="space-y-1 border-b border-slate-200 pb-2 text-xs">
              <p>{new Date(j.createdAt).toLocaleString()} · {j.payload?.lighting?.timeOfDay} · {j.kind}</p>
              <div className="flex flex-wrap gap-1">
                {j.status === 'done' && !j.payload?.previewFallback && j.payload?.lighting &&
                  (j.kind === 'still_hd' || j.kind === 'still_fhd' || j.kind === 'still_4k') && (
                  <button type="button" className="px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50"
                    data-testid="render-use-lighting" onClick={() => applyJobLighting(j)}
                    title="Apply this lighting and engine to the current shot">
                    Use lighting
                  </button>
                )}
                {j.status === 'done' && j.kind.startsWith('still_') && roomId && j.payload?.roomId === roomId &&
                  engine !== 'eevee' && !j.payload.previewFallback && backdrop && j.payload.lighting?.backdropHdri === backdrop &&
                  !j.payload.lighting.independentBackdropExposure && !j.payload.lighting.protectBackdropHighlights &&
                  j.payload.meteredExposure != null && Number.isFinite(j.payload.meteredExposure) && (
                  <button type="button" className="ws-btn" data-testid="render-use-fixed-backdrop-exposure"
                    onClick={() => {
                      const lighting = j.payload!.lighting!;
                      const effectiveEv = (lighting.backdropExposure ?? 0) + j.payload!.meteredExposure!;
                      setBackdropExposure(Math.max(-BACKDROP_EXPOSURE_LIMIT_EV, Math.min(BACKDROP_EXPOSURE_LIMIT_EV, effectiveEv)));
                      setIndependentBackdropExposure(true);
                      setActivePresetId(null);
                    }}>Set fixed backdrop from this still</button>
                )}
                {j.status === 'done' && roomId && j.payload?.roomId === roomId && timeOfDay !== 'night' &&
                  j.payload.lighting?.timeOfDay === timeOfDay && j.payload.lighting.hdri === environment &&
                  j.payload.lighting.backdropHdri === backdrop && j.payload.resolvedDaylightBalance &&
                  j.payload.resolvedWhiteBalance && (
                  <button type="button" className="ws-btn" onClick={() => {
                    const { resolvedDaylightBalance: levels, resolvedWhiteBalance: white } = j.payload ?? {};
                    if (!levels || !white) return;
                    setHdriStrength(levels.hdriStrength);
                    setDayFixtureOutput(levels.fixtureOutputPercent);
                    setWhiteBalanceKelvin(white.kelvin);
                    setWhiteBalanceTint(white.tint);
                    setBalanceDaylight(false);
                    setMeterWhiteBalance(false);
                    const ev = j.payload?.meteredExposure;
                    if (ev !== undefined && Number.isFinite(ev)) {
                      if (autoExposure) previousExposure.current.compensation = exposure;
                      previousExposure.current.manual = ev;
                      setAutoExposure(false);
                      setExposure(ev);
                    }
                    setActivePresetId(null);
                  }}>Use measured daylight setup</button>
                )}
                {j.status === 'done' && roomId && j.payload?.roomId === roomId && timeOfDay !== 'night' &&
                  j.payload.lighting?.hdri === environment && j.payload.resolvedDaylightBalance && (
                  <button type="button" className="ws-btn" onClick={() => {
                    const levels = j.payload?.resolvedDaylightBalance;
                    if (!levels) return;
                    setHdriStrength(levels.hdriStrength);
                    setDayFixtureOutput(levels.fixtureOutputPercent);
                    setBalanceDaylight(false);
                    setActivePresetId(null);
                  }}>Use balanced light levels</button>
                )}
                {j.status === 'done' && roomId && j.payload?.roomId === roomId &&
                  (j.payload.lighting?.meterWhiteBalance ? j.payload.lighting.timeOfDay === timeOfDay : timeOfDay === 'night') &&
                  j.payload.resolvedWhiteBalance && (
                  <button type="button" className="ws-btn" onClick={() => {
                    const balance = j.payload?.resolvedWhiteBalance;
                    if (!balance) return;
                    setWhiteBalanceKelvin(balance.kelvin);
                    setWhiteBalanceTint(balance.tint);
                    setMeterWhiteBalance(false);
                    setActivePresetId(null);
                  }}>Use white balance</button>
                )}
                {j.status === 'done' && j.kind.startsWith('still_') && j.payload?.lighting?.autoExposure &&
                  !j.payload.previewFallback && j.payload.roomId === roomId && roomId &&
                  j.payload.meteredExposure != null && Number.isFinite(j.payload.meteredExposure) && (
                  <button type="button" className="ws-btn" data-testid="render-lock-metered-exposure"
                    aria-label={'Use measured exposure ' + j.payload.meteredExposure.toFixed(2) + ' EV'}
                    title="Use this measured EV and keep the still's night highlight roll-off"
                    onClick={() => {
                      const ev = j.payload!.meteredExposure!;
                      if (autoExposure) previousExposure.current.compensation = exposure;
                      previousExposure.current.manual = ev;
                      if (timeOfDay === 'night' && j.payload?.lighting?.timeOfDay === 'night') {
                        setNightHighlightRolloff(j.payload.lighting.nightHighlightRolloff ?? true);
                      }
                      setAutoExposure(false); setExposure(ev); setActivePresetId(null);
                      toast.success('Manual exposure set to ' + ev.toFixed(2) + ' EV');
                    }}><LockClosedIcon className="size-4" /></button>
                )}
              </div>
            </div>
          ))}
        </RenderGroup>
      )}
      </RenderGroup>
      {activeRoom && <RenderGroup title="3D preview & walkthrough"><PreviewLighting room={activeRoom} /></RenderGroup>}
      {framePreview && (sunPick || (presentationFill && softbox)) && framePreview}
    </section>
  );
  return (
    <section key="render" className={panelClass}
      data-testid={isMobile ? 'render-panel-mobile' : 'render-panel'}
    >
      {tabs}
      <div className="mb-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <strong className="truncate">{activeRoom?.name ?? 'Interior still'}</strong>
          {!usingLocal && balance !== undefined && <span className="shrink-0 text-[11px] text-slate-500">{balance} credits</span>}
        </div>
        <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2">
          Render stills on
          <select className="ws-input w-full min-w-0" value={renderDestination}
            disabled={enqueue.isPending || clientRenderBusy}
            onChange={event => setRenderDestination(event.target.value === 'local' ? 'local' : 'server')}>
            <option value="server">Render server</option>
            <option value="local">This computer</option>
          </select>
        </label>
        {usingLocal && <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex flex-wrap items-center gap-2">
              Worker pairing code
              <input className="ws-input max-w-52" type="password" autoComplete="off" value={workerCode}
                disabled={enqueue.isPending || clientRenderBusy || checkingLocal}
                onChange={event => { setWorkerCode(event.target.value); setLocalHealth(undefined); }} />
            </label>
            <button type="button" className="ws-btn" disabled={checkingLocal || !workerCode.trim() || enqueue.isPending || clientRenderBusy}
              onClick={() => void connectLocalWorker()}>{checkingLocal ? 'Checking…' : 'Connect worker'}</button>
          </div>
          <p role="status">{localHealth
            ? `${localHealth.version} · Cycles ${localHealth.cyclesDevice.toUpperCase()}${localHealth.busy ? ' · Busy' : ' · Ready'}`
            : 'Start the Lamna local render worker and enter the pairing code from its console.'}</p>
          <p>Local HD, FHD, and 4K PNG stills use no render credits. Panoramas and Blender or EXR files use the render server.</p>
        </>}
        <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2">
          Still camera
          <select aria-label="Still camera" className="ws-input w-full min-w-0" value={cameraMode} onChange={e => {
            setStillCamera(e.target.value);
            if (e.target.value === 'photo') setKeepVerticals(true);
          }}>
            <option value="viewport">Current designer view</option>
            <option value="photo">Interior photograph</option>
            <option value="furniture">Frame all furnishings</option>
            <option value="lighting">Fixtures & furnishings</option>
            {detailCabinets.length > 0 && <optgroup label="Cabinet close-ups">
              {detailCabinets.map(module => <option key={module.id} value={`detail:${module.id}`}>
                Unit {unitNumbers?.get(module.id)} · {moduleDisplayName(module)}
              </option>)}
            </optgroup>}
            {savedViews.length > 0 && <optgroup label="Saved views">
              {savedViews.map(view => <option key={view.id} value={`saved:${view.id}`}>{view.name}</option>)}
            </optgroup>}
          </select>
        </label>
        {savedView && <>
          <NumberField label="Saved camera vertical field of view" unit="°"
            value={savedView.fov} min={10} max={120} step={0.5} precision={1} disabled={workflowLocked}
            onChange={fov => useDesignStore.getState().updateCameraBookmark(savedView.id, { fov })} />
          <SavedCameraPoseFields view={savedView} disabled={workflowLocked} />
        </>}
        <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2">
          Still format
          <select aria-label="Still format" className="ws-input w-full min-w-0" value={stillFormat} onChange={event => setStillFormat(event.target.value as StillFormat)}>
            <option value="landscape">Landscape (16:9)</option>
            <option value="portrait" disabled={showCpuPreviewDefault}>Portrait (9:16)</option>
            <option value="square" disabled={showCpuPreviewDefault}>Square (1:1)</option>
          </select>
        </label>
        {photorealDefault && (
          <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2">
            Still quality
            <select className="ws-input w-full min-w-0"
              value={engine === 'eevee' ? 'fast' : cyclesQuality}
              onChange={event => {
                const quality = event.target.value;
                if (quality === 'fast') setEngine('eevee');
                else {
                  if (engine === 'eevee') setEngine(preferredCyclesEngine);
                  setCyclesQuality(quality === 'detailed' || quality === 'proof' ? quality : 'standard');
                }
                setActivePresetId(null);
              }}>
              <option value="fast">Fast · EEVEE</option>
              <option value="proof" title="12 samples">Lighting proof · Cycles</option>
              <option value="standard">Path traced · Cycles</option>
              <option value="detailed" title="256 samples">High detail · Cycles</option>
            </select>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium hover:bg-slate-50" onClick={onFramingPreview} disabled={framingBusy}>
            {framingBusy ? 'Preparing framing…' : 'Preview still framing'}
          </button>
          <SaveViewButton className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50" />
        </div>
        {refractedShadowsControl}
        {framePreview}
      </div>
      {refrigeratorClashes.map(item => <p key={item.id} role="status" className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
        {placedFurnitureModel(item)?.name ?? 'Refrigerator'} overlaps a worktop. Check its position in the Outliner.
      </p>)}
      {activeRoom && misalignedWorktops.map(({ top, index, overlapMm, gapMm, fitTopZ, modeledSupport }) =>
        <div key={top.id} className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
          <span role="status">Worktop {index + 1} ({top.material}) sits {gapMm > 0
            ? `${Math.round(gapMm)} mm above`
            : `${Math.round(overlapMm)} mm inside`} its {modeledSupport ? 'modeled support' : 'supporting cabinets'}.</span>
          <button type="button" className="ws-btn" disabled={workflowLocked}
            aria-label={`Fit worktop ${index + 1} to ${modeledSupport ? 'support' : 'cabinets'}`}
            onClick={() => updateWorktop(activeRoom.id, top.id, { topZ: fitTopZ })}>
            {modeledSupport ? 'Fit to support' : 'Fit to cabinets'}
          </button>
        </div>)}
      {activeRoom && misalignedAccessories.map(({ item, clearanceMm, kind }) => {
        const name = placedFurnitureModel(item)?.name ?? 'Accessory';
        const distance = Math.round(Math.abs(clearanceMm) * 10) / 10;
        return <div key={item.id} data-surface-contact={item.id} className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
          <span role="status">{kind === 'rail' ? `${name} is ${distance} mm from its seated rail position.`
            : `${name} sits ${distance} mm ${clearanceMm > 0 ? 'above' : 'below'} its support.`}</span>
          <button type="button" className="ws-btn" disabled={workflowLocked}
            aria-label={kind === 'rail' ? `Hang ${name} on rod` : `Rest ${name} on surface`}
            onClick={() => {
              const store = useDesignStore.getState();
              const room = store.state.rooms.find(candidate => candidate.id === activeRoom.id);
              const current = room?.decor?.find(candidate => candidate.id === item.id);
              if (!room || !current || store.workflowLocked) return;
              const adjustment = renderAccessoryClearance(room, current);
              if (adjustment?.kind === kind) store.updateDecor(room.id, current.id, adjustment.fit);
            }}>
            {kind === 'rail' ? 'Hang on rod' : 'Rest on surface'}
          </button>
        </div>;
      })}
      {activeRoom && <RenderLaminateCoverage room={activeRoom} />}
      {activeRoom && <RenderLegacyFinishes room={activeRoom} locked={workflowLocked} />}
      <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px]" data-testid="render-client-presentation-cta">
        {photorealDefault ? (
          <>
            <p className="font-semibold text-slate-700">Render still</p>
            <span className="sr-only" data-testid="render-eevee-still-cta">
              HD still
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5 [&_button]:grow [&_button]:justify-center [&_button]:px-2">
              <button
                type="button"
                disabled={clientRenderBusy || enqueue.isPending || !canAffordHd}
                onClick={onHdStill}
                className={`inline-flex rounded-md bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 ${isMobile ? 'w-full justify-center py-2.5 text-xs' : ''}`}
                data-testid="render-hd-still-btn"
              >
                {clientRenderBusy ? 'Queueing…' : `HD still (${fmtCr(stillHdCost)})`}
              </button>
              <button
                type="button"
                disabled={clientRenderBusy || enqueue.isPending || !canAffordFhd}
                onClick={() => onEnqueue('still_fhd')}
                className="inline-flex rounded-md border border-emerald-600 bg-white px-3 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
              >
                FHD ({fmtCr(stillFhdCost)})
              </button>
              <button
                type="button"
                disabled={clientRenderBusy || enqueue.isPending || !canAffordStill}
                onClick={() => onEnqueue('still_4k')}
                className="inline-flex rounded-md border border-emerald-600 bg-white px-3 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
              >
                4K ({fmtCr(stillCost)})
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="font-semibold text-slate-800">Preview — viewport grab</p>
            <span className="sr-only" data-testid="render-ai-viewport-cta">
              Preview
            </span>
            <p className="mt-0.5">
              Capture the live 3D view for free. Check worker setup for photoreal stills.
            </p>
            <div className={`mt-2 flex flex-wrap gap-2 ${isMobile ? 'flex-col' : ''}`}>
              <button
                type="button"
                disabled={aiRenderBusy}
                onClick={() => onViewport('preview')}
                className={`inline-flex rounded-md bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-900 disabled:opacity-50 ${isMobile ? 'w-full justify-center py-2.5 text-xs' : ''}`}
                data-testid="render-ai-viewport-btn"
              >
                {aiRenderBusy ? 'Capturing…' : 'Preview (free)'}
              </button>
            </div>
          </>
        )}
        {renderSceneCount > 0 ? (
          <button
            type="button"
            onClick={() => setRenderSlideshowOpen(true)}
            className={`mt-2 inline-flex rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-slate-50 ${isMobile ? 'w-full justify-center py-2' : ''}`}
            data-testid="render-scene-slideshow-open"
          >
            Present {renderSceneCount} render scene{renderSceneCount === 1 ? '' : 's'}
          </button>
        ) : null}
      </div>
      {showFailureBanner && !showWorkerBanner ? (
        <div className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-[11px] text-red-900">
          <p className="font-semibold">Recent renders failing</p>
          <p className="mt-0.5">
            Last {recentFailures} jobs failed. Check worker logs or retry after fixing{' '}
            <code className="font-mono">BLENDER_PATH</code> / Redis.
          </p>
        </div>
      ) : null}
      <RenderGroup title={`Recent jobs (${recentJobs.length})${recentJobs[0] ? " · " + recentJobs[0].status : ""}`}>
        {jobs.isLoading ? (
          <p className="text-sm text-slate-400">Loading...</p>
        ) : (jobs.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-400">No render jobs yet.</p>
        ) : (
          <ul className="space-y-1 max-h-56 overflow-auto">
            {(jobs.data ?? []).map((j) => (
              <li
                key={j.id}
                className="flex flex-col gap-1 text-xs border border-slate-100 rounded px-2 py-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-slate-500 truncate" title={j.id}>
                    {j.kind === 'ai_viewport'
                      ? j.payload?.intent === 'enhance'
                        ? 'AI enhance'
                        : 'Preview'
                      : j.kind}{' '}
                    · {new Date(j.createdAt).toLocaleString()}
                    {j.payload?.lighting?.whiteBalanceKelvin && ` · WB ${j.payload.lighting.whiteBalanceKelvin} K`}
                    {j.payload?.lighting?.whiteBalanceKelvin && j.payload.lighting.whiteBalanceTint != null &&
                      ` · Tint ${j.payload.lighting.whiteBalanceTint}`}
                    {j.payload?.resolvedWhiteBalance &&
                      <span data-testid="render-resolved-white-balance">
                        {' · Auto WB '}{j.payload.resolvedWhiteBalance.kelvin} K · Tint {j.payload.resolvedWhiteBalance.tint}
                      </span>}
                    {j.payload?.lighting?.tone && ` · ${j.payload.lighting.tone} contrast`}
                    {j.payload?.meteredExposure !== undefined &&
                      <span data-testid="render-metered-exposure"> · Auto exposure {j.payload.meteredExposure.toFixed(2)} EV</span>}
                    {j.payload?.resolvedDaylightBalance &&
                      <span data-testid="render-resolved-daylight-balance">
                        {' · Sky '}{j.payload.resolvedDaylightBalance.hdriStrength.toFixed(2)}×
                        {' · Room lights '}{j.payload.resolvedDaylightBalance.fixtureOutputPercent}%
                      </span>}
                    {j.status === 'done' && j.payload?.lighting?.balanceDaylight &&
                      !j.payload.resolvedDaylightBalance && ' · Daylight balance unavailable'}
                    {j.payload?.softboxMeter &&
                      <span data-testid="render-metered-softbox"> · Softbox {j.payload.softboxMeter.watts.toLocaleString(undefined, { maximumSignificantDigits: 3 })} W ({j.payload.softboxMeter.mode === 'manual' ? 'manual fallback' : j.payload.softboxMeter.mode})</span>}
                    {j.status === 'done' && j.kind.startsWith('still_') && j.payload?.lighting?.autoExposure &&
                      !j.payload.previewFallback && j.payload.meteredExposure === undefined && ' · Auto exposure unavailable'}
                    {j.payload?.lighting?.sunDiameterDeg && ` · ${j.payload.lighting.sunDiameterDeg}° sun`}
                    {j.payload?.lighting?.cyclesDetail && j.kind !== 'panorama_360' && ` · High detail`}
                    {j.payload?.lighting?.cyclesProof && !j.payload.lighting.cyclesDetail && j.kind.startsWith('still_') && ' · Lighting proof'}
                    {j.status === 'done' && j.payload?.renderCompute && (
                      <span data-testid="render-compute">
                        {' · '}{j.payload.renderCompute === 'eevee' ? 'EEVEE' : j.payload.renderCompute === 'cycles-gpu'
                          ? 'Cycles GPU' : j.payload.engine === 'cycles-gpu' ? 'Cycles CPU fallback' : 'Cycles CPU'}
                      </span>
                    )}
                    {j.payload?.engine === 'eevee' && j.payload?.lighting?.eeveeIndirect !== undefined &&
                      (j.payload.lighting.eeveeIndirect ? ' · Bounced light' : ' · Direct light')}
                    {j.payload?.cameraBookmarkName && ` · ${j.payload.cameraBookmarkName}`}
                    {j.payload?.stillFocus && ` · f/${j.payload.stillFocus.apertureFStop} · ${j.payload.stillFocus.distanceM == null ? 'Auto focus' : `${j.payload.stillFocus.distanceM} m focus`}`}
                    {j.payload?.designRevision != null && ` · Revision ${j.payload.designRevision}`}
                    {!j.payload?.resolvedDaylightBalance && j.payload?.lighting?.fixtureOutputPercent != null && j.payload.lighting.fixtureOutputPercent < 100 &&
                      ` · Room lights ${j.payload.lighting.fixtureOutputPercent}%`}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <span
                      className={`px-2 py-0.5 rounded ${STATUS_TONE[j.status] ?? ''}`}
                      title={j.status === 'failed' && j.error ? j.error : undefined}
                    >
                      {j.status}
                    </span>
                    {j.status === 'running' && j.payload?.nativeProgress && (
                      <span className="text-slate-600" role="status" data-testid="native-render-progress">
                        {j.payload.nativeProgress.phase === 'sampling'
                          ? `Samples ${j.payload.nativeProgress.completed} of up to ${j.payload.nativeProgress.limit}`
                          : { preparing: 'Preparing scene', rendering: 'Rendering image', saving: 'Finishing image' }[j.payload.nativeProgress.phase]}
                      </span>
                    )}
                    {j.payload?.cabinetMapsRefreshed && (
                      <div className="basis-full break-words text-amber-800" data-testid="render-refreshed-cabinet-maps">
                        Cabinet textures were refreshed from the current library. The source still predates saved texture snapshots.
                      </div>
                    )}
                    {!!j.payload?.unavailableSwatches?.length && (
                      <div className="basis-full break-words text-amber-800" data-testid="render-unavailable-swatches">
                        Catalogue photo unavailable for this render: {j.payload.unavailableSwatches.map(
                          ({ id, name }) => name ? `${name} (#${id})` : `#${id}`,
                        ).join(', ')}. Finish appearance is approximate.
                        {j.status === 'done' && !j.payload.previewFallback && j.payload.designVersionId && j.payload.roomId &&
                          j.payload.camera && (j.kind === 'still_hd' || j.kind === 'still_fhd' || j.kind === 'still_4k') && (
                          <span className="flex flex-wrap items-center gap-1">
                            {j.payload.unavailableSwatches.length > 1 &&
                              <select className="ws-input max-w-full" aria-label="Missing finish to recover"
                                value={recoveryTargets[j.id] ?? ''} onChange={e => {
                                  const id = e.target.value ? Number(e.target.value) : undefined;
                                  setRecoveryTargets(prev => ({ ...prev, [j.id]: id }));
                                }}>
                                <option value="">All missing finishes</option>
                                {j.payload.unavailableSwatches.map(({ id, name }) =>
                                  <option key={id} value={id}>{name ? `${name} (#${id})` : `#${id}`}</option>)}
                              </select>}
                            <button type="button" className="ws-input" data-testid="render-recover-finishes"
                              disabled={enqueue.isPending || !credits.data || !canAfford(stillPrice(j.kind, j.payload.engine ?? 'eevee'))}
                              title="Render this saved revision with the selected photos. No charge if a selected photo is still missing."
                              onClick={() => void renderSavedShot(j, { recoverMissingSwatches: true })}>
                              Recover finishes{credits.data && ` · ${fmtCr(stillPrice(j.kind, j.payload.engine ?? 'eevee'))}`}
                            </button>
                          </span>
                        )}
                      </div>
                    )}
                    {j.payload?.previewFallback ? (
                      <span className="text-[10px] text-amber-700" title={j.payload.note}>
                        Preview
                      </span>
                    ) : null}
                    {j.outputUrl && (
                      <>
                        <a
                          href={j.outputUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline"
                        >
                          {j.payload?.aiEnhance?.enhanced ? 'Enhanced' : 'Open'}
                        </a>
                        <a
                          href={j.outputUrl}
                          download={`render-${j.id.slice(-8)}.png`}
                          className="text-slate-600 hover:underline"
                          data-testid="render-download"
                        >
                          Download
                        </a>
                        {j.status === 'done' && j.payload?.shotBlend && (
                          <a href={designApi.getUri({ url: `/render/${encodeURIComponent(j.id)}/export.blend` })}
                            className="text-slate-600 hover:underline">
                            Download Blender file
                          </a>
                        )}
                        {j.status === 'done' && j.payload?.shotExr && (
                          <a href={designApi.getUri({ url: `/render/${encodeURIComponent(j.id)}/export.exr` })}
                            className="text-slate-600 hover:underline">
                            Download raw EXR
                          </a>
                        )}
                      </>
                    )}
                    {j.payload?.aiEnhance?.originalOutputUrl && j.payload.aiEnhance.enhanced && (
                      <a
                        href={j.payload.aiEnhance.originalOutputUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-500 hover:underline"
                      >
                        Raw
                      </a>
                    )}
                    {j.status === 'done' && !j.payload?.previewFallback && j.payload?.roomId && j.payload.camera &&
                      (j.kind === 'still_hd' || j.kind === 'still_fhd' || j.kind === 'still_4k') && (
                        <button
                          type="button"
                          className="px-2 py-0.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          data-testid="render-latest-revision"
                          disabled={enqueue.isPending || !canAfford(stillPrice(j.kind, j.payload.engine ?? 'eevee'))}
                          title="Use this camera, room and lighting with the latest design revision. Standard render credits apply."
                          onClick={() => void renderSavedShot(j)}
                        >
                          Render latest{credits.data && ` · ${fmtCr(stillPrice(j.kind, j.payload.engine ?? 'eevee'))}`}
                        </button>
                      )}
                    {photorealDefault && j.status === 'done' && !j.payload?.previewFallback && j.payload?.designVersionId &&
                      (j.payload.engine ?? 'eevee') === 'eevee' && j.payload.roomId && j.payload.camera &&
                      (j.kind === 'still_hd' || j.kind === 'still_fhd' || j.kind === 'still_4k') && (
                        <button type="button" className="px-2 py-0.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          data-testid="render-original-cycles"
                          disabled={enqueue.isPending || !canAfford(stillPrice(j.kind, preferredCyclesEngine))}
                          title="Path trace this saved revision with the original camera and lighting"
                          onClick={() => void renderSavedShot(j, { engine: preferredCyclesEngine })}>
                          Render in Cycles{credits.data && ` · ${fmtCr(stillPrice(j.kind, preferredCyclesEngine))}`}
                        </button>
                      )}
                    {photorealDefault && j.status === 'done' && !j.payload?.previewFallback && j.payload?.designVersionId &&
                      j.payload.roomId && j.payload.camera && j.payload.engine && j.payload.engine !== 'eevee' &&
                      j.payload.lighting?.cyclesProof && !j.payload.lighting.cyclesDetail &&
                      (j.kind === 'still_hd' || j.kind === 'still_fhd' || j.kind === 'still_4k') && (
                        <>
                          <button type="button" className="px-2 py-0.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            data-testid="render-proof-final"
                            disabled={enqueue.isPending || !canAfford(stillPrice(j.kind, j.payload.engine))}
                            title="Render the same revision and camera in High Detail with the proof's recorded lighting and white balance"
                            onClick={() => void renderSavedShot(j, { finalizeLightingProof: true })}>
                            Render High Detail{credits.data && ` · ${fmtCr(stillPrice(j.kind, j.payload.engine))}`}
                          </button>
                          <button type="button" className="px-2 py-0.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            data-testid="render-proof-final-capture"
                            disabled={enqueue.isPending || !canAfford(stillPrice(j.kind, j.payload.engine))}
                            title="Keep the packed Blender scene and scene-linear EXR from the same High Detail render"
                            onClick={() => void renderSavedShot(j, { finalizeLightingProof: true, captureArtifacts: true })}>
                            High Detail + Blender and EXR{credits.data && ` · ${fmtCr(stillPrice(j.kind, j.payload.engine))}`}
                          </button>
                        </>
                      )}
                    {j.payload?.destination === 'local' && j.status === 'running' && (
                      <button type="button" className="ws-btn" disabled={checkingResult || !workerCode.trim()}
                        onClick={() => {
                          setCheckingResult(true);
                          void finishLocalRender(j.id, workerCode).then(() => toast.success('Local render saved to this project'))
                            .catch(error => toast.error(formatUserFacingError(error, 'Could not collect the local render')))
                            .finally(() => { setCheckingResult(false); void jobs.refetch(); });
                        }}>Check local result</button>
                    )}
                    {j.status === 'failed' && j.kind !== 'ai_viewport' && (
                      <button
                        type="button"
                        disabled={retryJob.isPending || !j.payload}
                        onClick={() => onRetryFailed(j.id)}
                        className="px-2 py-0.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                        title={
                          j.payload
                            ? 'Re-run with stored job settings (credits charged again)'
                            : 'Legacy job — no stored payload; enqueue a new render from the controls above'
                        }
                      >
                        {j.payload?.destination === 'local' ? 'Retry on render server' : 'Retry'}
                      </button>
                    )}
                    {j.status === 'done' && !j.payload?.previewFallback && j.payload?.sourceStillId && j.outputUrl && (
                      <button type="button" className="px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50"
                        data-testid="render-compare-revisions" onClick={() => setCompareStill({ shot: j })}>
                        Compare revisions
                      </button>
                    )}
                    {(comparableStills.get(stillKeys.get(j.id) ?? '')?.length ?? 0) > 1 && (
                      <button type="button" className="px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50"
                        data-testid="render-compare-lighting" onClick={() => setCompareStill({ shot: j,
                          alternatives: comparableStills.get(stillKeys.get(j.id) ?? '')?.filter(other => other.id !== j.id),
                        })}>
                        Compare lighting
                      </button>
                    )}
                  </div>
                </div>
                {j.payload?.aiEnhance?.enhanced && j.outputUrl && j.payload.aiEnhance.originalOutputUrl ? (
                  <div className="flex gap-1 items-center">
                    <img
                      src={j.payload.aiEnhance.originalOutputUrl}
                      alt="Raw render"
                      className="h-14 w-20 object-cover rounded border border-slate-200"
                      title="Blender raw"
                    />
                    <span className="text-slate-400">→</span>
                    <img
                      src={j.outputUrl}
                      alt="AI enhanced"
                      className="h-14 w-20 object-cover rounded border border-emerald-300"
                      title={`Enhanced (${j.payload.aiEnhance.note ?? 'ai'})`}
                    />
                  </div>
                ) : null}
                {j.status === 'done' && j.kind === 'still_4k' && j.outputUrl ? (
                  <>
                    <RenderModelCompare renderUrl={j.outputUrl} compact />
                    <RenderRefineBlock
                    job={j}
                    onRefine={(maskBase64, prompt) =>
                      refineJob.mutate(
                        { jobId: j.id, maskBase64, prompt },
                        {
                          onSuccess: () => toast.success('Refine preview ready'),
                          onError: () => toast.error('Refine failed'),
                        }
                      )
                    }
                    onAccept={(accept) =>
                      acceptRefine.mutate(
                        { jobId: j.id, accept },
                        {
                          onSuccess: () =>
                            toast.success(accept ? 'Refined render accepted' : 'Refine discarded'),
                          onError: () => toast.error('Could not update refine'),
                        }
                      )
                    }
                    busy={refineJob.isPending || acceptRefine.isPending}
                  />
                  </>
                ) : null}
                {j.status === 'failed' && j.error ? (
                  <p className="text-[10px] text-red-700 leading-snug line-clamp-3" title={j.error}>
                    {j.error}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </RenderGroup>
      <RenderGroup title="Saved room settings">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="ws-btn" disabled={!roomId || workflowLocked || savingRoomLighting}
            onClick={() => void saveRoomSetup()}>{savingRoomLighting ? 'Saving…' : 'Save room render settings'}</button>
          {(nearClipM !== undefined || savedSetup?.stillFraming?.nearClipM !== undefined) &&
            <button type="button" className="ws-btn" disabled={!roomId || workflowLocked || savingRoomLighting}
              onClick={() => void saveRoomSetup('framing')}>Save framing only</button>}
          {savedSetup && roomId && <button type="button" className="ws-btn"
            onClick={() => applyRoomSetup(savedSetup, roomId)}>Restore room render settings</button>}
        </div>
      </RenderGroup>
      {activeRoom && <RenderAppearanceControls key={activeRoom.id} room={activeRoom} designId={designId} locked={workflowLocked} />}
      <h3 className="pb-2 pt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Advanced settings</h3>
      {(invalidClip || invalidFocus) && (
        <p role="alert" className="pb-2 text-xs text-red-700">
          Check Camera &amp; focus. {invalidClip ? clipError : 'Enter a focus distance between 0.25 and 50 m, or leave it blank.'}
        </p>
      )}
      <RenderGroup title="Camera & focus">
        <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <input type="checkbox" checked={keepVerticals} onChange={e => setKeepVerticals(e.target.checked)} />
          Keep verticals straight in stills
        </label>
        <label className="block text-[11px] text-slate-500">
          Foreground clip (m)
          <input type="number" min={.05} max={15} step="any" className="ws-input" value={foregroundClip}
            onChange={event => setForegroundClip(event.target.value)} placeholder="Standard view"
            aria-invalid={invalidClip} />
          Hide part of the foreground in this still. Clipped objects still cast shadows and appear in reflections.
        </label>
        {!showCpuPreviewDefault && (
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] text-slate-500">
              Camera aperture
              <select aria-label="Camera aperture" className="ws-input" value={aperture} onChange={e => {
                setAperture(Number(e.target.value));
                if (e.target.value === '0') setPickFocus(false);
              }}>
                <option value={0}>Keep everything sharp</option>
                {[1.4, 2, 2.8, 4, 5.6, 8, 11, 16].map(value =>
                  <option key={value} value={value}>f/{value}</option>)}
              </select>
            </label>
            {aperture > 0 && (
              <label className="block text-[11px] text-slate-500">
                Focus distance (m)
                <input type="number" min={.25} max={50} step={.01} className="ws-input"
                  value={focusDistance} onChange={e => setFocusDistance(e.target.value)}
                  placeholder="Auto · camera target" aria-invalid={invalidFocus} />
              </label>
            )}
          </div>
        )}
      </RenderGroup>
      <RenderGroup title="Engine & output files">
        <div className="mb-3">
          <label className="block text-[11px] text-slate-500 mb-1">Engine</label>
          <div className="flex gap-1">
            {([
              { id: 'eevee' as const, label: 'EEVEE', mult: '×1' },
              { id: 'cycles-gpu' as const, label: 'Cycles GPU', mult: '×1.5' },
              { id: 'cycles-cpu' as const, label: 'Cycles CPU', mult: '×2' },
            ] as const).map((e) => {
              const c = usingLocal ? undefined : credits.data?.pricing?.still[e.id];
              return (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setEngine(e.id)}
                  className={`flex-1 text-[11px] py-1 rounded border ${
                    engine === e.id
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                  title={
                    e.id === 'cycles-gpu'
                      ? 'Path traced on a compatible GPU, or on CPU when the worker has no compatible GPU'
                      : c !== undefined
                        ? `4K still: ${fmtCr(c)}`
                        : undefined
                  }
                >
                  {e.label}{' '}
                  <span className="opacity-70">
                    {e.mult}
                    {c !== undefined ? ` · 4K: ${fmtCr(c)}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
          {!usingLocal && engine === 'cycles-gpu' && health?.cyclesDevice === 'cpu' && (
            <p className="mt-2 text-[11px] text-slate-600" role="status">
              GPU acceleration is unavailable for this render. Cycles will use the CPU, so stills may take longer.
            </p>
          )}
          {!usingLocal && engine === 'cycles-gpu' && health?.cyclesDevice === 'mixed' && (
            <p className="mt-2 text-[11px] text-slate-600" role="status">
              The render queue has GPU and CPU workers. This still may run on either device.
            </p>
          )}
          {engine !== 'eevee' && <label className="mt-2 flex items-start gap-2 text-[11px] text-slate-600">
            <input type="checkbox" checked={cyclesDetail} onChange={event => {
              setCyclesQuality(event.target.checked ? 'detailed' : 'standard');
              setActivePresetId(null);
            }} />
            <span>High detail for stills <span className="text-slate-500">(slower, more light samples and bounces)</span></span>
          </label>}
        </div>
        {refractedShadowsControl}
        {canKeepBlend && (
          <label className="mt-2 flex items-center gap-2" title="Save the Cycles scene with its textures. Lamna applies still highlight roll-off when encoding the PNG.">
            <input type="checkbox" checked={keepBlend} onChange={event => setKeepBlend(event.target.checked)} />
            Keep Blender file
          </label>
        )}
        {canKeepBlend && keepBlend && (
          <label className="ml-5 mt-2 flex items-center gap-2" title="32-bit scene-linear beauty before denoising, compositing or grading. Requires Blender 5.1 or newer.">
            <input type="checkbox" checked={keepSceneLinear} onChange={event => setKeepSceneLinear(event.target.checked)} />
            Keep raw EXR
          </label>
        )}
        {engine !== 'eevee' && (
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" checked={photographicProfile}
              onChange={event => setPhotographicProfile(event.target.checked)} />
            Photographic interior v1 · Preview
          </label>
        )}
        {!photorealDefault && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="render-still-hd"
              onClick={() => onEnqueue('still_hd')}
              disabled={enqueue.isPending || !canAffordHd}
              className="flex-1 min-w-[6rem] text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
            >
              HD still <span className="text-xs opacity-80">({fmtCr(stillHdCost)})</span>
            </button>
            <button
              type="button"
              data-testid="render-still-fhd"
              onClick={() => onEnqueue('still_fhd')}
              disabled={enqueue.isPending || !canAffordFhd}
              className="flex-1 min-w-[6rem] text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
            >
              FHD still <span className="text-xs opacity-80">({fmtCr(stillFhdCost)})</span>
            </button>
            <button
              onClick={() => onEnqueue('still_4k')}
              disabled={enqueue.isPending || !canAffordStill}
              className="flex-1 text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
              title={!canAffordStill && stillCost !== undefined && balance !== undefined ? `Need ${stillCost} credits (${balance} available)` : undefined}
            >
              4K still <span className="text-xs opacity-80">({fmtCr(stillCost)})</span>
            </button>
          </div>
        )}
      </RenderGroup>
      <h3 className="pb-2 pt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-500">More options</h3>
      <RenderGroup title="Preview & AI enhancement">
        <div
          className="mb-3 rounded-md border border-violet-200 bg-white p-3 text-[11px] text-violet-950"
          data-testid={photorealDefault ? 'render-preview-enhance-row' : 'render-eevee-still-cta'}
        >
          <p className="font-semibold text-violet-900">Preview and AI enhance</p>
          <p className="mt-0.5">
            {enhanceReady
              ? 'AI enhance charges only when the provider returns an image. The original stays next to the result.'
              : 'AI enhance is off until RENDER_AI_ENHANCE, LAMNAPLUS_WEBHOOK_SECRET, and a provider other than sharp are set. No local tone fallback.'}
          </p>
          <div className={`mt-2 flex flex-wrap gap-2 ${isMobile ? 'flex-col' : ''}`}>
            {photorealDefault ? (
              <button
                type="button"
                disabled={aiRenderBusy}
                onClick={() => onViewport('preview')}
                className="inline-flex rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                data-testid="render-ai-viewport-btn"
              >
                {aiRenderBusy ? 'Capturing…' : 'Preview (free)'}
              </button>
            ) : null}
            <button
              type="button"
              disabled={aiRenderBusy || !enhanceReady || !canAffordAiViewport}
              onClick={() => onViewport('enhance')}
              title={
                enhanceReady
                  ? undefined
                  : 'Needs RENDER_AI_ENHANCE, LAMNAPLUS_WEBHOOK_SECRET, and a provider other than sharp'
              }
              className="inline-flex rounded-md bg-violet-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
              data-testid="render-ai-enhance-btn"
            >
              {enhanceReady ? `AI enhance (${fmtCr(aiViewportCost)})` : 'AI enhance unavailable'}
            </button>
          </div>
        </div>
        <div className="mb-3 rounded-md border border-violet-200 bg-violet-50/60 p-3 space-y-2" data-testid="render-style-reference">
          <p className="text-[11px] font-medium text-violet-950">Style reference (AI enhance)</p>
          <input
            type="text"
            value={stylePrompt}
            onChange={(e) => setStylePrompt(e.target.value)}
            placeholder="e.g. warm Scandinavian kitchen, soft daylight…"
            className="w-full text-[11px] border border-violet-200 rounded px-2 py-1 bg-white"
            data-testid="render-style-prompt"
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer rounded border border-violet-300 bg-white px-2 py-1 text-[10px] hover:bg-violet-100/50">
              {referenceImageDataUrl ? 'Change reference' : 'Upload reference image'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => onReferenceFile(e.target.files?.[0] ?? null)}
                data-testid="render-reference-upload"
              />
            </label>
            {referenceImageDataUrl ? (
              <>
                <img
                  src={referenceImageDataUrl}
                  alt="Style reference"
                  className="h-10 w-14 object-cover rounded border border-violet-200"
                />
                <button
                  type="button"
                  className="text-[10px] text-violet-700 underline"
                  onClick={() => setReferenceImageDataUrl(null)}
                >
                  Clear
                </button>
              </>
            ) : (
              <span className="text-[10px] text-violet-800/80">Optional mood board · max 400 KB</span>
            )}
          </div>
        </div>
        <label className="mb-3 flex items-center gap-2 text-[11px] text-slate-600">
          <input
            type="checkbox"
            checked={useProjectMaterials}
            onChange={(e) => setUseProjectMaterials(e.target.checked)}
            data-testid="render-use-project-materials"
          />
          Use project materials in AI enhance
        </label>
      </RenderGroup>
      <RenderGroup title="360° panoramas & tours">
        <p className="text-xs text-slate-600">Panoramas run on the render server.</p>
        <div className="mb-3">
          <label className="block text-[11px] text-slate-500 mb-1">Panorama resolution</label>
          <div className="flex gap-1">
            {(['4k', '6k', '8k'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setPanoRes(r)}
                className={`flex-1 text-[11px] py-1 rounded border ${
                  panoRes === r
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
                title={`${r.toUpperCase()} equirectangular pano (cost scales linearly)`}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          <button
            onClick={() => onEnqueue('panorama_360')}
            disabled={enqueue.isPending || !canAffordPano}
            className="flex-1 text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
            title={!canAffordPano && panoCost !== undefined && balance !== undefined ? `Need ${panoCost} credits (${balance} available)` : undefined}
          >
            360° panorama <span className="text-xs opacity-80">({fmtCr(panoCost)})</span>
          </button>
        </div>
        <div className="rounded-md border border-amber-200 bg-amber-50/80 p-3 mb-3 text-[11px] text-slate-800 leading-snug">
          <p className="font-medium text-slate-900">Bakes for AR + tours (BI-V4)</p>
          <p className="mt-0.5 text-slate-600">
            Queue a lighting bake for every room so phone AR and stitched tours have fresh panoramas / glb
            sources. Uses the same bake jobs as the Bake views panel.
          </p>
          <button
            type="button"
            onClick={onBakeAllRooms}
            disabled={bakeAll.isPending}
            className="mt-2 inline-flex rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-amber-100/50 disabled:opacity-50"
          >
            {bakeAll.isPending ? 'Queueing…' : 'Queue bakes for all rooms'}
          </button>
          {tours.length > 0 && (
            <div className="mt-3 pt-2 border-t border-amber-200/80">
              <p className="text-[10px] text-slate-500 mb-1">Public tour link (QR opens share-tour)</p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[10px] text-slate-600">Tour</label>
                <select
                  className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-white max-w-[10rem]"
                  value={tourQr?.tourId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    const t = tours.find((x) => x.id === id);
                    if (t) void mintTourQr(t);
                  }}
                  disabled={createTourShare.isPending}
                >
                  <option value="">— pick tour —</option>
                  {tours.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              {tourQr?.svg ? (
                <div
                  className="mt-2 inline-block rounded border border-slate-200 bg-white p-1 [&_svg]:size-[140px]"
                  dangerouslySetInnerHTML={{ __html: tourQr.svg }}
                />
              ) : null}
            </div>
          )}
        </div>
      </RenderGroup>
      <RenderGroup title="Credits & pricing">
        <p className="text-[11px] text-slate-500 mb-2">
          Cost preview — 4K still: <span className="font-medium text-slate-700">{fmtCr(stillCost)}</span>
          {' · '}
          {panoRes.toUpperCase()} pano: <span className="font-medium text-slate-700">{fmtCr(panoCost)}</span>
        </p>
        <div
          className="rounded-md border border-blue-200 bg-gradient-to-b from-blue-50 to-white p-3 mb-3 text-[11px] text-slate-800 leading-snug"
          data-testid="render-managed-tier"
        >
          <p className="font-medium text-slate-900">Render credits (this month, UTC)</p>
          {!credits.data ? <p role="status">{credits.isLoading ? 'Loading render prices…' : 'Render prices unavailable.'}
            {credits.isError && <button type="button" className="ml-2 underline" disabled={credits.isFetching}
              onClick={() => void credits.refetch()}>Retry prices</button>}
          </p> : <>
          <p>
            <span className="text-emerald-800">
              {freeAtt} free
            </span>
            {paidAtt > 0 ? (
              <span> + {paidAtt} from paid top-ups</span>
            ) : null}
            {` · ${spentM} credits used on still/pano/AI so far (plan: ${freeM} / month). `}
            Wallet: <span className="font-mono font-medium">{balance}</span>
            {freeRemaining > 0 ? (
              <span className="text-emerald-700"> · {freeRemaining} free remaining</span>
            ) : null}
          </p>
          <div
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
            data-testid="render-credits-meter"
            title={`${spentM} / ${freeM} monthly free credits used`}
          >
            <div
              className="h-full bg-emerald-600 transition-all"
              style={{ width: `${Math.min(100, (spentM / Math.max(1, freeM)) * 100)}%` }}
            />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-slate-500">
              AI viewport {fmtCr(pricing?.aiViewport)} · EEVEE 4K still {fmtCr(pricing?.still?.eevee)}.
            </span>
            <Link
              to="/admin/billing"
              className="inline-flex rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
            >
              Upgrade
            </Link>
          </div>
          </>}
        </div>
        {pricing && (
          <div className="mb-3 overflow-x-auto border border-slate-100 rounded text-[10px]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-500">
                  <th className="p-1.5 font-medium">Engine</th>
                  <th className="p-1.5 font-mono">Still 4K</th>
                  <th className="p-1.5 font-mono">Pano 4K</th>
                  <th className="p-1.5 font-mono">Pano 6K</th>
                  <th className="p-1.5 font-mono">Pano 8K</th>
                </tr>
              </thead>
              <tbody>
                {(['eevee', 'cycles-gpu', 'cycles-cpu'] as const).map((eng) => (
                  <tr key={eng} className="border-t border-slate-100">
                    <td className="p-1.5 text-slate-600">{eng}</td>
                    <td className="p-1.5 font-mono">{fmtCr(pricing.still[eng])}</td>
                    <td className="p-1.5 font-mono">{fmtCr(pricing.pano['4k'][eng])}</td>
                    <td className="p-1.5 font-mono">{fmtCr(pricing.pano['6k'][eng])}</td>
                    <td className="p-1.5 font-mono">{fmtCr(pricing.pano['8k'][eng])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </RenderGroup>
      <RenderGroup title="Worker setup & status">
        {showPhotorealOnboarding ? (
          <div
            className="mb-3 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-[11px] text-emerald-950 leading-snug"
            data-testid="render-photoreal-ready-onboarding"
          >
            <p className="font-semibold text-emerald-900">
              {health!.mode === 'cpu-preview' ? 'Sales renders ready (default path)' : 'Photoreal renders ready'}
            </p>
            <p className="mt-0.5">
              {health!.mode === 'cpu-preview'
                ? 'Preview above is a viewport grab, not AI. Install Blender for HD / FHD / 4K stills.'
                : 'HD is the default still. FHD and 4K are on the credit ladder. 360° is separate.'}
            </p>
          </div>
        ) : null}
        {showWorkerBanner ? (
          <div
            className={`mb-3 rounded-md border p-3 text-[11px] leading-snug ${
              showCpuPreviewDefault
                ? 'border-slate-300 bg-slate-50 text-slate-900'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
            data-testid={showCpuPreviewDefault ? 'render-cpu-preview-default' : 'render-worker-offline-banner'}
          >
            <p className={`font-semibold ${showCpuPreviewDefault ? 'text-slate-800' : 'text-amber-900'}`}>
              {showCpuPreviewDefault ? 'Photoreal stills need Blender' : 'Photoreal render unavailable'}
            </p>
            <p className="mt-0.5">
              {showCpuPreviewDefault
                ? 'Preview saves the current 3D view. Set BLENDER_PATH for HD / FHD / 4K.'
                : health!.message}
            </p>
            {!showCpuPreviewDefault && health!.setupSteps?.length ? (
              <ol className="mt-2 list-decimal pl-4 space-y-0.5">
                {health!.setupSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            ) : null}
            <p className="mt-2 text-[10px] text-amber-800">
              See <span className="font-mono font-medium">docs/render-worker.md</span> in the repo for
              Blender install paths (Windows / macOS / Linux).
              {health!.blenderPath ? (
                <>
                  {' '}
                  · detected Blender:{' '}
                  <code className="font-mono text-[10px]">{health!.blenderPath}</code>
                </>
              ) : null}
            </p>
          </div>
        ) : null}
        {showInlineFallbackBanner ? (
          <details className="mb-3 rounded-md border border-blue-200 bg-blue-50 text-[11px] text-blue-950 leading-snug">
            <summary className="cursor-pointer p-3 font-semibold text-blue-900 list-none">
              Optional background worker (advanced)
            </summary>
            <div className="px-3 pb-3" data-testid="render-inline-fallback-banner">
              <p className="mt-0.5">{health!.message}</p>
              <p className="mt-1 text-[10px] text-blue-800">
                Photoreal still runs inline in the API until{' '}
                <code className="font-mono">npm run render:worker</code> is started.
              </p>
            </div>
          </details>
        ) : null}
      </RenderGroup>
      {compareStill && <RenderRevisionCompare key={compareStill.shot.id} revised={compareStill.shot}
        alternatives={compareStill.alternatives} onClose={() => setCompareStill(undefined)} />}
      {isMobile && !inTray ? (
        <div
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-violet-200 bg-white/95 p-3 backdrop-blur sm:hidden"
          data-testid="render-panel-mobile-sticky"
        >
          <button
            type="button"
            disabled={photorealDefault ? clientRenderBusy || enqueue.isPending || !canAffordHd : aiRenderBusy}
            onClick={photorealDefault ? onHdStill : () => onViewport('preview')}
            className={`w-full rounded-lg py-3 text-sm font-semibold text-white disabled:opacity-50 ${
              photorealDefault ? 'bg-emerald-700' : 'bg-slate-800'
            }`}
          >
            {photorealDefault
              ? clientRenderBusy
                ? 'Queueing…'
                : `HD still (${fmtCr(stillHdCost)})`
              : aiRenderBusy
                ? 'Capturing viewport…'
                : 'Preview (free)'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function RenderRefineBlock({
  job,
  onRefine,
  onAccept,
  busy,
}: {
  job: RenderJob;
  onRefine: (maskBase64?: string, prompt?: string) => void;
  onAccept: (accept: boolean) => void;
  busy: boolean;
}) {
  // Image stays a plain <img> background; strokes go on a transparent overlay
  // canvas so the exported mask is exactly what the user painted (no taint,
  // no false positives from bright render pixels).
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const [prompt, setPrompt] = useState('');
  const [painting, setPainting] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [modelUrl, setModelUrl] = useState<string | null>(null);
  const [modelOpacity, setModelOpacity] = useState(40);
  const pending = job.payload?.aiRefine?.pending;

  useEffect(() => {
    setModelUrl(captureViewportSnapshotDataUrl());
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  }, [job.outputUrl, job.id]);

  const paint = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!painting) return;
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.fillStyle = 'rgba(139, 92, 246, 0.65)';
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
    setHasStrokes(true);
  };

  const clearMask = () => {
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  };

  const exportMask = (): string | undefined => {
    const canvas = overlayRef.current;
    if (!canvas || !hasStrokes) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const mask = document.createElement('canvas');
    mask.width = canvas.width;
    mask.height = canvas.height;
    const mctx = mask.getContext('2d');
    if (!mctx) return undefined;
    const out = mctx.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < img.data.length; i += 4) {
      // Painted = any overlay alpha; white in the mask means "refine here".
      const v = img.data[i + 3]! > 16 ? 255 : 0;
      out.data[i] = v;
      out.data[i + 1] = v;
      out.data[i + 2] = v;
      out.data[i + 3] = 255;
    }
    mctx.putImageData(out, 0, 0);
    return mask.toDataURL('image/png').split(',')[1];
  };

  return (
    <div className="mt-1 pt-1 border-t border-slate-100 space-y-1">
      <p className="text-[10px] text-slate-500">
        Region refine — paint the area to adjust (purple), optional prompt, refine. No mask = whole frame.
      </p>
      <div className="relative w-full aspect-[16/9] rounded border border-slate-200 overflow-hidden bg-black">
        {job.outputUrl ? (
          <img
            src={job.outputUrl}
            alt="Render to refine"
            className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
            draggable={false}
          />
        ) : null}
        {modelUrl ? (
          <img
            src={modelUrl}
            alt="Model underlay"
            className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
            style={{ opacity: modelOpacity / 100 }}
            draggable={false}
            data-testid="render-refine-model-underlay"
          />
        ) : null}
        <canvas
          ref={overlayRef}
          width={320}
          height={180}
          className="absolute inset-0 w-full h-full cursor-crosshair"
          onMouseDown={() => setPainting(true)}
          onMouseUp={() => setPainting(false)}
          onMouseLeave={() => setPainting(false)}
          onMouseMove={paint}
        />
      </div>
      <label className="block text-[10px] text-slate-500">
        Model underlay: <span className="font-mono">{modelOpacity}%</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={modelOpacity}
          onChange={(e) => setModelOpacity(Number(e.target.value))}
          className="block w-full mt-0.5"
          data-testid="render-refine-model-opacity"
        />
      </label>
      <input
        type="text"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Optional refine prompt…"
        className="w-full text-[10px] border border-slate-200 rounded px-1.5 py-0.5"
      />
      <div className="flex gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => onRefine(exportMask(), prompt.trim() || undefined)}
          className="text-[10px] px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50 disabled:opacity-50"
        >
          {busy ? 'Working…' : hasStrokes ? 'Refine masked region' : 'Refine whole frame'}
        </button>
        {hasStrokes ? (
          <button
            type="button"
            onClick={clearMask}
            className="text-[10px] px-2 py-0.5 rounded border border-slate-200 text-slate-500 hover:bg-slate-50"
          >
            Clear mask
          </button>
        ) : null}
      </div>
      {pending?.outputUrl ? (
        <div className="flex gap-1 items-center flex-wrap">
          <img
            src={pending.outputUrl}
            alt="Refine preview"
            className="h-14 w-20 object-cover rounded border border-violet-300"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => onAccept(true)}
            className="text-[10px] px-2 py-0.5 rounded bg-emerald-600 text-white disabled:opacity-50"
          >
            Accept
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onAccept(false)}
            className="text-[10px] px-2 py-0.5 rounded border border-slate-300 disabled:opacity-50"
          >
            Reject
          </button>
        </div>
      ) : null}
    </div>
  );
}
