import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { compileFunction } from 'node:vm';
import { MeshoptDecoder } from 'meshoptimizer';
import { PNG } from 'pngjs';
import { encodeGlb } from './glb.js';

const MESHOPT = 'EXT_meshopt_compression';
const BASISU = 'KHR_texture_basisu';
const maxBinaryBytes = 96 * 1024 * 1024;
const maxTexturePixels = 32 * 1024 * 1024;

type Range = { buffer: number; byteOffset?: number; byteLength: number };
type Meshopt = Range & { count: number; byteStride: number; mode: string; filter?: string };
type View = Range & { extensions?: Record<string, unknown> };
type Image = { bufferView?: number; mimeType?: string; uri?: string };
type Texture = { source?: number; extensions?: Record<string, unknown> };
type GlbDocument = {
  buffers?: Array<{ byteLength: number; uri?: string }>;
  bufferViews?: View[];
  images?: Image[];
  textures?: Texture[];
  extensionsRequired?: string[];
  extensionsUsed?: string[];
};

type Ktx2 = {
  isValid(): boolean;
  getLayers(): number;
  getFaces(): number;
  getWidth(): number;
  getHeight(): number;
  startTranscoding(): boolean;
  transcodeImage(output: Uint8Array, level: number, layer: number, face: number,
    format: number, flags: number, channel0: number, channel1: number): boolean;
  close(): void;
  delete(): void;
};
type BasisModule = { initializeBasis(): void; KTX2File: new (input: Uint8Array) => Ktx2 };
type BasisFactory = (options: { wasmBinary: Buffer }) => Promise<BasisModule>;

const require = createRequire(import.meta.url);
let basisModule: Promise<BasisModule> | undefined;

async function loadBasis(): Promise<BasisModule> {
  // Three ships this Emscripten wrapper as a browser script with a CommonJS branch.
  const wrapper = require.resolve('three/addons/libs/basis/basis_transcoder.js');
  const [script, wasmBinary] = await Promise.all([
    readFile(wrapper, 'utf8'),
    readFile(path.join(path.dirname(wrapper), 'basis_transcoder.wasm')),
  ]);
  const commonJs = { exports: {} };
  compileFunction(script, ['module', 'exports', 'require', '__dirname', '__filename'], { filename: wrapper })(
    commonJs, commonJs.exports, require, path.dirname(wrapper), wrapper,
  );
  const createBasis = commonJs.exports as BasisFactory;
  const basis = await createBasis({ wasmBinary });
  basis.initializeBasis();
  return basis;
}

function glbDocument(asset: Buffer): { end: number; doc: GlbDocument } | undefined {
  if (asset.length < 20 || asset.toString('ascii', 0, 4) !== 'glTF'
      || asset.readUInt32LE(4) !== 2 || asset.readUInt32LE(8) !== asset.length
      || asset.readUInt32LE(16) !== 0x4e4f534a) return;
  const end = 20 + asset.readUInt32LE(12);
  if (end > asset.length) return;
  return { end, doc: JSON.parse(asset.toString('utf8', 20, end)) };
}

function hasCompressedFurnitureData(doc: GlbDocument): boolean {
  return [...(doc.extensionsUsed ?? []), ...(doc.extensionsRequired ?? [])]
    .some(extension => extension === MESHOPT || extension === BASISU);
}

async function hasCompressedFurnitureFile(file: string, fileSize: number): Promise<boolean> {
  const handle = await open(file, 'r');
  try {
    const header = Buffer.alloc(20);
    if ((await handle.read(header, 0, header.length, 0)).bytesRead !== header.length
        || header.toString('ascii', 0, 4) !== 'glTF' || header.readUInt32LE(4) !== 2
        || header.readUInt32LE(8) !== fileSize || header.readUInt32LE(16) !== 0x4e4f534a) return false;
    const length = header.readUInt32LE(12);
    if (length > 32 * 1024 * 1024 || length > fileSize - header.length) return false;
    const metadata = Buffer.alloc(length);
    if ((await handle.read(metadata, 0, length, header.length)).bytesRead !== length) return false;
    return hasCompressedFurnitureData(JSON.parse(metadata.toString('utf8')));
  } finally {
    await handle.close();
  }
}
function readRange(buffers: (Buffer | undefined)[], range: Range): Buffer {
  const buffer = buffers[range.buffer];
  const start = range.byteOffset ?? 0;
  const end = start + range.byteLength;
  if (!buffer || !Number.isSafeInteger(start) || !Number.isSafeInteger(range.byteLength)
      || start < 0 || range.byteLength < 1 || end > buffer.length) {
    throw new Error('Invalid byte range in a compressed furniture model.');
  }
  return buffer.subarray(start, end);
}

function decodeMesh(compression: Meshopt, expectedLength: number, packed: Buffer): Buffer {
  const { count, byteStride, mode, filter = 'NONE' } = compression;
  const size = count * byteStride;
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(byteStride)
      || byteStride < 1 || byteStride > 256 || size !== expectedLength || size > maxBinaryBytes
      || !['ATTRIBUTES', 'TRIANGLES', 'INDICES'].includes(mode)
      || !['NONE', 'OCTAHEDRAL', 'QUATERNION', 'EXPONENTIAL'].includes(filter)) {
    throw new Error('Invalid Meshopt layout in a furniture model.');
  }
  const decoded = Buffer.alloc(size);
  MeshoptDecoder.decodeGltfBuffer(decoded, count, byteStride, packed, mode, filter);
  return decoded;
}

function decodeImage(basis: BasisModule, source: Buffer, remainingPixels: number): { png: Buffer; pixels: number } {
  const file = new basis.KTX2File(new Uint8Array(source.buffer, source.byteOffset, source.byteLength));
  try {
    if (!file.isValid() || file.getFaces() !== 1 || file.getLayers() > 1) {
      throw new Error('Furniture textures require an ordinary 2D KTX2 image.');
    }
    const width = file.getWidth();
    const height = file.getHeight();
    const pixels = width * height;
    if (Math.min(width, height) < 1 || Math.max(width, height) > 4096 || pixels > remainingPixels) {
      throw new Error('Decoded furniture textures exceed the available pixel limit.');
    }
    const image = new PNG({ width, height });
    const rgba32 = 13; // Basis Universal transcoder format cTFRGBA32.
    if (!file.startTranscoding() || !file.transcodeImage(image.data, 0, 0, 0, rgba32, 0, -1, -1)) {
      throw new Error('Could not decode the furniture KTX2 texture.');
    }
    return { png: PNG.sync.write(image), pixels };
  } finally {
    file.close();
    file.delete();
  }
}

/** Expand compressed views and texture sources without changing scene or material descriptors. */
export async function normalizeCompressedFurnitureGlb(asset: Buffer): Promise<Buffer> {
  const parsed = glbDocument(asset);
  if (!parsed) return asset;
  const { doc, end } = parsed;
  const extensions = new Set([...(doc.extensionsUsed ?? []), ...(doc.extensionsRequired ?? [])]);
  if (!hasCompressedFurnitureData(doc)) return asset;
  if (end + 8 > asset.length || asset.readUInt32LE(end + 4) !== 0x004e4942
      || end + 8 + asset.readUInt32LE(end) !== asset.length) {
    throw new Error('Compressed furniture requires an embedded GLB binary chunk.');
  }

  const bin = asset.subarray(end + 8);
  const buffers = (doc.buffers ?? []).map((buffer, index) => {
    if (buffer.uri?.startsWith('data:') && buffer.uri.includes(';base64,')) {
      return Buffer.from(buffer.uri.slice(buffer.uri.indexOf(';base64,') + 8), 'base64');
    }
    return index === 0 && !buffer.uri ? bin : undefined;
  });
  const parts: Buffer[] = [];
  let byteLength = 0;
  function append(bytes: Buffer): Range {
    const offset = byteLength;
    const padding = (4 - bytes.length % 4) % 4;
    byteLength += bytes.length + padding;
    if (byteLength > maxBinaryBytes) throw new Error('Decoded furniture model exceeds the available byte limit.');
    parts.push(bytes);
    if (padding) parts.push(Buffer.alloc(padding));
    return { buffer: 0, byteOffset: offset, byteLength: bytes.length };
  }

  const views = doc.bufferViews ??= [];
  const originalViews = views.map(view => ({ ...view }));
  if (extensions.has(MESHOPT)) await MeshoptDecoder.ready;
  for (const view of views) {
    const compression = view.extensions?.[MESHOPT] as Meshopt | undefined;
    let bytes;
    if (compression) {
      if (byteLength + view.byteLength > maxBinaryBytes) throw new Error('Decoded furniture mesh is too large.');
      bytes = decodeMesh(compression, view.byteLength, readRange(buffers, compression));
      delete view.extensions![MESHOPT];
      if (!Object.keys(view.extensions!).length) delete view.extensions;
    } else bytes = readRange(buffers, view);
    Object.assign(view, append(bytes));
  }

  const decodedImages = new Set<number>();
  let remainingPixels = maxTexturePixels;
  for (const texture of doc.textures ?? []) {
    const source = (texture.extensions?.[BASISU] as { source: number } | undefined)?.source;
    if (source === undefined) continue;
    if (!decodedImages.has(source)) {
      const image = doc.images?.[source];
      const view = image?.bufferView === undefined ? undefined : originalViews[image.bufferView];
      if (!image || image.mimeType !== 'image/ktx2' || !view) {
        throw new Error('Furniture KTX2 textures must be embedded as GLB buffer views.');
      }
      basisModule ??= loadBasis();
      const { png, pixels } = decodeImage(await basisModule, readRange(buffers, view), remainingPixels);
      remainingPixels -= pixels;
      image.bufferView = views.length;
      image.mimeType = 'image/png';
      views.push(append(png));
      decodedImages.add(source);
    }
    texture.source = source;
    delete texture.extensions![BASISU];
    if (!Object.keys(texture.extensions!).length) delete texture.extensions;
  }

  for (const key of ['extensionsUsed', 'extensionsRequired'] as const) {
    if (doc[key]) doc[key] = doc[key]!.filter(extension => extension !== MESHOPT && extension !== BASISU);
  }
  doc.buffers = [{ byteLength }];
  return encodeGlb(doc, Buffer.concat(parts, byteLength));
}

const pending = new Map<string, Promise<string>>();

async function compatibleFile(file: string): Promise<string> {
  let source;
  try {
    source = await stat(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return file;
    throw error;
  }

  const cache = path.join(path.dirname(file), '.lamna-native-glb');
  const destination = path.join(cache, `${path.basename(file, '.glb')}-v1-${source.size}-${source.mtimeMs}.glb`);
  if (await stat(destination).then(() => true, () => false)) return destination;

  if (!source.isFile() || !await hasCompressedFurnitureFile(file, source.size)) return file;
  const original = await readFile(file);
  const decoded = await normalizeCompressedFurnitureGlb(original);
  if (decoded === original) return file;

  await mkdir(cache, { recursive: true });
  const staged = path.join(cache, randomUUID() + '.tmp');
  try {
    await writeFile(staged, decoded, { flag: 'wx' });
    await rename(staged, destination);
  } finally {
    await rm(staged, { force: true });
  }
  return destination;
}

/** Resolve a previously approved catalog upload to an ordinary GLB for Blender or editor preview. */
export function renderableFurnitureGlb(file: string): Promise<string> {
  if (path.extname(file).toLowerCase() !== '.glb') return Promise.resolve(file);
  const current = pending.get(file);
  if (current) return current;
  const preparing = compatibleFile(file).finally(() => pending.delete(file));
  pending.set(file, preparing);
  return preparing;
}
