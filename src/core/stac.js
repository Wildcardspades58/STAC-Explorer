import { fetchJson } from './http.js';
import { normalizeStacInput, translateS3Url } from './url.js';

export function getNodeType(node) {
  if (!node) return 'unknown';
  if (node.type === 'Feature') return 'item';
  if (node.type === 'FeatureCollection') return 'item-collection';
  if (node.type === 'Collection') return 'collection';
  if (node.stac_version && node.links) return node.type || 'catalog';
  if (node.conformsTo && Array.isArray(node.conformsTo)) return 'stac-api';
  if (Array.isArray(node.collections)) return 'stac-api-collections';
  return 'json';
}

export async function loadStacNode(rawUrl) {
  const url = normalizeStacInput(rawUrl);
  const node = await fetchJson(url);
  return { url, node, type: getNodeType(node), links: extractNavigableLinks(node, url) };
}

export function extractNavigableLinks(node, sourceUrl) {
  const links = [];
  if (Array.isArray(node?.links)) {
    for (const link of node.links) {
      if (!link?.href) continue;
      const rel = String(link.rel || '').toLowerCase();
      if (['child', 'item', 'collection', 'root', 'parent'].includes(rel)) {
        links.push({
          rel,
          title: link.title || link.id || link.href.split('/').filter(Boolean).pop() || rel,
          href: translateS3Url(link.href, sourceUrl)
        });
      }
    }
  }
  if (Array.isArray(node?.collections)) {
    for (const col of node.collections) {
      if (!col?.id) continue;
      links.push({ rel: 'collection', title: col.title || col.id, href: new URL(`collections/${col.id}`, sourceUrl.endsWith('/') ? sourceUrl : `${sourceUrl}/`).href });
    }
  }
  return dedupeLinks(links);
}

function dedupeLinks(links) {
  const seen = new Set();
  return links.filter(link => {
    if (seen.has(link.href)) return false;
    seen.add(link.href);
    return true;
  });
}

export function itemFromNode(node) {
  if (!node) return [];
  if (node.type === 'Feature') return [node];
  if (node.type === 'FeatureCollection' && Array.isArray(node.features)) return node.features;
  return [];
}

export async function crawlStaticCatalog(startUrl, handlers, options = {}) {
  const limit = Number(options.limit || 250);
  const concurrency = Number(options.concurrency || 8);
  const queue = [normalizeStacInput(startUrl)];
  const seen = new Set(queue);
  const state = { active: 0, completed: 0, stopped: false };

  handlers.onStart?.({ limit, concurrency });

  return await new Promise(resolve => {
    const pump = () => {
      if (state.stopped) return doneIfIdle();
      while (state.active < concurrency && queue.length > 0 && handlers.getItemCount() < limit) {
        const url = queue.shift();
        state.active++;
        handlers.onProgress?.({ ...state, queued: queue.length, url });
        fetchJson(url, { timeoutMs: 20000 })
          .then(node => {
            state.completed++;
            const items = itemFromNode(node);
            for (const item of items) handlers.onItem?.(url, item);
            if (items.length === 0 && node?.links) {
              for (const link of extractNavigableLinks(node, url)) {
                if ((link.rel === 'child' || link.rel === 'item' || link.rel === 'collection') && !seen.has(link.href)) {
                  seen.add(link.href);
                  queue.push(link.href);
                }
              }
            }
          })
          .catch(err => handlers.onError?.(url, err))
          .finally(() => {
            state.active--;
            handlers.onProgress?.({ ...state, queued: queue.length, url });
            doneIfIdle() || setTimeout(pump, 0);
          });
      }
      doneIfIdle();
    };
    const doneIfIdle = () => {
      if (state.active === 0 && (queue.length === 0 || handlers.getItemCount() >= limit || state.stopped)) {
        handlers.onDone?.({ ...state, queued: queue.length, seen: seen.size });
        resolve({ ...state, queued: queue.length, seen: seen.size });
        return true;
      }
      return false;
    };
    handlers.stop = () => { state.stopped = true; };
    pump();
  });
}
