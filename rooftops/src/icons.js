const glyph = {
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2z"/>',
  edit: 'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',
  sound: 'M3 9h4l6-5v16l-6-5H3zM17 8q3.4 4 0 8M20 5q5 7 0 14',
  mute: 'M3 9h4l6-5v16l-6-5H3zM17 9l5 6M17 15l5-6',
  full: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  settings:
    '<path d="m10 2-.7 2.3-2 .95-2.4-.52L2.6 9l1.7 1.6V13l-1.7 1.85L5 19.1l2.38-.53 1.94 1.1L10 22h4l.65-2.3 2.02-1.08 2.38.48 2.35-4.2-1.68-1.77v-2.26L21.4 9 19 4.75l-2.35.5-2-.96L14 2Z"/><circle cx="12" cy="12" r="3.4"/>',
  down: 'M5 9l7 7 7-7',
  up: 'M4 14l8-8 8 8M4 20l8-8 8 8',
  play: '<path d="M4 2v20l17-10Z" fill="currentColor"/>',
  plus: 'M12 3v18M3 12h18',
  join: 'M14 4h7v16h-7M3 12h13M10 6l6 6-6 6',
  keyboard:
    '<rect x="1" y="5" width="22" height="15" rx="2"/><path d="M5 9h.2m3.2 0h.2m3.2 0h.2m3.2 0h.2m3.2 0h.2M5 12.5h.2m3.2 0h.2m3.2 0h.2m3.2 0h.2m3.2 0h.2M8 16h8"/>',
  signal: '<path d="M3 21v-3m5 3v-7m5 7V9m5 12V4" stroke-width="3" stroke-linecap="square"/>',
  target: '<circle cx="12" cy="12" r="8"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6M12 12h.1"/>',
  close: 'M5 5l14 14M5 19 19 5',
  pause: 'M8 5v14M16 5v14',
  fire: 'M3 16 14 5 21 3l-2 7L8 21ZM12 7l5 5M5 14l5 5',
  dash: 'M5 5l7 7-7 7M13 5l7 7-7 7',
  slide: 'M3 6h9M3 12h17M3 18h9M14 7l6 5-6 5',
  reload: 'M4 9a8.5 8.5 0 1 1 1 9M3 4v6h6',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M15 6V3H3v12h3"/>',
}
export function icon(key) {
  const path = glyph[key]
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' +
    (path.startsWith('<') ? path : '<path d="' + path + '"/>') +
    '</svg>'
  )
}
export function icons() {
  document.querySelectorAll('i[data-icon]').forEach((i) => (i.innerHTML = icon(i.dataset.icon)))
}
const silhouettes = [
  'M2 17h9v1h15v-6h3l2-4 3 1v4h27v-2h10V5h10l4 7h19l2 2h33l-3 14-25-6H98l3 13h-8l-6-12h-8l-4 2-5 14-12-4 5-13H36v-2H10v2H2ZM39 16v2h4v-2zm7 0v2h4v-2zm7 0v2h4v-2Z',
  'M13 12h19V9h7v3h29V6h9l3 6h15l1 3h24l6 11h-9l-8-6-15 1 3 14h-10l-4-12H60l-1 16-9-1-1-17H31v-2H13Z',
  'M0 14h15v1h34v-2h16v-3h4V8H57V3h31v5H76v2h5v3h27l31 5v11l-27-7H99l-4 3 1 9h-8l-5-11H72v8H60v-9H45v-4H15v2H0Z',
  'M2 12h26V9h4v3h35V9h21v3h19l32 8-4 12-25-11H95l-4 3 3 13h-9l-6-15H65v-3H53v5H24v-3H9v-4H2Z',
]
export const gunIcon = (n) =>
  '<svg aria-hidden="true" viewBox="0 0 140 42" fill="currentColor" fill-rule="evenodd"><path d="' +
  silhouettes[n] +
  '"/></svg>'
