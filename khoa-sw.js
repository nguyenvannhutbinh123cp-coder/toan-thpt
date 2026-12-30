// Giai ma sach da khoa ngay tren may nguoi doc. Khoa nam sau dau # cua link, khong gui len mang.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
const LOAI = {html:'text/html; charset=utf-8', json:'application/json; charset=utf-8', js:'text/javascript; charset=utf-8',
  pdf:'application/pdf', jpg:'image/jpeg', png:'image/png', mp3:'audio/mpeg', zip:'application/zip',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
const nho = new Map();
const layKhoa = id => new Promise(ok => {
  const m = indexedDB.open('khoa-sach', 1);
  m.onupgradeneeded = () => m.result.createObjectStore('k');
  m.onsuccess = () => { const r = m.result.transaction('k').objectStore('k').get(id);
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(); };
  m.onerror = () => ok();
});
async function cat(h) {                          // nho them khoa cua tep kem ma trang nay dung
  const k = Uint8Array.from(h.match(/../g), x => parseInt(x, 16));
  const id = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', k)).slice(0, 8));
  await new Promise(ok => { const m = indexedDB.open('khoa-sach', 1);
    m.onupgradeneeded = () => m.result.createObjectStore('k');
    m.onsuccess = () => { const t = m.result.transaction('k', 'readwrite'); t.objectStore('k').put(k, id); t.oncomplete = ok; };
    m.onerror = ok; });
}
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
async function giai(goi) {                       // goi = 'KS1' + ma khoa 8 byte + iv 12 byte + du lieu
  const k = await layKhoa(hex(goi.slice(3, 11)));
  if (!k) return null;
  const key = await crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['decrypt']);
  return crypto.subtle.decrypt({name: 'AES-GCM', iv: goi.slice(11, 23)}, key, goi.slice(23));
}
async function xuLy(req) {
  const url = new URL(req.url); url.hash = '';
  const duoi = url.pathname.endsWith('/') ? 'html' : url.pathname.split('.').pop().toLowerCase();
  let ro = nho.get(url.href);
  if (!ro) {
    const res = await fetch(url.href, {cache: 'no-cache'});
    if (!res.ok) return res;
    const tho = new Uint8Array(await res.arrayBuffer());
    let goi = null;
    if (tho[0] === 75 && tho[1] === 83 && tho[2] === 49) goi = tho;
    else if (duoi === 'html') {
      const m = new TextDecoder().decode(tho).match(/<!--KS1:([A-Za-z0-9+\/=]+)-->/);
      if (m) goi = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0));
    }
    if (!goi) return fetch(req);                 // tep khong khoa
    const d = await giai(goi);
    if (!d) return new Response(tho, {headers: {'Content-Type': duoi === 'html' ? LOAI.html : 'application/octet-stream'}});
    if (duoi === 'html') for (const x of new TextDecoder().decode(d.slice(0, 20000)).matchAll(/<!--KHOA:([0-9a-f]{32})-->/g)) await cat(x[1]);
    ro = d; nho.set(url.href, ro);
    if (nho.size > 30) nho.delete(nho.keys().next().value);
  }
  const h = {'Content-Type': LOAI[duoi] || 'application/octet-stream', 'Accept-Ranges': 'bytes'};
  const r = (req.headers.get('range') || '').match(/bytes=(\d*)-(\d*)/);
  if (!r) return new Response(ro, {headers: h});
  const a = r[1] ? +r[1] : ro.byteLength - +r[2], b = r[1] && r[2] ? Math.min(+r[2], ro.byteLength - 1) : ro.byteLength - 1;
  h['Content-Range'] = `bytes ${a}-${b}/${ro.byteLength}`;
  return new Response(ro.slice(a, b + 1), {status: 206, headers: h});
}
self.addEventListener('fetch', e => {
  if (e.request.method === 'GET' && new URL(e.request.url).origin === self.location.origin) e.respondWith(xuLy(e.request));
});
