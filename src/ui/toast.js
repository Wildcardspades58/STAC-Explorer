let timeout = null;

export function toast(message, options = {}) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.style.borderLeftColor = options.type === 'error' ? '#ef4444' : options.type === 'success' ? '#22c55e' : '#6366f1';
  el.classList.remove('hidden');
  clearTimeout(timeout);
  timeout = setTimeout(() => el.classList.add('hidden'), options.duration || 6500);
}

export function refreshIcons() {
  if (window.lucide?.createIcons) window.lucide.createIcons();
}
