import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

export const LOCALES = ['en', 'hi', 'kn', 'or'];

export function loadYamlFile(filePath) {
  return yaml.load(fs.readFileSync(filePath, 'utf8'));
}

export function loadContent(root) {
  const i18n = {};
  for (const lang of LOCALES) {
    i18n[lang] = loadYamlFile(path.join(root, 'content/i18n', `${lang}.yaml`));
  }

  const machines = fs
    .readdirSync(path.join(root, 'content/machines'))
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => loadYamlFile(path.join(root, 'content/machines', f)));

  const areas = fs
    .readdirSync(path.join(root, 'content/areas'))
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => loadYamlFile(path.join(root, 'content/areas', f)));

  const sharedDir = path.join(root, 'content/shared');
  const shared = {};
  for (const f of fs.readdirSync(sharedDir)) {
    if (f.endsWith('.yaml')) {
      shared[path.basename(f, '.yaml')] = loadYamlFile(path.join(sharedDir, f));
    }
  }

  return { i18n, machines, areas, shared };
}

/** Pick localized string or array from { en, hi, kn, or } block. */
export function t(block, lang) {
  if (block == null) return '';
  if (typeof block === 'string') return block;
  if (Array.isArray(block)) return block;
  const val = block[lang] ?? block.en;
  if (val == null) throw new Error(`Missing translation for lang=${lang}`);
  return val;
}

export function validateContent(content) {
  const errors = [];
  const units = [...content.machines, ...content.areas];
  for (const unit of units) {
    for (const lang of LOCALES) {
      try {
        t(unit.title, lang);
        t(unit.sections?.purpose, lang);
      } catch (e) {
        errors.push(`${unit.id}: ${e.message}`);
      }
    }
  }
  if (errors.length) {
    throw new Error(`Content validation failed:\n${errors.join('\n')}`);
  }
}
