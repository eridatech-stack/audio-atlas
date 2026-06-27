// =============================================================
//  Hosted visitor guides
//  -----------------------------------------------------------
//  POST /api/publish/:tourId      — publish, returns slug + URL
//  POST /api/publish/:tourId/unpublish
//  GET  /g/:slug                  — visitor-facing guide HTML
//  GET  /g/:slug/tour.json        — visitor manifest
// =============================================================

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { query, queryOne, insertReturningId } = require('../db');
const { requireAuth } = require('../auth-middleware');
const { canAccess } = require('./tours');

const router = express.Router();

function slugify(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function uniqueSlug(base) {
  let candidate = base || 'tour';
  let attempt = 0;
  while (true) {
    const suffix = attempt === 0 ? '' : '-' + crypto.randomBytes(3).toString('hex');
    const test = candidate + suffix;
    const exists = await queryOne(`SELECT id FROM published_guides WHERE slug = ?`, [test]);
    if (!exists) return test;
    attempt++;
    if (attempt > 5) return candidate + '-' + crypto.randomBytes(4).toString('hex');
  }
}

// ----- POST /api/publish/:tourId -----
router.post('/publish/:tourId', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.tourId);
  const tour = await queryOne(`SELECT owner_id, title FROM tours WHERE id = ?`, [tourId]);
  if (!tour) return res.status(404).json({ error: 'Tour not found.' });
  if (tour.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can publish.' });

  const existing = await queryOne(`SELECT slug FROM published_guides WHERE tour_id = ?`, [tourId]);
  let slug;
  if (existing) {
    slug = existing.slug;
    await query(`UPDATE published_guides SET is_public = TRUE WHERE tour_id = ?`, [tourId]);
  } else {
    slug = await uniqueSlug(slugify(req.body?.slug || tour.title));
    await insertReturningId(
      `INSERT INTO published_guides (tour_id, owner_id, slug, is_public) VALUES (?, ?, ?, TRUE)`,
      [tourId, req.user.id, slug]
    );
  }
  const baseUrl = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3001}`;
  res.json({ slug, url: `${baseUrl}/g/${slug}` });
});

// ----- POST /api/publish/:tourId/unpublish -----
router.post('/publish/:tourId/unpublish', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.tourId);
  const tour = await queryOne(`SELECT owner_id FROM tours WHERE id = ?`, [tourId]);
  if (!tour) return res.status(404).json({ error: 'Tour not found.' });
  if (tour.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can unpublish.' });
  await query(`UPDATE published_guides SET is_public = FALSE WHERE tour_id = ?`, [tourId]);
  res.json({ ok: true });
});

// ----- GET /api/publish/:tourId — publish status -----
router.get('/publish/:tourId', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.tourId);
  const access = await canAccess(tourId, req.user.id);
  if (!access) return res.status(404).json({ error: 'Tour not found.' });
  const pub = await queryOne(`SELECT slug, is_public, view_count, published_at FROM published_guides WHERE tour_id = ?`, [tourId]);
  if (!pub) return res.json({ published: false });
  const baseUrl = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3001}`;
  res.json({
    published: pub.is_public,
    slug: pub.slug,
    url: `${baseUrl}/g/${pub.slug}`,
    viewCount: pub.view_count,
    publishedAt: pub.published_at,
  });
});

// ============================================================
//  Public-facing visitor guide
// ============================================================
let cachedTemplate = null;
function loadTemplate() {
  if (cachedTemplate) return cachedTemplate;
  const p = path.join(__dirname, '..', '..', 'visitor-template.html');
  cachedTemplate = fs.readFileSync(p, 'utf8');
  return cachedTemplate;
}

// Build the visitor manifest from DB on the fly
async function buildManifest(tourId) {
  const tour = await queryOne(`SELECT title, subtitle, data FROM tours WHERE id = ?`, [tourId]);
  if (!tour) return null;
  const data = typeof tour.data === 'string' ? JSON.parse(tour.data) : tour.data;

  const current = await queryOne(
    `SELECT tracks FROM script_versions WHERE tour_id = ? AND is_current = TRUE LIMIT 1`, [tourId]
  );
  if (!current) return null;
  const tracks = typeof current.tracks === 'string' ? JSON.parse(current.tracks) : current.tracks;

  const audio = await query(
    `SELECT track_id, file_path FROM audio_files WHERE tour_id = ?`, [tourId]
  );
  const photos = await query(
    `SELECT id, stop_id, file_path, attribution, source_url, display_order
     FROM photo_files WHERE tour_id = ? ORDER BY stop_id, display_order`, [tourId]
  );

  // Map stop number by id
  const stopNumberById = {};
  (data.stops || []).forEach((s, i) => { stopNumberById[s.id] = i + 1; });

  const manifestTracks = tracks.map(t => {
    const a = audio.find(x => x.track_id === t.id);
    const audioUrl = a ? `/api/files/audio/${tourId}/${encodeURIComponent(t.id)}` : null;

    let stopMeta = {};
    if (t.type === 'stop') {
      const stopIdMatch = String(t.id).match(/^stop-(\d+)$/);
      if (stopIdMatch) {
        const stopId = parseInt(stopIdMatch[1]);
        const stop = (data.stops || []).find(s => s.id === stopId);
        if (stop) {
          stopMeta.lat = stop.lat;
          stopMeta.lng = stop.lng;
          stopMeta.stopNumber = stopNumberById[stop.id];
          const stopPhotos = photos.filter(p => p.stop_id === stop.id);
          if (stopPhotos.length > 0) {
            stopMeta.photos = stopPhotos.map(p => ({
              url: `/api/files/photo/${p.id}`,
              attribution: p.attribution,
              sourceUrl: p.source_url,
            }));
            stopMeta.photoUrl = stopMeta.photos[0].url;
            stopMeta.photoAttribution = stopMeta.photos[0].attribution;
            stopMeta.photoSourceUrl = stopMeta.photos[0].sourceUrl;
          }
        }
      }
    }
    return { ...t, audioUrl, ...stopMeta };
  });

  return { title: tour.title, subtitle: tour.subtitle, tracks: manifestTracks };
}

// ----- GET /g/:slug -----
router.get('/g/:slug', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const pub = await queryOne(
      `SELECT pg.tour_id, pg.is_public FROM published_guides pg WHERE pg.slug = ?`, [slug]
    );
    if (!pub || !pub.is_public) return res.status(404).type('html').send(`
      <!DOCTYPE html><html><head><title>Not found</title><style>body{font-family:Georgia,serif;text-align:center;padding:64px;background:#F5EFE3;color:#1A2B3C;}</style></head>
      <body><h1>Guide not found.</h1><p>The URL may be wrong, or the guide is no longer public.</p></body></html>
    `);

    const manifest = await buildManifest(pub.tour_id);
    if (!manifest) return res.status(404).type('html').send('Guide not yet ready.');

    // Bump view count (best effort)
    query(`UPDATE published_guides SET view_count = view_count + 1 WHERE tour_id = ?`, [pub.tour_id]).catch(() => {});

    const template = loadTemplate();
    const esc = s => (s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const html = template
      .replace(/__TOUR_TITLE__/g, esc(manifest.title))
      .replace(/__TOUR_SUBTITLE__/g, esc(manifest.subtitle))
      .replace('__TOUR_DATA_JSON__', JSON.stringify(manifest));

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (e) { next(e); }
});

// ----- GET /g/:slug/tour.json — manifest for download/sharing -----
router.get('/g/:slug/tour.json', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const pub = await queryOne(`SELECT tour_id, is_public FROM published_guides WHERE slug = ?`, [slug]);
    if (!pub || !pub.is_public) return res.status(404).end();
    const manifest = await buildManifest(pub.tour_id);
    if (!manifest) return res.status(404).end();
    res.json(manifest);
  } catch (e) { next(e); }
});

module.exports = router;
