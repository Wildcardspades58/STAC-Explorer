import { state, emit } from '../core/state.js';
import { summarizeItem } from '../core/url.js';

let map, baseLayers, footprintGroup, previewGroup, rasterGroup;

export function initMap() {
  if (!window.L) throw new Error('Leaflet failed to load. Check CDN access.');
  map = L.map('map', { center: [25, -40], zoom: 2, zoomControl: false });
  L.control.zoom({ position: 'topleft' }).addTo(map);
  map.createPane('preview-pane');
  map.createPane('raster-pane');
  map.createPane('footprint-pane');

  const dark = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO', subdomains: 'abcd', maxZoom: 20
  });
  const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
  });
  const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri'
  });
  baseLayers = { 'CartoDB Dark': dark, 'OpenStreetMap': osm, 'Esri Imagery': satellite };
  dark.addTo(map);
  L.control.layers(baseLayers, null, { position: 'topleft' }).addTo(map);

  footprintGroup = L.featureGroup().addTo(map);
  previewGroup = L.featureGroup().addTo(map);
  rasterGroup = L.featureGroup().addTo(map);

  map.on('mousemove', e => {
    const el = document.getElementById('coords');
    if (el) el.textContent = `${e.latlng.lat.toFixed(5)}°, ${e.latlng.lng.toFixed(5)}°`;
  });

  document.getElementById('layer-footprints')?.addEventListener('change', e => setGroupVisibility('footprints', e.target.checked));
  document.getElementById('layer-preview')?.addEventListener('change', e => setGroupVisibility('previews', e.target.checked));
  document.getElementById('layer-rasters')?.addEventListener('change', e => setGroupVisibility('rasters', e.target.checked));
  document.getElementById('fit-all')?.addEventListener('click', fitAll);
  document.getElementById('clear-rasters')?.addEventListener('click', clearRasters);
  document.getElementById('clear-all')?.addEventListener('click', () => emit('clear-all'));
  return map;
}

export function getMap() { return map; }

export function addFootprint(item, adapter) {
  if (!item.geometry || state.itemLayers.has(item.id)) return;
  const style = adapter.getFootprintStyle?.() || { color: '#6366f1', fillColor: '#6366f1' };
  const layer = L.geoJSON(item, {
    pane: 'footprint-pane',
    style: { color: style.color, fillColor: style.fillColor, weight: 2, opacity: .88, fillOpacity: .14 },
    onEachFeature: (feature, lyr) => {
      lyr.on('mouseover', () => lyr.setStyle({ weight: 3, fillOpacity: .32 }));
      lyr.on('mouseout', () => setSelectedStyle(item.id, state.selectedItem?.id === item.id));
      lyr.on('click', () => emit('select-item', item.id));
      const s = summarizeItem(item);
      lyr.bindTooltip(`<strong>${escapeHtml(s.target)}</strong><br>${escapeHtml(s.platform)}`, { sticky: true });
    }
  });
  state.itemLayers.set(item.id, layer);
  if (state.layerVisibility.footprints) footprintGroup.addLayer(layer);
}

export function setSelectedStyle(itemId, selected) {
  const layer = state.itemLayers.get(itemId);
  if (!layer) return;
  layer.setStyle({ color: selected ? '#f59e0b' : '#6366f1', weight: selected ? 3 : 2, fillOpacity: selected ? .32 : .14 });
}

export function fitItem(itemId) {
  const layer = state.itemLayers.get(itemId);
  if (layer) map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 15 });
}

export function fitAll() {
  const groups = [footprintGroup, previewGroup, rasterGroup].filter(g => g.getLayers().length);
  if (!groups.length) return;
  const combined = L.featureGroup(groups.flatMap(g => g.getLayers()));
  map.fitBounds(combined.getBounds(), { padding: [45, 45] });
}

export function addPreviewOverlay(item, imageUrl, opacity = state.settings.previewOpacity) {
  if (!item?.geometry || !imageUrl) return null;
  const bounds = L.geoJSON(item).getBounds();
  const layer = L.imageOverlay(imageUrl, bounds, { pane: 'preview-pane', opacity, interactive: false });
  const key = item.id;
  removePreviewOverlay(key);
  state.previewLayers.set(key, layer);
  if (state.layerVisibility.previews) previewGroup.addLayer(layer);
  return layer;
}

export function removePreviewOverlay(itemId) {
  const layer = state.previewLayers.get(itemId);
  if (layer) {
    previewGroup.removeLayer(layer);
    state.previewLayers.delete(itemId);
  }
}

export function setPreviewOpacity(opacity) {
  state.settings.previewOpacity = opacity;
  state.previewLayers.forEach(layer => layer.setOpacity(opacity));
}

export function addRasterLayer(itemId, georaster, label) {
  if (!window.GeoRasterLayer) throw new Error('GeoRasterLayer failed to load.');
  const layer = new GeoRasterLayer({
    georaster,
    pane: 'raster-pane',
    opacity: state.settings.rasterOpacity,
    resolution: state.settings.cogQuality,
    pixelValuesToColorFn: buildSarColorRamp(georaster)
  });
  removeRasterLayer(itemId);
  state.rasterLayers.set(itemId, { layer, georaster, label });
  state.activeRasterId = itemId;
  if (state.layerVisibility.rasters) rasterGroup.addLayer(layer);
  map.fitBounds(layer.getBounds(), { padding: [35, 35] });
  return layer;
}

export function redrawActiveRaster() {
  const id = state.activeRasterId;
  if (!id || !state.rasterLayers.has(id)) return;
  const record = state.rasterLayers.get(id);
  const wasVisible = rasterGroup.hasLayer(record.layer);
  rasterGroup.removeLayer(record.layer);
  const layer = new GeoRasterLayer({
    georaster: record.georaster,
    pane: 'raster-pane',
    opacity: state.settings.rasterOpacity,
    resolution: state.settings.cogQuality,
    pixelValuesToColorFn: buildSarColorRamp(record.georaster)
  });
  record.layer = layer;
  if (wasVisible && state.layerVisibility.rasters) rasterGroup.addLayer(layer);
}

export function removeRasterLayer(itemId) {
  const record = state.rasterLayers.get(itemId);
  if (record) {
    rasterGroup.removeLayer(record.layer);
    state.rasterLayers.delete(itemId);
  }
}

export function clearRasters() {
  rasterGroup.clearLayers();
  state.rasterLayers.clear();
  state.activeRasterId = null;
}

export function setRasterOpacity(opacity) {
  state.settings.rasterOpacity = opacity;
  state.rasterLayers.forEach(({ layer }) => layer.setOpacity(opacity));
}

export function clearMap() {
  footprintGroup.clearLayers();
  previewGroup.clearLayers();
  rasterGroup.clearLayers();
  state.itemLayers.clear();
  state.previewLayers.clear();
  state.rasterLayers.clear();
  state.activeRasterId = null;
}

function setGroupVisibility(kind, visible) {
  state.layerVisibility[kind] = visible;
  const group = kind === 'footprints' ? footprintGroup : kind === 'previews' ? previewGroup : rasterGroup;
  if (visible) {
    if (kind === 'footprints') state.itemLayers.forEach(layer => group.addLayer(layer));
    if (kind === 'previews') state.previewLayers.forEach(layer => group.addLayer(layer));
    if (kind === 'rasters') state.rasterLayers.forEach(({ layer }) => group.addLayer(layer));
  } else {
    group.clearLayers();
  }
}

function buildSarColorRamp(georaster) {
  const min = Number(georaster.mins?.[0] ?? 0);
  const max = Number(georaster.maxs?.[0] ?? 1);
  const safeMin = Math.max(0, min);
  const safeMax = Math.max(safeMin + 1, max);
  const logMin = Math.log1p(safeMin);
  const logMax = Math.log1p(safeMax);
  return values => {
    const val = values[0];
    if (val == null || Number.isNaN(val) || val === georaster.noDataValue) return null;
    const n = (Math.log1p(Math.max(0, val)) - logMin) / (logMax - logMin || 1);
    const byte = Math.max(0, Math.min(255, Math.round(n * 255)));
    return `rgba(${byte}, ${byte}, ${byte}, 1)`;
  };
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
}
