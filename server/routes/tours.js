// =============================================================
//  Tour routes — CRUD, scripts, history, duplication, sharing
// =============================================================

const express = require('express');
const { query, queryOne, insertReturningId } = require('../db');
const { requireAuth } = require('../auth-middleware');

const router = express.Router();

// ----- Access check helper -----
async function canAccess(tourId, userId, requiredAccess = 'view') {
  const tour = await queryOne(
    `SELECT owner_id FROM tours WHERE id = ?`, [tourId]
  );
  if (!tour) return null;
  if (tour.owner_id === userId) return 'owner';
  const collab = await queryOne(
    `SELECT access FROM tour_collaborators WHERE tour_id = ? AND user_id = ?`,
    [tourId, userId]
  );
  if (!collab) return null;
  if (requiredAccess === 'edit' && collab.access !== 'edit') return null;
  return collab.access;
}

// ----- GET /api/tours — list mine + shared with me -----
router.get('/', requireAuth, async (req, res) => {
  const owned = await query(
    `SELECT id, title, subtitle, archived, created_at, updated_at,
            'owner' as access, NULL as shared_by
     FROM tours WHERE owner_id = ? AND archived = FALSE
     ORDER BY updated_at DESC`,
    [req.user.id]
  );
  const shared = await query(
    `SELECT t.id, t.title, t.subtitle, t.archived, t.created_at, t.updated_at,
            tc.access, u.email as shared_by
     FROM tour_collaborators tc
     JOIN tours t ON t.id = tc.tour_id
     JOIN users u ON u.id = t.owner_id
     WHERE tc.user_id = ? AND t.archived = FALSE
     ORDER BY t.updated_at DESC`,
    [req.user.id]
  );
  res.json({ owned, shared });
});

// ----- POST /api/tours — create a tour -----
router.post('/', requireAuth, async (req, res) => {
  const { title, subtitle, data } = req.body || {};
  if (typeof title !== 'string') return res.status(400).json({ error: 'Title required.' });
  const payload = data || { stops: [] };
  if (!payload.stops) payload.stops = [];
  const id = await insertReturningId(
    `INSERT INTO tours (owner_id, title, subtitle, data) VALUES (?, ?, ?, ?)`,
    [req.user.id, title, subtitle || '', JSON.stringify({ title, subtitle: subtitle || '', stops: payload.stops })]
  );
  res.json({ id });
});

// ----- GET /api/tours/:id — load full tour incl. script + photos + audio metadata -----
router.get('/:id', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const access = await canAccess(tourId, req.user.id);
  if (!access) return res.status(404).json({ error: 'Tour not found.' });

  const tour = await queryOne(
    `SELECT id, owner_id, title, subtitle, data, created_at, updated_at FROM tours WHERE id = ?`,
    [tourId]
  );
  const data = typeof tour.data === 'string' ? JSON.parse(tour.data) : tour.data;

  // Current script version
  const current = await queryOne(
    `SELECT id, version, tracks, note, created_at FROM script_versions
     WHERE tour_id = ? AND is_current = TRUE LIMIT 1`,
    [tourId]
  );
  const tracks = current ? (typeof current.tracks === 'string' ? JSON.parse(current.tracks) : current.tracks) : null;

  // Photos for stops
  const photos = await query(
    `SELECT id, stop_id, file_path, attribution, source_url, display_order
     FROM photo_files WHERE tour_id = ? ORDER BY stop_id, display_order`,
    [tourId]
  );

  // Audio metadata
  const audio = await query(
    `SELECT track_id, file_path, voice_id, voice_name, characters, size_bytes, created_at
     FROM audio_files WHERE tour_id = ?`,
    [tourId]
  );

  // Attach photo URLs into the tour stops for the client
  const stopsWithPhotos = (data.stops || []).map(stop => {
    const stopPhotos = photos
      .filter(p => p.stop_id === stop.id)
      .map(p => ({
        id: p.id,
        url: `/api/files/photo/${p.id}`,
        attribution: p.attribution,
        sourceUrl: p.source_url,
      }));
    return { ...stop, photos: stopPhotos };
  });

  // Attach audio URLs into tracks
  const tracksWithAudio = tracks ? tracks.map(t => {
    const a = audio.find(x => x.track_id === t.id);
    return a ? { ...t, audioUrl: `/api/files/audio/${tourId}/${encodeURIComponent(t.id)}` } : t;
  }) : null;

  res.json({
    tour: { id: tour.id, title: tour.title, subtitle: tour.subtitle, stops: stopsWithPhotos, ownerId: tour.owner_id },
    tracks: tracksWithAudio,
    scriptVersion: current ? current.version : 0,
    access,
    createdAt: tour.created_at,
    updatedAt: tour.updated_at,
  });
});

// ----- PUT /api/tours/:id — update tour metadata + stops -----
router.put('/:id', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const access = await canAccess(tourId, req.user.id, 'edit');
  if (!access) return res.status(403).json({ error: 'No edit access.' });

  const { title, subtitle, stops } = req.body || {};
  if (!Array.isArray(stops)) return res.status(400).json({ error: 'stops must be an array.' });

  // Strip photo data URLs from stops before saving (photos live in photo_files).
  // Only keep references to existing photo IDs.
  const cleanStops = stops.map(s => {
    const cleaned = { ...s };
    if (Array.isArray(s.photos)) {
      cleaned.photos = s.photos
        .filter(p => p && (p.id || p.url))
        .map(p => ({ id: p.id }));  // store only references
    } else {
      cleaned.photos = [];
    }
    return cleaned;
  });

  const data = { title: title || '', subtitle: subtitle || '', stops: cleanStops };
  await query(
    `UPDATE tours SET title = ?, subtitle = ?, data = ? WHERE id = ?`,
    [title || '', subtitle || '', JSON.stringify(data), tourId]
  );
  res.json({ ok: true });
});

// ----- DELETE /api/tours/:id — soft delete (archive) -----
router.delete('/:id', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const tour = await queryOne(`SELECT owner_id FROM tours WHERE id = ?`, [tourId]);
  if (!tour) return res.status(404).json({ error: 'Tour not found.' });
  if (tour.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can delete.' });
  await query(`UPDATE tours SET archived = TRUE WHERE id = ?`, [tourId]);
  res.json({ ok: true });
});

// ----- POST /api/tours/:id/duplicate — clone a tour -----
router.post('/:id/duplicate', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const access = await canAccess(tourId, req.user.id);
  if (!access) return res.status(404).json({ error: 'Tour not found.' });

  const original = await queryOne(`SELECT title, subtitle, data FROM tours WHERE id = ?`, [tourId]);
  const data = typeof original.data === 'string' ? JSON.parse(original.data) : original.data;
  const newTitle = (req.body?.title || original.title || 'Untitled') + ' (copy)';

  const newId = await insertReturningId(
    `INSERT INTO tours (owner_id, title, subtitle, data) VALUES (?, ?, ?, ?)`,
    [req.user.id, newTitle, original.subtitle || '', JSON.stringify({ ...data, title: newTitle })]
  );

  // Note: photos and audio are NOT duplicated by default (files on disk would
  // need to be copied). Future enhancement: optional deep clone.
  res.json({ id: newId });
});

// ============================================================
//  SCRIPT VERSIONS
// ============================================================

// ----- POST /api/tours/:id/scripts — save a new script version, mark current -----
router.post('/:id/scripts', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const access = await canAccess(tourId, req.user.id, 'edit');
  if (!access) return res.status(403).json({ error: 'No edit access.' });

  const { tracks, note } = req.body || {};
  if (!Array.isArray(tracks)) return res.status(400).json({ error: 'tracks must be an array.' });

  const latest = await queryOne(`SELECT MAX(version) as v FROM script_versions WHERE tour_id = ?`, [tourId]);
  const newVersion = (latest?.v || 0) + 1;

  // Mark all prior versions as not current
  await query(`UPDATE script_versions SET is_current = FALSE WHERE tour_id = ?`, [tourId]);
  const id = await insertReturningId(
    `INSERT INTO script_versions (tour_id, version, tracks, note, created_by, is_current)
     VALUES (?, ?, ?, ?, ?, TRUE)`,
    [tourId, newVersion, JSON.stringify(tracks), note || null, req.user.id]
  );
  res.json({ id, version: newVersion });
});

// ----- GET /api/tours/:id/scripts — list versions -----
router.get('/:id/scripts', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const access = await canAccess(tourId, req.user.id);
  if (!access) return res.status(404).json({ error: 'Tour not found.' });
  const versions = await query(
    `SELECT sv.id, sv.version, sv.note, sv.is_current, sv.created_at,
            u.name as created_by_name, u.email as created_by_email
     FROM script_versions sv
     LEFT JOIN users u ON u.id = sv.created_by
     WHERE sv.tour_id = ?
     ORDER BY sv.version DESC`,
    [tourId]
  );
  res.json({ versions });
});

// ----- POST /api/tours/:id/scripts/:version/restore — mark a past version current -----
router.post('/:id/scripts/:version/restore', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const version = parseInt(req.params.version);
  const access = await canAccess(tourId, req.user.id, 'edit');
  if (!access) return res.status(403).json({ error: 'No edit access.' });

  const target = await queryOne(
    `SELECT id FROM script_versions WHERE tour_id = ? AND version = ?`,
    [tourId, version]
  );
  if (!target) return res.status(404).json({ error: 'Version not found.' });

  await query(`UPDATE script_versions SET is_current = FALSE WHERE tour_id = ?`, [tourId]);
  await query(`UPDATE script_versions SET is_current = TRUE WHERE id = ?`, [target.id]);
  res.json({ ok: true });
});

// ----- GET /api/tours/:id/scripts/:version — load a specific version's tracks -----
router.get('/:id/scripts/:version', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const version = parseInt(req.params.version);
  const access = await canAccess(tourId, req.user.id);
  if (!access) return res.status(404).json({ error: 'Tour not found.' });

  const row = await queryOne(
    `SELECT tracks, note, created_at FROM script_versions WHERE tour_id = ? AND version = ?`,
    [tourId, version]
  );
  if (!row) return res.status(404).json({ error: 'Version not found.' });
  const tracks = typeof row.tracks === 'string' ? JSON.parse(row.tracks) : row.tracks;
  res.json({ tracks, note: row.note, createdAt: row.created_at });
});

// ============================================================
//  COLLABORATORS
// ============================================================

// ----- GET /api/tours/:id/collaborators -----
router.get('/:id/collaborators', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const access = await canAccess(tourId, req.user.id);
  if (!access) return res.status(404).json({ error: 'Tour not found.' });
  const collabs = await query(
    `SELECT tc.user_id, tc.access, tc.added_at, u.email, u.name
     FROM tour_collaborators tc
     JOIN users u ON u.id = tc.user_id
     WHERE tc.tour_id = ?
     ORDER BY tc.added_at`,
    [tourId]
  );
  res.json({ collaborators: collabs });
});

// ----- POST /api/tours/:id/collaborators — add by email -----
router.post('/:id/collaborators', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const tour = await queryOne(`SELECT owner_id FROM tours WHERE id = ?`, [tourId]);
  if (!tour) return res.status(404).json({ error: 'Tour not found.' });
  if (tour.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can add collaborators.' });

  const { email, access } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email required.' });
  if (!['view', 'edit'].includes(access || 'edit')) return res.status(400).json({ error: 'access must be view or edit.' });

  const user = await queryOne(`SELECT id FROM users WHERE email = ?`, [email.toLowerCase()]);
  if (!user) return res.status(404).json({ error: 'No user with that email. They need to sign up first.' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'You already own this tour.' });

  await query(
    `INSERT INTO tour_collaborators (tour_id, user_id, access) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE access = VALUES(access)`,
    [tourId, user.id, access || 'edit']
  );
  res.json({ ok: true });
});

// ----- DELETE /api/tours/:id/collaborators/:userId -----
router.delete('/:id/collaborators/:userId', requireAuth, async (req, res) => {
  const tourId = parseInt(req.params.id);
  const userId = parseInt(req.params.userId);
  const tour = await queryOne(`SELECT owner_id FROM tours WHERE id = ?`, [tourId]);
  if (!tour) return res.status(404).json({ error: 'Tour not found.' });
  if (tour.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can remove collaborators.' });
  await query(`DELETE FROM tour_collaborators WHERE tour_id = ? AND user_id = ?`, [tourId, userId]);
  res.json({ ok: true });
});

module.exports = router;
module.exports.canAccess = canAccess;
