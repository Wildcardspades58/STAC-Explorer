export const state = {
  activePreset: null,
  activeCatalogUrl: '',
  provider: 'generic',
  nodeHistory: [],
  loadedItems: [],
  filteredItems: [],
  selectedItem: null,
  itemLayers: new Map(),
  previewLayers: new Map(),
  rasterLayers: new Map(),
  activeRasterId: null,
  crawl: {
    queue: [],
    seen: new Set(),
    active: 0,
    cancel: false,
    completed: 0,
    limit: 250,
    concurrency: 8
  },
  filters: {
    text: '',
    provider: 'ALL',
    platform: 'ALL',
    minIncidence: 0
  },
  settings: {
    cogQuality: 256,
    rasterOpacity: 0.8,
    previewOpacity: 0.65
  },
  layerVisibility: {
    footprints: true,
    previews: true,
    rasters: true
  }
};

const listeners = new Map();

export function on(eventName, handler) {
  const list = listeners.get(eventName) || [];
  list.push(handler);
  listeners.set(eventName, list);
  return () => listeners.set(eventName, (listeners.get(eventName) || []).filter(h => h !== handler));
}

export function emit(eventName, payload) {
  (listeners.get(eventName) || []).forEach(handler => {
    try { handler(payload); } catch (err) { console.error(`Event handler failed for ${eventName}`, err); }
  });
}
