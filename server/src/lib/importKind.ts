export type ImportFileKind = 'skp' | 'blend' | 'gltf' | 'ifc' | 'obj' | 'fbx';

export function importKindFromFilename(name: string): ImportFileKind | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.skp')) return 'skp';
  if (lower.endsWith('.blend')) return 'blend';
  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) return 'gltf';
  if (lower.endsWith('.ifc')) return 'ifc';
  if (lower.endsWith('.obj')) return 'obj';
  if (lower.endsWith('.fbx')) return 'fbx';
  return null;
}

export function blenderModeForImportKind(
  kind: ImportFileKind
): 'import_skp' | 'import_blend' | 'import_ifc' | 'import_obj' | 'import_fbx' | null {
  if (kind === 'gltf') return null;
  return `import_${kind}` as 'import_skp' | 'import_blend' | 'import_ifc' | 'import_obj' | 'import_fbx';
}
