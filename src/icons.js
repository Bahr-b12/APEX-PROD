const icons = {
  reset: '<path d="M3 11a9 9 0 1 1 2.5 7M3 5v6h6"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  camera: '<path d="M4 6h4l2-2h4l2 2h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="12.5" r="3.5"/>',
  lane: '<path d="m3 21 4-18m14 18L17 3m-5 0v3m0 3v3m0 3v3m0 3h.01"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M8 15h8"/>',
  wave: '<path d="M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 1 0 14 0v-2m-7 9v3m-3 0h6"/>',
  message: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.3-4.1A8.5 8.5 0 1 1 21 11.5Z"/><path d="M9 10h6m-6 4h4"/>',
  send: '<path d="M22 2 9.8 14.2M22 2l-7.7 20L9.8 14.2 2 9.7 22 2Z"/>',
  gauge: '<path d="M4 18a9 9 0 1 1 16 0ZM12 14l4-6"/><circle cx="12" cy="14" r="1"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  left: '<path d="M9 4 4 9l5 5M4 9h9a6 6 0 0 1 6 6v5"/>',
  right: '<path d="m15 4 5 5-5 5m5-5h-9a6 6 0 0 0-6 6v5"/>',
  network: '<path d="M3 12h8m0 0 8-7m-8 7 8 7m-4-14h4v4m-4 10h4v-4"/>',
  palette: '<path d="M12 21a9 9 0 1 1 9-9c0 2.2-1.8 3.4-3.6 3.4h-2.1a1.8 1.8 0 0 0-1.3 3.1 1.5 1.5 0 0 1-1 2.5Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v6.5m-7.8 7 5.6-3.2m12 3.2-5.6-3.2"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="1.5"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M10 10h4v4h-4z"/>',
  volume: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  mute: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m16 9 6 6m0-6-6 6"/>',
  horn: '<path d="M3 10v4h3l8 5V5L6 10H3Z"/><path d="M18 8.5c1 1 1.5 2.2 1.5 3.5s-.5 2.5-1.5 3.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  sliders: '<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
  cube: '<path d="m12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4Z"/><path d="m4 7.4 8 4.6 8-4.6M12 12v9.2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
};

export function renderIcons(root = document) {
  for (const element of root.querySelectorAll('[data-icon]')) {
    element.setAttribute('aria-hidden', 'true');
    element.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[element.dataset.icon]}</svg>`;
  }
}
