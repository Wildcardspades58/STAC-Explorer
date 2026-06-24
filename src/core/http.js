export async function fetchJson(url, options = {}) {
  const timeoutMs = options.timeoutMs || 20000;
  const res = await fetchWithTimeout(url, { ...options, timeoutMs });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${url}`);
  return await res.json();
}

export async function fetchText(url, options = {}) {
  const timeoutMs = options.timeoutMs || 20000;
  const res = await fetchWithTimeout(url, { ...options, timeoutMs });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${url}`);
  return await res.text();
}

export async function fetchWithTimeout(url, options = {}) {
  const timeoutMs = options.timeoutMs || 20000;
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`Timed out after ${timeoutMs / 1000}s: ${url}`);
    throw err;
  } finally {
    clearTimeout(id);
  }
}

export async function fetchArrayBufferWithProgress(url, onProgress = () => {}, options = {}) {
  const res = await fetchWithTimeout(url, { timeoutMs: options.timeoutMs || 120000 });
  if (!res.ok) {
    if (res.status === 404) throw new Error(`404 Not Found: S3 did not find this object.\n\nTarget: ${url}`);
    if (res.status === 403) throw new Error(`403 Forbidden: Access blocked for this object.\n\nTarget: ${url}`);
    throw new Error(`${res.status} ${res.statusText}: ${url}`);
  }
  const total = Number(res.headers.get('content-length') || 0);
  if (!res.body || !res.body.getReader) {
    const buffer = await res.arrayBuffer();
    onProgress({ loaded: buffer.byteLength, total: buffer.byteLength, percent: 100 });
    return buffer;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress({ loaded, total, percent: total ? Math.round((loaded / total) * 100) : null });
  }
  const output = new Uint8Array(loaded);
  let offset = 0;
  chunks.forEach(chunk => { output.set(chunk, offset); offset += chunk.length; });
  return output.buffer;
}

export async function rangeProbe(url, bytes = 4096) {
  const res = await fetchWithTimeout(url, {
    headers: { Range: `bytes=0-${Math.max(3, bytes - 1)}` },
    timeoutMs: 15000
  });
  if (!res.ok && res.status !== 206) throw new Error(`${res.status} ${res.statusText}: ${url}`);
  return await res.arrayBuffer();
}
