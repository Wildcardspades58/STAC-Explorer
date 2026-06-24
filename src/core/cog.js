import { fetchArrayBufferWithProgress, rangeProbe } from './http.js';

export function validateTiffMagic(buffer, url = '') {
  if (!buffer || buffer.byteLength < 4) throw new Error(`Empty or too-small payload.\n\nTarget: ${url}`);
  const bytes = new Uint8Array(buffer.slice(0, 4));
  const ascii = Array.from(bytes).map(b => (b >= 32 && b <= 126) ? String.fromCharCode(b) : '.').join('');
  if (bytes[0] === 0x7B) throw new Error(`Received JSON, not GeoTIFF.\n\nTarget: ${url}\nSignature: ${ascii}`);
  if (bytes[0] === 0x3C) throw new Error(`Received HTML/XML, not GeoTIFF. This is usually an S3 directory page, 403, or 404 document.\n\nTarget: ${url}\nSignature: ${ascii}`);
  if (bytes[0] === 0x4E && bytes[1] === 0x49 && bytes[2] === 0x54 && bytes[3] === 0x46) {
    throw new Error(`Received NITF, not GeoTIFF. Browser COG streaming supports .tif/.tiff. Use QGIS/GDAL for NITF.\n\nTarget: ${url}`);
  }
  const little = bytes[0] === 0x49 && bytes[1] === 0x49;
  const big = bytes[0] === 0x4D && bytes[1] === 0x4D;
  let version = 0;
  if (little) version = bytes[2] | (bytes[3] << 8);
  if (big) version = (bytes[2] << 8) | bytes[3];
  if ((little || big) && (version === 42 || version === 43)) {
    return { endian: little ? 'Little Endian' : 'Big Endian', bigTiff: version === 43 };
  }
  const hex = Array.from(bytes).map(b => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`).join(', ');
  throw new Error(`Invalid TIFF byte order/version.\n\nTarget: ${url}\nFirst bytes: ${hex}\nASCII: ${ascii}`);
}

export async function preflightCog(url) {
  const probe = await rangeProbe(url, 4096);
  return validateTiffMagic(probe, url);
}

export async function loadCog(url, onProgress = () => {}) {
  try { await preflightCog(url); }
  catch (err) { console.warn('COG byte preflight failed; continuing to full fetch validation.', err); }
  const buffer = await fetchArrayBufferWithProgress(url, onProgress, { timeoutMs: 180000 });
  validateTiffMagic(buffer, url);
  if (!window.parseGeoraster) throw new Error('parseGeoraster was not loaded. Check the georaster CDN script.');
  return await window.parseGeoraster(buffer);
}
