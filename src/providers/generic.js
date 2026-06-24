import { classifyAsset, isLikelyPreviewAsset, translateS3Url } from '../core/url.js';

export class GenericProviderAdapter {
  constructor(id = 'generic') { this.id = id; }

  describe() {
    return {
      id: this.id,
      label: this.id === 'generic' ? 'Generic STAC' : this.id.toUpperCase(),
      supportsDerivedCog: false
    };
  }

  getAssets(item, sourceUrl) {
    const output = [];
    for (const [key, asset] of Object.entries(item.assets || {})) {
      const url = translateS3Url(asset.href, sourceUrl);
      if (!url) continue;
      output.push({ ...classifyAsset(key, asset, url), source: 'stac', confidence: 'stac' });
    }
    return dedupeAssets(output);
  }

  getPreviewAsset(item, sourceUrl) {
    const assets = this.getAssets(item, sourceUrl);
    return assets.find(a => a.isPreview) || null;
  }

  getFootprintStyle() {
    return { color: '#6366f1', fillColor: '#6366f1' };
  }
}

export function dedupeAssets(assets) {
  const seen = new Set();
  return assets.filter(asset => {
    const key = asset.url || asset.filename;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
