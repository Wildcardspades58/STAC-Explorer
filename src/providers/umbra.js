import { GenericProviderAdapter, dedupeAssets } from './generic.js';
import { classifyAsset, translateS3Url } from '../core/url.js';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const COLLECT_RE = /\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}_UMBRA-\d+/i;

export class UmbraProviderAdapter extends GenericProviderAdapter {
  constructor() { super('umbra'); }

  describe() {
    return { id: 'umbra', label: 'Umbra Open SAR', supportsDerivedCog: true };
  }

  getAssets(item, sourceUrl) {
    const stacAssets = super.getAssets(item, sourceUrl);
    const predicted = deriveUmbraDeliverables(item, sourceUrl);
    return dedupeAssets([...stacAssets, ...predicted]);
  }

  getFootprintStyle() {
    return { color: '#22c55e', fillColor: '#22c55e' };
  }
}

export function deriveUmbraDeliverables(item, sourceUrl = '') {
  const context = parseUmbraContext(item, sourceUrl);
  if (!context.uuid || !context.collectFolder) return [];

  const targetCandidates = context.targetCandidates.length > 0 ? context.targetCandidates : [];
  const results = [];
  const extensions = [
    ['GEC', 'tif', 'GEC GeoTIFF / COG'],
    ['SIDD', 'nitf', 'SIDD NITF'],
    ['SICD', 'nitf', 'SICD NITF'],
    ['CPHD', 'cphd', 'CPHD phase history'],
    ['METADATA', 'json', 'Metadata JSON']
  ];

  for (const targetPath of targetCandidates) {
    for (const [suffix, ext, product] of extensions) {
      const filename = `${context.collectFolder}_${suffix}.${ext}`;
      const url = `https://umbra-open-data-catalog.s3.amazonaws.com/sar-data/tasks/${targetPath}/${context.uuid}/${encodePath(context.collectFolder)}/${encodePath(filename)}`;
      const fakeAsset = { href: url, title: product, type: mimeForExt(ext) };
      results.push({
        ...classifyAsset(`umbra_${suffix.toLowerCase()}_${targetPath}`, fakeAsset, url),
        product,
        source: 'provider-adapter',
        confidence: context.confidence,
        note: 'Derived from Umbra target / collection-id / collect folder pattern. Validated when clicked or downloaded.'
      });
    }
  }
  return results;
}

function parseUmbraContext(item, sourceUrl) {
  const props = item.properties || {};
  const all = [sourceUrl, item.id, props['umbra:task_id'], props['umbra:collect_id'], props['umbra:collection_id'], JSON.stringify(item.links || [])].filter(Boolean).join(' ');
  const uuid = all.match(UUID_RE)?.[0] || '';
  const collectFolder = all.match(COLLECT_RE)?.[0] || inferCollectFolder(props);
  const targetName = props['umbra:target_name'] || props.title || props.name || '';
  const targetCandidates = [];

  if (targetName && !looksLikeDateIndex(targetName)) {
    targetCandidates.push(encodePath(targetName));
    targetCandidates.push(`ad%20hoc/${encodePath(targetName)}`);
  }

  const sourcePathCandidates = deriveTargetPathFromSource(sourceUrl, uuid);
  for (const c of sourcePathCandidates) {
    if (!targetCandidates.includes(c)) targetCandidates.push(c);
  }

  return {
    uuid,
    collectFolder,
    targetCandidates,
    confidence: targetName ? 'predicted' : 'low-confidence'
  };
}

function deriveTargetPathFromSource(sourceUrl, uuid) {
  if (!sourceUrl || !uuid) return [];
  try {
    const u = new URL(sourceUrl);
    const raw = u.pathname.replace(/^\//, '');
    const decodedParts = raw.split('/').map(part => {
      try { return decodeURIComponent(part); } catch { return part; }
    });
    const sarTasksIdx = decodedParts.findIndex((part, idx) => part === 'tasks' && decodedParts[idx - 1] === 'sar-data');
    if (sarTasksIdx !== -1) {
      const uuidIdx = decodedParts.findIndex(p => p.toLowerCase() === uuid.toLowerCase());
      if (uuidIdx > sarTasksIdx + 1) {
        const targetParts = decodedParts.slice(sarTasksIdx + 1, uuidIdx);
        if (!isDateIndexPath(targetParts)) return [targetParts.map(encodePath).join('/')];
      }
    }
  } catch {}
  return [];
}

function inferCollectFolder(props) {
  const dt = props.datetime || props.start_datetime || '';
  const platform = props.platform || '';
  if (!dt || !platform) return '';
  const stamp = dt.replace(/\.\d+Z$/, 'Z').replace('T', '-').replace(/:/g, '-').replace('Z', '').slice(0, 19);
  const platformPart = String(platform).toUpperCase().replace(/^UMBRA[_ -]?/, 'UMBRA-');
  return `${stamp}_${platformPart}`;
}

function encodePath(value) {
  return String(value).split('/').map(part => encodeURIComponent(part.trim())).join('/');
}

function looksLikeDateIndex(value) {
  return /^\d{4}(\/\d{4}-\d{2})?(\/\d{4}-\d{2}-\d{2})?$/.test(String(value));
}

function isDateIndexPath(parts) {
  return parts.length > 0 && parts.every((part, idx) => idx === 0 ? /^\d{4}$/.test(part) : /^\d{4}-\d{2}(-\d{2})?$/.test(part));
}

function mimeForExt(ext) {
  if (ext === 'tif') return 'image/tiff; application=geotiff';
  if (ext === 'json') return 'application/json';
  return 'application/octet-stream';
}
