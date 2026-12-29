'use strict';
// Live Roblox numbers for the public site: any game in public/data.json with a universeId
// gets its CCU / visits / icon pulled from Roblox's public APIs and cached for 5 minutes.
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'public', 'data.json');
const TTL = 5 * 60 * 1000;
let cache = { t: 0, out: { games: {}, placeToUniverse: {}, media: [], totals: { playing: 0, visits: 0 } } };

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function tryHosts(p, hosts) {
  for (const h of hosts) { try { return await getJson(`https://${h}${p}`); } catch {} }
  return null;
}

const uidCache = new Map(); // placeId -> universeId
async function universeOf(placeId) {
  if (uidCache.has(placeId)) return uidCache.get(placeId);
  const j = await tryHosts(`/universes/v1/places/${placeId}/universe`, ['apis.roblox.com', 'apis.roproxy.com']);
  const u = j && j.universeId ? String(j.universeId) : null;
  if (u) uidCache.set(placeId, u);
  return u;
}

async function refresh() {
  let games0 = [];
  try { games0 = JSON.parse(fs.readFileSync(DATA, 'utf8')).games || []; } catch {}
  const placeToUniverse = {};
  const ids = [];
  const resolved = await Promise.all(games0.slice(0, 50).map(async (g) => {
    let u = /^\d+$/.test(String(g.universeId || '')) ? String(g.universeId) : null;
    if (!u && /^\d+$/.test(String(g.placeId || ''))) u = await universeOf(String(g.placeId));
    return [g, u];
  }));
  for (const [g, u] of resolved) if (u) { ids.push(u); if (g.placeId) placeToUniverse[String(g.placeId)] = u; }
  const uniq = [...new Set(ids)];
  if (!uniq.length) return { games: {}, placeToUniverse: {}, media: [], totals: { playing: 0, visits: 0 } };
  const q = uniq.join(',');
  const [g, t, m] = await Promise.all([
    tryHosts(`/v1/games?universeIds=${q}`, ['games.roblox.com', 'games.roproxy.com']),
    tryHosts(`/v1/games/icons?universeIds=${q}&size=512x512&format=Png&isCircular=false`, ['thumbnails.roblox.com', 'thumbnails.roproxy.com']),
    tryHosts(`/v1/games/multiget/thumbnails?universeIds=${q}&countPerUniverse=8&defaults=false&size=768x432&format=Png&isCircular=false`, ['thumbnails.roblox.com', 'thumbnails.roproxy.com']),
  ]);
  if (!g) throw new Error('Roblox unreachable');
  const games = {};
  let playing = 0, visits = 0;
  for (const x of g.data || []) {
    games[x.id] = { playing: x.playing || 0, visits: x.visits || 0, placeId: x.rootPlaceId ? String(x.rootPlaceId) : null, name: x.name || null, icon: null, shots: [] };
    playing += x.playing || 0;
    visits += x.visits || 0;
  }
  for (const x of (t && t.data) || []) {
    if (games[x.targetId] && x.state === 'Completed' && /^https:\/\//.test(x.imageUrl || '')) games[x.targetId].icon = x.imageUrl;
  }
  for (const u of (m && m.data) || []) {
    const gm = games[u.universeId]; if (!gm) continue;
    for (const th of u.thumbnails || []) if (th.state === 'Completed' && /^https:\/\//.test(th.imageUrl || '')) gm.shots.push(th.imageUrl);
  }
  // hero slideshow list: interleave the shots of every game so they alternate
  const media = [];
  for (let i = 0; i < 8; i++) for (const id of uniq) { const s = games[id] && games[id].shots[i]; if (s) media.push(s); }
  return { games, placeToUniverse, media, totals: { playing, visits } };
}

let inflight = null;
function kick() {
  if (inflight) return inflight;
  inflight = refresh()
    .then((out) => { cache = { t: Date.now(), out }; })
    .catch((e) => { console.error('[stats]', e.message); cache.t = Date.now() - TTL + 60 * 1000; }) // keep old data, retry in a minute
    .finally(() => { inflight = null; });
  return inflight;
}
// Never makes a visitor wait on Roblox: returns what we have; refreshes in the background.
async function get() {
  if (Date.now() - cache.t >= TTL) {
    const p = kick();
    if (cache.t === 0) await Promise.race([p, new Promise((r) => setTimeout(r, 3500))]);  // very first load only: wait briefly
  }
  return cache.out;
}

module.exports = { get };
