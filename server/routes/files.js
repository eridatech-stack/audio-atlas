// =============================================================
//  File serving + upload routes
//  -----------------------------------------------------------
//  GET  /api/files/audio/:tourId/:trackId  -> serve MP3 (auth required for studio,
//                                              public OK if guide is published)
//  GET  /api/files/photo/:id               -> serve image (same rules)
//  POST /api/files/photo/:tourId/:stopId   -> upload image, returns photo record
// =============================================================

const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { query, queryOne, insertReturningId } = require('../db');
const { requireAuth, optionalAuth } = require('../auth-middleware');
const { canAccess } = require('./tours');

const router = express.Router();

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const AUDIO_DIR = path.join(DATA_DIR, 'audio');
const IMAGE_DIR = path.join(DATA_DIR, 'images');

// Ensure dirs exist at startup
[AUDIO_DIR, IMAGE_DIR].forEach(d => { try { fs.mkdirSync(d, { recursive: true }); } catch {} });

// Multer for in-memory uploads (we then write to disk + DB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },  // 10MB per photo
});

// ----- Check if the user can view (auth or public published) -----
async function canViewTour(tourId, userId) {
  // Owner / collaborator?
  if (userId) {
    const access = await canAccess(tourId, userId);
    if (access) return true;
  }
  // Or part of a public published guide?
  const pub = await queryOne(
    `SELECT id FROM published_guides WHERE tour_id = ? AND is_public = TRUE`,
    [tourId]
  );
  return !!pub;
}

// ----- GET /api/files/audio/:tourId/:trackId -----
router.get('/audio/:tourId/:trackId', optionalAuth, async (req, res) => {
  const tourId = parseInt(req.params.tourId);
  const trackId = req.params.trackId;
  if (!await canViewTour(tourId, req.user?.id)) return res.status(404).end();

  const row = await queryOne(
    `SELECT file_path FROM audio_files WHERE tour_id = ? AND track_id = ?`,
    [tourId, trackId]
  );
  if (!row) return res.status(404).end();
  const abs = path.join(AUDIO_DIR, row.file_path);
  if (!fs.existsSync(abs)) return res.status(404).end();
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Accept-Ranges', 'bytes');
  // Stream — important for large MP3s and seeking
  const stat = fs.statSync(abs);
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    if (m) {
      const start = parseInt(m[1]);
      const end = m[2] ? parseInt(m[2]) : stat.size - 1;
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Content-Length', end - start + 1);
      fs.createReadStream(abs, { start, end }).pipe(res);
      return;
    }
  }
  res.setHeader('Content-Length', stat.size);
  fs.createReadStream(abs).pipe(res);
});

// ----- GET /api/files/photo/:id -----
router.get('/photo/:id', optionalAuth, async (req, res) => {
  const photoId = parseInt(req.params.id);
  const row = await queryOne(
    `SELECT pf.tour_id, pf.file_path FROM photo_files pf WHERE pf.id = ?`,
    [photoId]
  );
  if (!row) return res.status(404).end();
  if (!await canViewTour(row.tour_id, req.user?.id)) return res.status(404).end();

  const abs = path.join(IMAGE_DIR, row.file_path);
  if (!fs.existsSync(abs)) return res.status(404).end();
  const ext = path.extname(row.file_path).toLowerCase().replace('.', '');
  res.setHeader('Content-Type', ext === 'png' ? 'image/png' : 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(abs).pipe(res);
});

// ----- POST /api/files/photo/:tourId/:stopId — upload a photo -----
router.post('/photo/:tourId/:stopId', requireAuth, upload.single('photo'), async (req, res) => {
  const tourId = parseInt(req.params.tourId);
  const stopId = parseInt(req.params.stopId);
  const access = await canAccess(tourId, req.user.id, 'edit');
  if (!access) return res.status(403).json({ error: 'No edit access.' });
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });

  const mime = req.file.mimetype;
  const ext = mime === 'image/png' ? 'png' : 'jpg';
  const fileName = `tour${tourId}_stop${stopId}_${Date.now()}.${ext}`;
  const abs = path.join(IMAGE_DIR, fileName);
  fs.writeFileSync(abs, req.file.buffer);

  // Determine display order
  const last = await queryOne(
    `SELECT MAX(display_order) as max FROM photo_files WHERE tour_id = ? AND stop_id = ?`,
    [tourId, stopId]
  );
  const order = (last?.max ?? -1) + 1;

  const attribution = req.body.attribution || null;
  const sourceUrl = req.body.sourceUrl || null;

  const id = await insertReturningId(
    `INSERT INTO photo_files (tour_id, stop_id, file_path, attribution, source_url, display_order, size_bytes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [tourId, stopId, fileName, attribution, sourceUrl, order, req.file.size]
  );

  res.json({
    id,
    url: `/api/files/photo/${id}`,
    attribution,
    sourceUrl,
    displayOrder: order,
  });
});

// ----- POST /api/files/photo-from-url — fetch from external URL (e.g. Wikipedia) -----
router.post('/photo-from-url/:tourId/:stopId', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.tourId);
  const stopId = parseInt(req.params.stopId);
  const access = await canAccess(tourId, req.user.id, 'edit');
  if (!access) return res.status(403).json({ error: 'No edit access.' });

  const { dataUrl, attribution, sourceUrl } = req.body || {};
  if (typeof dataUrl !== 'string') return res.status(400).json({ error: 'dataUrl required.' });

  const m = dataUrl.match(/^data:(.+?);base64,(.+)$/);
  if (!m) return res.status(400).json({ error: 'Invalid data URL.' });
  const mime = m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) return res.status(400).json({ error: 'Image too large (5MB max).' });

  const ext = mime === 'image/png' ? 'png' : 'jpg';
  const fileName = `tour${tourId}_stop${stopId}_${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(IMAGE_DIR, fileName), buf);

  const last = await queryOne(
    `SELECT MAX(display_order) as max FROM photo_files WHERE tour_id = ? AND stop_id = ?`,
    [tourId, stopId]
  );
  const order = (last?.max ?? -1) + 1;

  const id = await insertReturningId(
    `INSERT INTO photo_files (tour_id, stop_id, file_path, attribution, source_url, display_order, size_bytes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [tourId, stopId, fileName, attribution || null, sourceUrl || null, order, buf.length]
  );

  res.json({ id, url: `/api/files/photo/${id}`, attribution: attribution || null, sourceUrl: sourceUrl || null });
});

// ----- DELETE /api/files/photo/:id -----
router.delete('/photo/:id', requireAuth, async (req, res) => {
  const photoId = parseInt(req.params.id);
  const row = await queryOne(`SELECT tour_id, file_path FROM photo_files WHERE id = ?`, [photoId]);
  if (!row) return res.status(404).end();
  const access = await canAccess(row.tour_id, req.user.id, 'edit');
  if (!access) return res.status(403).json({ error: 'No edit access.' });

  try { fs.unlinkSync(path.join(IMAGE_DIR, row.file_path)); } catch {}
  await query(`DELETE FROM photo_files WHERE id = ?`, [photoId]);
  res.json({ ok: true });
});

// ----- PATCH /api/files/photo/:id — reorder/edit -----
router.patch('/photo/:id', requireAuth, async (req, res) => {
  const photoId = parseInt(req.params.id);
  const row = await queryOne(`SELECT tour_id FROM photo_files WHERE id = ?`, [photoId]);
  if (!row) return res.status(404).end();
  const access = await canAccess(row.tour_id, req.user.id, 'edit');
  if (!access) return res.status(403).json({ error: 'No edit access.' });

  const { displayOrder, attribution } = req.body || {};
  const updates = [], params = [];
  if (typeof displayOrder === 'number') { updates.push(`display_order = ?`); params.push(displayOrder); }
  if (typeof attribution === 'string') { updates.push(`attribution = ?`); params.push(attribution); }
  if (updates.length === 0) return res.json({ ok: true });
  params.push(photoId);
  await query(`UPDATE photo_files SET ${updates.join(', ')} WHERE id = ?`, params);
  res.json({ ok: true });
});

// ----- Internal helpers for audio storage (used by /api/tts route) -----
async function saveAudioFile(tourId, trackId, buffer, meta) {
  const fileName = `tour${tourId}_${encodeURIComponent(trackId)}_${Date.now()}.mp3`;
  const abs = path.join(AUDIO_DIR, fileName);
  fs.writeFileSync(abs, buffer);

  // Replace any existing audio for this track
  const existing = await query(
    `SELECT file_path FROM audio_files WHERE tour_id = ? AND track_id = ?`,
    [tourId, trackId]
  );
  for (const old of existing) {
    try { fs.unlinkSync(path.join(AUDIO_DIR, old.file_path)); } catch {}
  }
  await query(`DELETE FROM audio_files WHERE tour_id = ? AND track_id = ?`, [tourId, trackId]);

  await query(
    `INSERT INTO audio_files (tour_id, track_id, file_path, voice_id, voice_name, characters, size_bytes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [tourId, trackId, fileName, meta.voiceId, meta.voiceName, meta.characters, buffer.length, meta.userId]
  );
}

module.exports = router;
module.exports.saveAudioFile = saveAudioFile;
module.exports.DATA_DIR = DATA_DIR;
module.exports.AUDIO_DIR = AUDIO_DIR;
module.exports.IMAGE_DIR = IMAGE_DIR;
