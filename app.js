/* Geteilte Reise aus dem WoMo Tracker anzeigen.
   Die Daten (reise.json) und Fotos liegen auf dem Google Drive des Reisenden und sind für
   „jeder mit dem Link“ freigegeben. Der Link enthält die Datei-ID: ?r=<ID> */
'use strict';

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const flag = cc => cc && /^[A-Za-z]{2}$/.test(cc) ? String.fromCodePoint(...cc.toUpperCase().split('').map(c => 0x1F1E6 + c.charCodeAt(0) - 65)) : '';
const fmtDate = ts => new Date(ts).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtDay = ts => new Date(ts).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtTime = ts => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtKm = m => (m / 1000).toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' km';
const thumb = (id, w) => 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + w;
const isVideo = m => String(m.mime || '').indexOf('video') === 0;

function message(title, text) {
  $('#app').innerHTML = '<div class="msg"><b>' + esc(title) + '</b>' + esc(text || '') + '</div>';
}

async function load() {
  const q = new URLSearchParams(location.search);
  if (q.get('demo')) return demoData();
  const id = q.get('r');
  if (!id) throw { title: 'Kein Reise-Link', text: 'Öffne den Link, den du bekommen hast, vollständig.' };
  const key = (window.RT_CFG || {}).apiKey;
  if (!key) throw { title: 'Seite noch nicht eingerichtet', text: 'Es fehlt der Schlüssel für Google Drive.' };
  const r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&key=' + encodeURIComponent(key), { cache: 'no-store' });
  if (r.status === 404 || r.status === 403) throw { title: 'Diese Reise ist nicht (mehr) geteilt', text: 'Frag nach einem neuen Link.' };
  if (!r.ok) throw { title: 'Die Reise konnte nicht geladen werden', text: 'Bitte später noch einmal versuchen (Fehler ' + r.status + ').' };
  return r.json();
}

let gallery = [], gi = 0;

function render(d) {
  document.title = d.name + ' – Reise';
  const ents = (d.entries || []).slice().sort((a, b) => a.ts - b.ts);
  const countries = (d.stats && d.stats.countries) || [];
  let html = '<header><h1>' + esc(d.name) + '</h1><div class="sub">' + fmtDate(d.from) + ' – ' + (d.ongoing ? 'heute (läuft noch)' : fmtDate(d.to)) + '</div>' +
    '<div class="stats">' +
      (d.stats && d.stats.dist ? '<div class="stat"><span>Strecke</span><b>' + fmtKm(d.stats.dist) + '</b></div>' : '') +
      (d.stats && d.stats.nights ? '<div class="stat"><span>Nächte</span><b>' + d.stats.nights + '</b></div>' : '') +
      (countries.length ? '<div class="stat"><span>Länder</span><b>' + countries.map(flag).join(' ') + '</b></div>' : '') +
      '<div class="stat"><span>Einträge</span><b>' + ents.length + '</b></div>' +
    '</div></header><div id="map"></div><main>';
  if (!ents.length) html += '<div class="msg" style="margin:30px auto">Noch keine Tagebuch-Einträge.</div>';
  let day = '';
  gallery = [];
  ents.forEach((e, i) => {
    const dd = fmtDay(e.ts);
    if (dd !== day) { day = dd; html += '<div class="day">' + esc(dd) + '</div>'; }
    const title = e.title || e.place || 'Eintrag';
    html += '<article class="entry" id="e' + i + '"><h2><span class="ic">' + esc(e.icon || '📍') + '</span>' + esc(title) + '</h2>' +
      '<div class="meta">' + fmtTime(e.ts) + (e.place && e.title ? ' · ' + esc(e.place) : '') + ' ' + flag(e.cc) +
        (e.lat != null ? ' · <a href="#" data-map="' + i + '">auf der Karte</a>' : '') + '</div>' +
      (e.text ? '<div class="text">' + esc(e.text) + '</div>' : '');
    if (e.media && e.media.length) {
      html += '<div class="grid">' + e.media.map(m => {
        const k = gallery.push({ m: m, cap: title, e: i }) - 1;
        return '<button data-g="' + k + '" aria-label="' + (isVideo(m) ? 'Video' : 'Foto') + ' öffnen"><img loading="lazy" alt="" src="' + thumb(m.id, 400) + '">' +
          (isVideo(m) ? '<span class="vid">▶ Video</span>' : '') + '</button>';
      }).join('') + '</div>';
    }
    html += '</article>';
  });
  html += '</main><footer>Erstellt mit dem WoMo Tracker</footer>';
  $('#app').innerHTML = html;
  drawMap(d, ents);
}

let map = null;
const markers = [];
function drawMap(d, ents) {
  if (!window.L) { $('#map').style.display = 'none'; return; }
  map = L.map('map', { zoomControl: true, scrollWheelZoom: false });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap-Mitwirkende' }).addTo(map);
  map.attributionControl.setPrefix(false);
  const all = [];
  (d.tracks || []).forEach((t, i) => {
    if (t.length < 2) return;
    L.polyline(t, { color: i % 2 ? '#5B5FD6' : '#1F7FDB', weight: 4, opacity: .85 }).addTo(map);
    t.forEach(p => all.push(p));
  });
  (d.stays || []).forEach(s => {
    L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: '<div class="moon">☾</div>', iconSize: [24, 24], iconAnchor: [12, 12] }) })
      .addTo(map).bindPopup('<b>' + esc(s.name) + '</b><br>' + s.nights + (s.nights === 1 ? ' Nacht' : ' Nächte'));
  });
  ents.forEach((e, i) => {
    if (e.lat == null || e.lon == null) return;
    all.push([e.lat, e.lon]);
    const mk = L.marker([e.lat, e.lon], { zIndexOffset: 500, icon: L.divIcon({ className: '', html: '<div class="epin">' + esc(e.icon || '📍') + '</div>', iconSize: [36, 36], iconAnchor: [18, 18] }) })
      .addTo(map).on('click', () => focusEntry(i));
    markers[i] = mk;
  });
  if (all.length > 1) map.fitBounds(L.latLngBounds(all), { padding: [24, 24], maxZoom: 14 });
  else if (all.length) map.setView(all[0], 12);
  else map.setView([51, 10], 5);
}
function focusEntry(i) {
  const el = document.getElementById('e' + i);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.querySelectorAll('.entry.hl').forEach(x => x.classList.remove('hl'));
  el.classList.add('hl');
}

// ---------- Großansicht ----------
// nur die Fotos DIESES Eintrags blättern, nicht alle Fotos der Reise
function step(d) {
  const grp = gallery.map((g, k) => k).filter(k => gallery[k].e === gallery[gi].e);
  const p = grp.indexOf(gi);
  show(grp[(p + d + grp.length) % grp.length]);
}
function show(k) {
  if (!gallery.length || !gallery[k]) return;
  gi = k;
  const g = gallery[gi];
  const grp = gallery.filter(x => x.e === g.e), pos = grp.indexOf(g);
  $('#lbBody').innerHTML = isVideo(g.m)
    ? '<iframe src="https://drive.google.com/file/d/' + encodeURIComponent(g.m.id) + '/preview" allow="autoplay; fullscreen" allowfullscreen></iframe>'
    : '<img alt="" src="' + thumb(g.m.id, 2000) + '">';
  $('#lbCap').textContent = g.cap + (grp.length > 1 ? ' · ' + (pos + 1) + ' / ' + grp.length : '');
  document.querySelectorAll('#lb .p, #lb .n').forEach(b => { b.style.display = grp.length > 1 ? '' : 'none'; });
  $('#lb').classList.add('open');
}
function closeLb() { $('#lb').classList.remove('open'); $('#lbBody').innerHTML = ''; }
document.addEventListener('click', e => {
  const g = e.target.closest('[data-g]'); if (g) { show(Number(g.dataset.g)); return; }
  const m = e.target.closest('[data-map]');
  if (m) {
    e.preventDefault();
    const mk = markers[Number(m.dataset.map)];
    if (mk && map) { $('#map').scrollIntoView({ behavior: 'smooth' }); map.setView(mk.getLatLng(), 14); }
    return;
  }
  if (e.target.closest('#lb .x')) closeLb();
  else if (e.target.closest('#lb .p')) step(-1);
  else if (e.target.closest('#lb .n')) step(1);
  else if (e.target.id === 'lb') closeLb();
});
document.addEventListener('keydown', e => {
  if (!$('#lb').classList.contains('open')) return;
  if (e.key === 'Escape') closeLb(); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
});
let tx = null;
$('#lb').addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
$('#lb').addEventListener('touchend', e => {
  if (tx == null) return;
  const dx = e.changedTouches[0].clientX - tx; tx = null;
  if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
}, { passive: true });

// ---------- Beispiel (?demo=1) ----------
function demoData() {
  const t0 = Date.now() - 6 * 86400000;
  const line = (a, b) => { const o = []; for (let i = 0; i <= 40; i++) { const f = i / 40; o.push([a[0] + (b[0] - a[0]) * f + Math.sin(f * 9) * .01, a[1] + (b[1] - a[1]) * f]); } return o; };
  return {
    name: 'Mosel & Luxemburg', from: t0, to: t0 + 5 * 86400000, ongoing: false,
    stats: { dist: 512000, nights: 5, countries: ['DE', 'LU'] },
    tracks: [line([50.11, 8.68], [49.92, 7.07]), line([49.92, 7.07], [49.61, 6.13])],
    stays: [{ lat: 49.92, lon: 7.07, name: 'Bernkastel-Kues', nights: 3 }, { lat: 49.61, lon: 6.13, name: 'Luxemburg', nights: 2 }],
    entries: [
      { ts: t0 + 3 * 3600000, lat: 49.93, lon: 7.06, icon: '🏞️', title: 'Wanderung zur Burg Landshut', place: 'Bernkastel-Kues', cc: 'DE', text: 'Herrlicher Blick über die Mosel.\nAbends Riesling am Ufer.', media: [] },
      { ts: t0 + 2 * 86400000, lat: 49.61, lon: 6.13, icon: '🏰', title: '', place: 'Luxemburg', cc: 'LU', text: 'Altstadt und Kasematten.', media: [] }
    ]
  };
}

load().then(render).catch(e => message(e.title || 'Fehler', e.text || (e.message || '')));
