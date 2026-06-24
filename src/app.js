import { APP_VERSION, CATALOG_PRESETS, getPreset } from './config/catalogs.js';
import { state, on, emit } from './core/state.js';
import { loadStacNode, crawlStaticCatalog, itemFromNode } from './core/stac.js';
import { normalizeStacInput, summarizeItem, getFilename } from './core/url.js';
import { loadCog } from './core/cog.js';
import { getAdapter } from './providers/index.js';
import { initMap, addFootprint, fitItem, fitAll, addPreviewOverlay, removePreviewOverlay, addRasterLayer, setSelectedStyle, clearMap, clearRasters, setRasterOpacity, setPreviewOpacity, redrawActiveRaster } from './ui/map.js';
import { toast, refreshIcons } from './ui/toast.js';

let currentCrawlController = null;
let charts = { incidence: null, provider: null, platform: null };

window.addEventListener('DOMContentLoaded', boot);
window.addEventListener('error', e => toast(`Application error: ${e.message}`, { type: 'error', duration: 12000 }));
window.addEventListener('unhandledrejection', e => toast(`Async error: ${e.reason?.message || e.reason}`, { type: 'error', duration: 12000 }));

async function boot() {
  document.querySelectorAll('.version').forEach(el => el.textContent = `v${APP_VERSION}`);
  if (window.location.protocol === 'file:') document.getElementById('local-warning')?.classList.remove('hidden');
  document.getElementById('local-warning-close')?.addEventListener('click', () => document.getElementById('local-warning')?.classList.add('hidden'));

  initTabs();
  initPresets();
  initMap();
  initControls();
  bindEvents();
  refreshIcons();

  const defaultPreset = getPreset('umbra-open-sar');
  document.getElementById('catalog-preset').value = defaultPreset.id;
  document.getElementById('catalog-url').value = defaultPreset.url;
  await loadCatalog(defaultPreset.url, defaultPreset);
}

function initTabs() {
  const tabButtons = document.querySelectorAll('.tabs [data-tab]');
  tabButtons.forEach(btn => btn.addEventListener('click', () => {
    tabButtons.forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`)?.classList.add('active');
    refreshIcons();
  }));
}

function initPresets() {
  const select = document.getElementById('catalog-preset');
  select.innerHTML = CATALOG_PRESETS.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
  select.addEventListener('change', () => {
    const preset = getPreset(select.value);
    document.getElementById('catalog-url').value = preset.url || '';
    renderReferenceLinks(preset);
  });
  renderReferenceLinks(getPreset(select.value));
}

function initControls() {
  document.getElementById('catalog-form').addEventListener('submit', async e => {
    e.preventDefault();
    const preset = getPreset(document.getElementById('catalog-preset').value);
    await loadCatalog(document.getElementById('catalog-url').value, preset);
  });

  document.getElementById('crawl-start').addEventListener('click', startCrawl);
  document.getElementById('crawl-stop').addEventListener('click', () => currentCrawlController?.stop?.());
  document.getElementById('item-filter').addEventListener('input', e => { state.filters.text = e.target.value.toLowerCase().trim(); applyFilters(); });
  document.getElementById('provider-filter').addEventListener('change', e => { state.filters.provider = e.target.value; applyFilters(); });
  document.getElementById('platform-filter').addEventListener('change', e => { state.filters.platform = e.target.value; applyFilters(); });
  document.getElementById('incidence-filter').addEventListener('input', e => {
    state.filters.minIncidence = Number(e.target.value || 0);
    document.getElementById('incidence-label').textContent = state.filters.minIncidence ? `>= ${state.filters.minIncidence}°` : 'Any';
    applyFilters();
  });
  document.getElementById('reset-filters').addEventListener('click', () => {
    state.filters = { text: '', provider: 'ALL', platform: 'ALL', minIncidence: 0 };
    document.getElementById('item-filter').value = '';
    document.getElementById('provider-filter').value = 'ALL';
    document.getElementById('platform-filter').value = 'ALL';
    document.getElementById('incidence-filter').value = 0;
    document.getElementById('incidence-label').textContent = 'Any';
    applyFilters();
  });
  document.getElementById('cog-quality').addEventListener('change', e => { state.settings.cogQuality = Number(e.target.value); redrawActiveRaster(); toast(`COG display quality set to ${e.target.value}.`, { type: 'success' }); });
  document.getElementById('raster-opacity').addEventListener('input', e => { const v = Number(e.target.value) / 100; document.getElementById('raster-opacity-label').textContent = `${e.target.value}%`; setRasterOpacity(v); });
  document.getElementById('preview-opacity').addEventListener('input', e => { const v = Number(e.target.value) / 100; document.getElementById('preview-opacity-label').textContent = `${e.target.value}%`; setPreviewOpacity(v); });
  document.getElementById('fit-selected').addEventListener('click', () => state.selectedItem && fitItem(state.selectedItem.id));
  document.getElementById('copy-item-json').addEventListener('click', () => copyText(JSON.stringify(stripRuntimeFields(state.selectedItem), null, 2), 'Item JSON copied.'));
  document.getElementById('preview-overlay').addEventListener('click', overlaySelectedPreview);
  document.getElementById('preview-clear').addEventListener('click', () => state.selectedItem && removePreviewOverlay(state.selectedItem.id));
}

function bindEvents() {
  on('select-item', selectItem);
  on('clear-all', () => {
    clearMap();
    state.loadedItems = [];
    state.filteredItems = [];
    state.selectedItem = null;
    renderItemsList();
    renderAnalytics();
    renderDetails(null);
    updateCounts();
    toast('Cleared loaded footprints, previews, and rasters.');
  });
}

async function loadCatalog(rawUrl, preset) {
  const url = normalizeStacInput(rawUrl || preset.url);
  if (!url) return toast('Paste a STAC URL or choose a preset.', { type: 'error' });
  state.activePreset = preset;
  state.activeCatalogUrl = url;
  state.provider = preset.provider || 'generic';
  setCatalogStatus('Loading', `Fetching ${url}`);
  renderReferenceLinks(preset);

  try {
    const result = await loadStacNode(url);
    state.nodeHistory = [{ url: result.url, title: result.node.title || result.node.id || preset.name || 'STAC root' }];
    renderCatalogNode(result);
    setCatalogStatus(result.type, result.node.description || result.node.title || result.node.id || 'STAC loaded.');
    toast(`Loaded ${preset.name || 'custom STAC URL'}.`, { type: 'success' });
  } catch (err) {
    setCatalogStatus('Error', err.message);
    document.getElementById('node-list').innerHTML = `<p class="empty">${escapeHtml(err.message)}</p>`;
    toast(`Could not load STAC catalog.\n${err.message}`, { type: 'error', duration: 12000 });
  } finally {
    refreshIcons();
  }
}

function renderCatalogNode(result) {
  const { node, type, links, url } = result;
  renderBreadcrumbs();
  const items = itemFromNode(node);
  if (items.length) {
    items.forEach(item => addLoadedItem(url, item));
  }
  document.getElementById('child-count').textContent = `${links.length} links`;
  const list = document.getElementById('node-list');
  if (!links.length) {
    list.innerHTML = `<p class="empty">No navigable STAC child/item links found. Try Scan if this is a static catalog, or load a Collection/Item URL directly.</p>`;
    return;
  }
  list.innerHTML = '';
  links.forEach(link => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div class="min-w-0"><div class="row-title">${escapeHtml(link.title)}</div><div class="row-sub mono">${escapeHtml(link.rel)} · ${escapeHtml(link.href)}</div></div><button class="icon-btn" title="Open"><i data-lucide="chevron-right"></i></button>`;
    row.addEventListener('click', async () => {
      try {
        setCatalogStatus('Loading', link.href);
        const next = await loadStacNode(link.href);
        state.nodeHistory.push({ url: next.url, title: next.node.title || next.node.id || link.title });
        renderCatalogNode(next);
        setCatalogStatus(next.type, next.node.description || next.node.title || next.node.id || 'Loaded.');
      } catch (err) {
        toast(`Failed to open STAC link.\n${err.message}`, { type: 'error', duration: 10000 });
      } finally { refreshIcons(); }
    });
    list.appendChild(row);
  });
  refreshIcons();
}

function renderBreadcrumbs() {
  const el = document.getElementById('breadcrumbs');
  el.innerHTML = '';
  state.nodeHistory.forEach((crumb, idx) => {
    if (idx > 0) el.append('›');
    const btn = document.createElement('button');
    btn.textContent = crumb.title;
    btn.disabled = idx === state.nodeHistory.length - 1;
    btn.addEventListener('click', async () => {
      const next = await loadStacNode(crumb.url);
      state.nodeHistory = state.nodeHistory.slice(0, idx + 1);
      renderCatalogNode(next);
    });
    el.appendChild(btn);
  });
}

function setCatalogStatus(mode, summary) {
  document.getElementById('catalog-mode').textContent = mode;
  document.getElementById('catalog-summary').textContent = summary;
}

async function startCrawl() {
  const limit = Number(document.getElementById('crawl-limit').value || 250);
  const concurrency = Number(document.getElementById('crawl-concurrency').value || 8);
  const startUrl = state.nodeHistory.at(-1)?.url || state.activeCatalogUrl;
  if (!startUrl) return toast('Load a STAC catalog before scanning.', { type: 'error' });
  document.getElementById('crawl-start').disabled = true;
  document.getElementById('crawl-stop').disabled = false;
  document.getElementById('crawl-progress').value = 0;
  let controller = {};
  currentCrawlController = controller;
  try {
    await crawlStaticCatalog(startUrl, {
      getItemCount: () => state.loadedItems.length,
      onItem: (url, item) => addLoadedItem(url, item),
      onError: (url, err) => console.warn('Crawl error', url, err),
      onProgress: p => {
        const pct = Math.min(100, Math.round((state.loadedItems.length / limit) * 100));
        document.getElementById('crawl-progress').value = pct;
        document.getElementById('crawl-status').textContent = `${state.loadedItems.length}/${limit} items · ${p.active} active · ${p.queued} queued`;
      },
      onDone: p => {
        document.getElementById('crawl-status').textContent = `Scan finished. ${state.loadedItems.length} items loaded. ${p.seen} URLs seen.`;
      },
      set stop(fn) { controller.stop = fn; }
    }, { limit, concurrency });
    if (state.loadedItems.length) fitAll();
  } finally {
    document.getElementById('crawl-start').disabled = false;
    document.getElementById('crawl-stop').disabled = true;
    currentCrawlController = null;
    refreshIcons();
  }
}

function addLoadedItem(sourceUrl, rawItem) {
  const item = normalizeItem(rawItem, sourceUrl);
  if (state.loadedItems.some(existing => existing.id === item.id)) return;
  state.loadedItems.push(item);
  const adapter = getAdapter(item.provider);
  addFootprint(item, adapter);
  applyFilters();
}

function normalizeItem(rawItem, sourceUrl) {
  const provider = state.provider || state.activePreset?.provider || 'generic';
  const item = { ...rawItem, properties: { ...(rawItem.properties || {}) } };
  item.id = item.id || item.properties.id || `${provider}-${state.loadedItems.length + 1}`;
  item.sourceUrl = sourceUrl;
  item.provider = provider;
  return item;
}

function applyFilters() {
  const f = state.filters;
  state.filteredItems = state.loadedItems.filter(item => {
    const props = item.properties || {};
    const summary = summarizeItem(item);
    const text = `${item.id} ${summary.target} ${summary.platform} ${summary.date} ${item.provider}`.toLowerCase();
    const platform = props.platform || summary.platform || 'Unknown';
    const incidence = Number(props['view:incidence_angle'] ?? props['sar:incidence_angle'] ?? 0);
    return (!f.text || text.includes(f.text)) &&
      (f.provider === 'ALL' || item.provider === f.provider) &&
      (f.platform === 'ALL' || platform === f.platform) &&
      (!f.minIncidence || incidence >= f.minIncidence);
  });
  renderItemsList();
  refreshFilterOptions();
  renderAnalytics();
  updateCounts();
}

function refreshFilterOptions() {
  const providerValues = [...new Set(state.loadedItems.map(i => i.provider || 'generic'))].sort();
  const platformValues = [...new Set(state.loadedItems.map(i => i.properties?.platform || summarizeItem(i).platform || 'Unknown'))].sort();
  preserveSelectOptions('provider-filter', providerValues, state.filters.provider);
  preserveSelectOptions('platform-filter', platformValues, state.filters.platform);
}

function preserveSelectOptions(id, values, selected) {
  const el = document.getElementById(id);
  const html = ['<option value="ALL">All</option>', ...values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`)].join('');
  if (el.innerHTML !== html) el.innerHTML = html;
  el.value = selected;
}

function renderItemsList() {
  const list = document.getElementById('items-list');
  const items = state.filteredItems;
  if (!items.length) {
    list.innerHTML = `<p class="empty">No loaded items match the current filters.</p>`;
    return;
  }
  list.innerHTML = '';
  items.forEach(item => {
    const summary = summarizeItem(item);
    const row = document.createElement('div');
    row.className = `row ${state.selectedItem?.id === item.id ? 'active' : ''}`;
    row.innerHTML = `<div class="min-w-0"><div class="row-title">${escapeHtml(summary.target)}</div><div class="row-sub mono">${escapeHtml(item.provider)} · ${escapeHtml(summary.platform)} · ${escapeHtml(formatDate(summary.date))}</div></div><button class="icon-btn" title="Details"><i data-lucide="chevron-right"></i></button>`;
    row.addEventListener('click', () => emit('select-item', item.id));
    list.appendChild(row);
  });
  refreshIcons();
}

function updateCounts() {
  document.getElementById('loaded-count').textContent = state.filteredItems.length;
  document.getElementById('crawl-count').textContent = `${state.loadedItems.length} items`;
}

function selectItem(itemId) {
  const next = state.loadedItems.find(i => i.id === itemId);
  if (!next) return;
  if (state.selectedItem) setSelectedStyle(state.selectedItem.id, false);
  state.selectedItem = next;
  setSelectedStyle(next.id, true);
  fitItem(next.id);
  renderItemsList();
  renderDetails(next);
  document.querySelector('[data-tab="details"]')?.click();
}

function renderDetails(item) {
  document.getElementById('details-empty').classList.toggle('hidden', !!item);
  document.getElementById('details-content').classList.toggle('hidden', !item);
  if (!item) return;
  const summary = summarizeItem(item);
  const adapter = getAdapter(item.provider);
  const assets = adapter.getAssets(item, item.sourceUrl);
  const preview = assets.find(a => a.isPreview);
  document.getElementById('detail-title').textContent = summary.target;
  document.getElementById('detail-subtitle').textContent = `${item.id} · ${formatDate(summary.date)}`;
  document.getElementById('detail-provider').textContent = adapter.describe().label;
  document.getElementById('detail-preview').src = preview?.url || '';
  document.getElementById('preview-status').textContent = preview ? 'Available' : 'None';
  document.getElementById('asset-status').textContent = `${assets.length} assets`;
  document.getElementById('asset-note').textContent = assetNote(item.provider, assets);
  renderAssets(item, assets);
  renderMetadata(item);
  refreshIcons();
}

function assetNote(provider, assets) {
  if (provider === 'umbra') return 'Umbra rows combine direct STAC assets with provider-derived delivery URLs. COG links validate bytes before rendering.';
  if (assets.some(a => a.isCog)) return 'This catalog exposes at least one GeoTIFF/COG candidate directly in the STAC Item.';
  return 'This catalog may only expose previews or metadata. Full-resolution imagery depends on provider asset URLs and CORS permissions.';
}

function renderAssets(item, assets) {
  const container = document.getElementById('assets-list');
  if (!assets.length) {
    container.innerHTML = `<p class="empty">No STAC assets were exposed for this item.</p>`;
    return;
  }
  container.innerHTML = '';
  assets.sort((a, b) => Number(b.isCog) - Number(a.isCog) || a.product.localeCompare(b.product)).forEach(asset => {
    const row = document.createElement('div');
    row.className = `asset-row ${asset.isCog ? 'cog' : ''}`;
    const source = asset.confidence || asset.source || 'asset';
    row.innerHTML = `<div class="min-w-0"><div class="asset-title">${escapeHtml(asset.product)} · ${escapeHtml(asset.filename)}</div><div class="asset-meta mono">${escapeHtml(source)} · ${escapeHtml(asset.url)}</div></div><div class="row-actions">${asset.isCog ? '<button class="icon-btn stream" data-action="stream" title="Stream COG to map"><i data-lucide="monitor-play"></i></button>' : ''}<button class="icon-btn" data-action="copy" title="Copy URL"><i data-lucide="copy"></i></button><a class="icon-btn" title="Open asset" target="_blank" rel="noreferrer" href="${asset.url}"><i data-lucide="external-link"></i></a></div>`;
    row.querySelector('[data-action="copy"]')?.addEventListener('click', () => copyText(asset.url, 'Asset URL copied.'));
    row.querySelector('[data-action="stream"]')?.addEventListener('click', () => streamCogAsset(item, asset));
    container.appendChild(row);
  });
}

async function streamCogAsset(item, asset) {
  toast(`Streaming ${getFilename(asset.url)}\nStarting byte validation...`, { duration: 5000 });
  try {
    const georaster = await loadCog(asset.url, p => {
      if (p.percent != null) toast(`Downloading COG: ${p.percent}%`, { duration: 1200 });
    });
    addRasterLayer(item.id, georaster, asset.filename);
    toast(`COG rendered: ${asset.filename}`, { type: 'success', duration: 5000 });
  } catch (err) {
    toast(`GeoTIFF streaming failed.\n${err.message}`, { type: 'error', duration: 16000 });
  }
}

function overlaySelectedPreview() {
  const item = state.selectedItem;
  if (!item) return;
  const assets = getAdapter(item.provider).getAssets(item, item.sourceUrl);
  const preview = assets.find(a => a.isPreview);
  if (!preview) return toast('No preview image found for this item.', { type: 'error' });
  addPreviewOverlay(item, preview.url);
  toast('Preview overlay added.', { type: 'success' });
}

function renderMetadata(item) {
  const props = item.properties || {};
  const keys = ['datetime', 'platform', 'constellation', 'sar:instrument_mode', 'sar:polarizations', 'sar:product_type', 'view:incidence_angle', 'gsd', 'umbra:target_name', 'umbra:task_id'];
  const rows = [];
  rows.push(['ID', item.id]);
  rows.push(['Provider', item.provider]);
  rows.push(['Source URL', item.sourceUrl]);
  for (const key of keys) if (props[key] != null) rows.push([key, Array.isArray(props[key]) ? props[key].join(', ') : props[key]]);
  document.getElementById('metadata-grid').innerHTML = rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('');
}

function renderAnalytics() {
  const items = state.filteredItems;
  const incidenceBuckets = { '0-20°': 0, '20-30°': 0, '30-40°': 0, '40-50°': 0, '50-60°': 0, '60°+': 0 };
  const providers = {};
  const platforms = {};
  for (const item of items) {
    const inc = Number(item.properties?.['view:incidence_angle'] ?? item.properties?.['sar:incidence_angle']);
    if (!Number.isNaN(inc)) {
      if (inc < 20) incidenceBuckets['0-20°']++;
      else if (inc < 30) incidenceBuckets['20-30°']++;
      else if (inc < 40) incidenceBuckets['30-40°']++;
      else if (inc < 50) incidenceBuckets['40-50°']++;
      else if (inc < 60) incidenceBuckets['50-60°']++;
      else incidenceBuckets['60°+']++;
    }
    providers[item.provider || 'generic'] = (providers[item.provider || 'generic'] || 0) + 1;
    const platform = item.properties?.platform || summarizeItem(item).platform || 'Unknown';
    platforms[platform] = (platforms[platform] || 0) + 1;
  }
  charts.incidence = drawChart('incidence-chart', charts.incidence, 'bar', Object.keys(incidenceBuckets), Object.values(incidenceBuckets));
  charts.provider = drawChart('provider-chart', charts.provider, 'doughnut', Object.keys(providers), Object.values(providers));
  charts.platform = drawChart('platform-chart', charts.platform, 'pie', Object.keys(platforms), Object.values(platforms));
}

function drawChart(canvasId, existing, type, labels, data) {
  const ctx = document.getElementById(canvasId);
  if (!ctx || !window.Chart) return null;
  if (existing) existing.destroy();
  return new Chart(ctx, {
    type,
    data: { labels, datasets: [{ data, label: 'Items' }] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: '#94a3b8', boxWidth: 9, font: { size: 10 } } } },
      scales: type === 'bar' ? {
        x: { ticks: { color: '#94a3b8' }, grid: { display: false } },
        y: { ticks: { color: '#94a3b8', precision: 0 }, grid: { color: '#1e293b' } }
      } : undefined
    }
  });
}

function renderReferenceLinks(preset) {
  const refs = preset.referenceUrls?.length ? preset.referenceUrls : [['Loaded STAC URL', preset.url || '']];
  document.getElementById('reference-links').innerHTML = refs.filter(([, url]) => url).map(([label, url]) => `<div class="reference-link"><a href="${url}" target="_blank" rel="noreferrer"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(url)}</a><button class="icon-btn" data-copy="${escapeHtml(url)}"><i data-lucide="copy"></i></button></div>`).join('');
  document.querySelectorAll('[data-copy]').forEach(btn => btn.addEventListener('click', () => copyText(btn.dataset.copy, 'Reference URL copied.')));
  refreshIcons();
}

function copyText(text, successMessage) {
  navigator.clipboard?.writeText(text).then(() => toast(successMessage, { type: 'success' })).catch(() => {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(successMessage, { type: 'success' });
  });
}

function formatDate(value) {
  if (!value) return 'Unknown date';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

function stripRuntimeFields(item) {
  if (!item) return null;
  const { sourceUrl, provider, ...clean } = item;
  return { ...clean, sourceUrl, provider };
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
}
