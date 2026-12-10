// API flipbook: baca buku (publik) + upload/kelola buku (admin, dilindungi PIN).
// PIN dibaca dari env BOOK_ADMIN_PIN (diatur di Netlify, tidak ada di kode).
// Penyimpanan: Netlify Blobs, store "books":
//   meta/<id>          -> JSON {id,title,ratio,pages,status,created}
//   page/<id>/<n>      -> JPEG halaman ke-n (1..pages)
//   rl/<kunci>         -> penghitung percobaan PIN yang gagal
import { createHash, timingSafeEqual, randomInt } from 'node:crypto';

const MAX_PAGES = 300;
const MAX_IMG = 5 * 1024 * 1024; // batas body function Netlify ±6 MB
// ID buku = slug di URL: huruf kecil, angka, tanda hubung; 3–40 karakter (id acak 10 huruf juga cocok)
const ID_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const RESERVED = new Set(['api', 'data', 'admin', 'index', 'book', 'bookadmin', 'new']);
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

const json = (o, status = 200, headers = {}) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
const sha = (s) => createHash('sha256').update(String(s)).digest();
const newId = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

// ---- pembatas percobaan PIN ------------------------------------------------
async function isLocked(store, key, max, windowMs) {
  const r = await store.get('rl/' + key, { type: 'json' });
  return !!(r && r.n >= max && Date.now() - r.t < windowMs);
}
async function addFail(store, key, windowMs) {
  const r = await store.get('rl/' + key, { type: 'json' });
  const now = Date.now();
  const fresh = r && now - r.t < windowMs;
  await store.setJSON('rl/' + key, { n: fresh ? r.n + 1 : 1, t: fresh ? r.t : now });
}

async function checkPin(req, { store, pin, ip }) {
  if (!pin) return json({ error: 'Admin belum dikonfigurasi (BOOK_ADMIN_PIN belum diatur).' }, 503);
  const ipKey = 'ip-' + sha(ip).toString('hex').slice(0, 16);
  if ((await isLocked(store, ipKey, 5, 15 * 60e3)) || (await isLocked(store, 'global', 50, 60 * 60e3))) {
    return json({ error: 'Terlalu banyak percobaan PIN. Coba lagi nanti.' }, 429);
  }
  const given = req.headers.get('x-admin-pin') || '';
  if (!timingSafeEqual(sha(given), sha(pin))) {
    await addFail(store, ipKey, 15 * 60e3);
    await addFail(store, 'global', 60 * 60e3);
    return json({ error: 'PIN salah' }, 401);
  }
  return null;
}

// ---- util ------------------------------------------------------------------
// Buku statis di /book/data/index.json dilayani lebih dulu oleh viewer, jadi slugnya tidak boleh dipakai ulang
async function isStaticBook(req, slug) {
  try {
    const r = await fetch(new URL('/book/data/index.json', req.url), { signal: AbortSignal.timeout(3000) });
    const list = await r.json();
    return Array.isArray(list) && list.some((b) => b && b.id === slug);
  } catch { return false; }
}
const getMeta = (store, id) => store.get('meta/' + id, { type: 'json' });
async function pageKeys(store, id) {
  const { blobs } = await store.list({ prefix: `page/${id}/` });
  return blobs.map((b) => b.key);
}
const isJpeg = (buf) => {
  const u = new Uint8Array(buf, 0, Math.min(3, buf.byteLength));
  return u.length === 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff;
};

// ---- handler utama (dipisah agar bisa diuji dengan store tiruan) ----------
export async function handle(req, deps) {
  const { store } = deps;
  const url = new URL(req.url);
  const m = url.pathname.match(/\/(?:book-api|book\/api)(?:\/(.*))?$/);
  let parts;
  try {
    parts = (m && m[1] ? m[1] : '').split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return json({ error: 'Path tidak valid' }, 400);
  }

  // --- admin ---
  if (parts[0] === 'admin') {
    if (req.method !== 'POST') return json({ error: 'Gunakan POST' }, 405);
    const denied = await checkPin(req, deps);
    if (denied) return denied;
    const op = parts[1];

    if (op === 'verify') return json({ ok: true });

    if (op === 'list') {
      const { blobs } = await store.list({ prefix: 'meta/' });
      const books = (await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })))).filter(Boolean);
      books.sort((a, b) => (b.created || 0) - (a.created || 0));
      return json({ books });
    }

    if (op === 'create') {
      let body;
      try { body = await req.json(); } catch { return json({ error: 'Body bukan JSON' }, 400); }
      const pages = Number(body.pages);
      if (!Number.isInteger(pages) || pages < 1 || pages > MAX_PAGES) {
        return json({ error: `Jumlah halaman harus 1–${MAX_PAGES}` }, 400);
      }
      let ratio = Number(body.ratio);
      if (!(ratio >= 0.3 && ratio <= 2.5)) ratio = 0.707;
      const title = String(body.title || '').trim().slice(0, 120) || 'Tanpa judul';
      let id;
      const slug = String(body.slug || '').trim().toLowerCase();
      if (slug) {
        if (!ID_RE.test(slug) || slug.includes('--')) {
          return json({ error: 'Alamat: huruf kecil, angka, dan tanda hubung (3–40 karakter, tidak diawali/diakhiri tanda hubung).' }, 400);
        }
        if (RESERVED.has(slug) || (await isStaticBook(req, slug))) return json({ error: 'Alamat itu tidak tersedia.' }, 409);
        if (await getMeta(store, slug)) return json({ error: 'Alamat itu sudah dipakai buku lain.' }, 409);
        id = slug;
      } else {
        id = newId();
        while (await getMeta(store, id)) id = newId();
      }
      await store.setJSON('meta/' + id, { id, title, ratio, pages, status: 'uploading', created: Date.now() });
      return json({ id });
    }

    // /admin/page/:id/:n  dan  /admin/(finish|delete)/:id
    if (!['page', 'finish', 'delete'].includes(op)) return json({ error: 'Operasi tidak dikenal' }, 404);
    const realId = parts[2];
    if (!ID_RE.test(realId || '')) return json({ error: 'ID tidak valid' }, 400);
    const meta = await getMeta(store, realId);
    if (!meta) return json({ error: 'Buku tidak ditemukan' }, 404);

    if (op === 'page') {
      // /admin/page/:id/:n  -> n ada di parts[3]
      const n = Number(parts[3]);
      if (meta.status !== 'uploading') return json({ error: 'Buku sudah selesai diunggah' }, 409);
      if (!Number.isInteger(n) || n < 1 || n > meta.pages) return json({ error: 'Nomor halaman tidak valid' }, 400);
      const buf = await req.arrayBuffer();
      if (buf.byteLength < 100 || buf.byteLength > MAX_IMG) return json({ error: 'Ukuran gambar tidak valid' }, 413);
      if (!isJpeg(buf)) return json({ error: 'Hanya JPEG' }, 415);
      await store.set(`page/${realId}/${n}`, buf);
      return json({ ok: true, n });
    }

    if (op === 'finish') {
      const keys = new Set(await pageKeys(store, realId));
      const missing = [];
      for (let n = 1; n <= meta.pages; n++) if (!keys.has(`page/${realId}/${n}`)) missing.push(n);
      if (missing.length) return json({ error: 'Halaman belum lengkap', missing: missing.slice(0, 20) }, 409);
      await store.setJSON('meta/' + realId, { ...meta, status: 'ready', ready: Date.now() });
      return json({ id: realId, url: '/book/' + realId });
    }

    if (op === 'delete') {
      for (const k of await pageKeys(store, realId)) await store.delete(k);
      await store.delete('meta/' + realId);
      return json({ ok: true });
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'Metode tidak didukung' }, 405);

  // --- publik: gambar halaman  /img/:id/:n.jpg ---
  if (parts[0] === 'img') {
    const id = parts[1] || '';
    const n = Number((parts[2] || '').replace(/\.jpg$/i, ''));
    if (!ID_RE.test(id) || !Number.isInteger(n) || n < 1) return json({ error: 'Tidak ditemukan' }, 404);
    const buf = await store.get(`page/${id}/${n}`, { type: 'arrayBuffer' });
    if (!buf) return json({ error: 'Tidak ditemukan' }, 404);
    return new Response(buf, {
      headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' },
    });
  }

  // --- publik: data buku  /:id ---
  if (parts.length === 1 && ID_RE.test(parts[0])) {
    const meta = await getMeta(store, parts[0]);
    if (!meta || meta.status !== 'ready') return json({ error: 'Tidak ditemukan' }, 404);
    return json(
      {
        title: meta.title,
        ratio: meta.ratio,
        pages: Array.from({ length: meta.pages }, (_, i) => ({
          title: 'Halaman ' + (i + 1),
          img: `/book/api/img/${meta.id}/${i + 1}.jpg`,
        })),
      },
      200,
      { 'cache-control': 'public, max-age=60' },
    );
  }

  return json({ error: 'Tidak ditemukan' }, 404);
}

export default async (req, context) => {
  const { getStore } = await import('@netlify/blobs');
  const store = getStore({ name: 'books', consistency: 'strong' });
  return handle(req, {
    store,
    pin: process.env.BOOK_ADMIN_PIN,
    ip: context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown',
  });
};
