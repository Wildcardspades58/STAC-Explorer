const RADIANT_EXTERNAL_PREFIX = '#/external/';

export function normalizeStacInput(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.includes('radiantearth.github.io/stac-browser/') && value.includes(RADIANT_EXTERNAL_PREFIX)) {
    const external = value.split(RADIANT_EXTERNAL_PREFIX)[1].replace(/^\//, '');
    const decoded = decodeURIComponent(external);
    return decoded.startsWith('http') ? decoded : `https://${decoded}`;
  }
  if (value.startsWith('s3://')) return translateS3Url(value);
  if (!value.startsWith('http://') && !value.startsWith('https://')) return `https://${value}`;
  return value.replace(/^http:\/\//, 'https://');
}

export function translateS3Url(rawHref, sourceUrl = '') {
  if (!rawHref) return '';
  let urlStr = String(rawHref).trim().replace(/ /g, '%20');
  if (urlStr.startsWith('s3://')) {
    const parts = urlStr.replace('s3://', '').split('/');
    const bucket = parts.shift();
    return `https://${bucket}.s3.amazonaws.com/${parts.map(encodePathPartPreservingEscapes).join('/')}`;
  }
  if (!urlStr.startsWith('http://') && !urlStr.startsWith('https://') && sourceUrl) {
    try { urlStr = new URL(urlStr, sourceUrl).href; }
    catch { urlStr = `${sourceUrl.replace(/\/[^/]*$/, '/')}${urlStr.replace(/^\.\//, '')}`; }
  }
  urlStr = urlStr.replace(/^http:\/\//, 'https://');
  try {
    const u = new URL(urlStr);
    if (u.searchParams.has('prefix')) {
      const prefix = u.searchParams.get('prefix');
      const host = u.hostname.replace('.s3-website.', '.s3.').replace('.s3-website-', '.s3.');
      return `https://${host}/${prefix.split('/').map(encodePathPartPreservingEscapes).join('/')}`;
    }
    if (u.hostname.includes('.s3-website.')) {
      u.hostname = u.hostname.replace('.s3-website.', '.s3.');
    }
    if (u.hostname.endsWith('.s3.us-west-2.amazonaws.com')) return u.href;
    if (u.hostname.endsWith('.s3.amazonaws.com')) return u.href;
    if (u.hostname === 's3.amazonaws.com' || /^s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(u.hostname)) {
      const parts = u.pathname.replace(/^\//, '').split('/');
      const bucket = parts.shift();
      u.hostname = `${bucket}.s3.amazonaws.com`;
      u.pathname = `/${parts.map(encodePathPartPreservingEscapes).join('/')}`;
      return u.href;
    }
    return u.href;
  } catch {
    return urlStr;
  }
}

function encodePathPartPreservingEscapes(part) {
  try { return encodeURIComponent(decodeURIComponent(part)); }
  catch { return encodeURIComponent(part); }
}

export function getPathname(url) {
  try { return new URL(url).pathname.toLowerCase(); }
  catch { return String(url || '').toLowerCase(); }
}

export function getFilename(url) {
  try {
    const path = new URL(url).pathname;
    return decodeURIComponent(path.split('/').filter(Boolean).pop() || 'asset');
  } catch {
    return String(url || '').split('/').pop() || 'asset';
  }
}

export function isLikelyPreviewAsset(key, asset, url) {
  const k = String(key || '').toLowerCase();
  const type = String(asset?.type || '').toLowerCase();
  const path = getPathname(url);
  return path.endsWith('.png') || path.endsWith('.jpg') || path.endsWith('.jpeg') || path.endsWith('.webp') ||
    type.includes('image/png') || type.includes('image/jpeg') || type.includes('image/webp') ||
    k === 'thumbnail' || k === 'preview' || k.includes('quicklook') || k.includes('rendered_preview');
}

export function classifyAsset(key, asset, absoluteUrl) {
  const k = String(key || '').toLowerCase();
  const type = String(asset?.type || '').toLowerCase();
  const path = getPathname(absoluteUrl);
  const filename = getFilename(absoluteUrl);
  const ext = (filename.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  const isJson = ext === 'json' || type.includes('json') || k === 'metadata' || k === 'gjd';
  const isNitf = ['nitf', 'ntf'].includes(ext) || type.includes('nitf') || k.includes('sicd') || k.includes('sidd');
  const isCphd = ext === 'cphd' || k.includes('cphd');
  const isCog = ['tif', 'tiff'].includes(ext);
  const isPreview = isLikelyPreviewAsset(k, asset, absoluteUrl);
  const product = detectProduct(filename, k, ext, isCog, isNitf, isCphd, isJson, isPreview);
  return { key, href: asset?.href || '', url: absoluteUrl, filename, ext, type, isJson, isNitf, isCphd, isCog, isPreview, product };
}

function detectProduct(filename, key, ext, isCog, isNitf, isCphd, isJson, isPreview) {
  const hay = `${filename} ${key}`.toUpperCase();
  if (isCog && hay.includes('_GEC')) return 'GEC GeoTIFF / COG';
  if (isCog) return 'GeoTIFF / COG candidate';
  if (isNitf && hay.includes('SICD')) return 'SICD NITF';
  if (isNitf && hay.includes('SIDD')) return 'SIDD NITF';
  if (isNitf) return 'NITF Raster';
  if (isCphd) return 'CPHD phase history';
  if (isJson) return 'Metadata JSON';
  if (isPreview) return 'Preview image';
  return ext ? `${ext.toUpperCase()} asset` : 'STAC asset';
}

export function summarizeItem(item) {
  const props = item?.properties || {};
  const target = props['umbra:target_name'] || props.title || props.name || item.id || 'STAC Item';
  const platform = props.platform || props.constellation || props.mission || props['sar:instrument_mode'] || 'Unknown platform';
  const date = props.datetime || props.start_datetime || props.end_datetime || '';
  return { target, platform, date };
}
