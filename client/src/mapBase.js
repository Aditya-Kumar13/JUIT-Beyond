import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
export const getJson = (url, signal) => fetch(url, { signal }).then((r) => r.ok ? r.json() : Promise.reject(new Error('Could not load the map data.')));
export const tip = (text) => { const e = document.createElement('span'); e.textContent = text; return e; }; // text only, never HTML
export function createMap(el, options) {
  const map = L.map(el, { worldCopyJump: true, zoomSnap: 0.25, ...options }).setView([20, 10], 1.5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 18 }).addTo(map);
  return map;
}
