// =============================================================
//  Auth middleware
//  -----------------------------------------------------------
//  Validates the `atlas_session` cookie against the sessions
//  table. Attaches req.user (id, email, name, role) when valid.
//  Use `requireAuth` to gate routes; use `optionalAuth` to load
//  the user if a session exists but not block the request.
// =============================================================

const { query, queryOne } = require('./db');

async function loadSession(token) {
  if (!token) return null;
  const row = await queryOne(
    `SELECT s.token, s.user_id, s.expires_at,
            u.email, u.name, u.role
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > NOW()
     LIMIT 1`,
    [token]
  );
  return row;
}

async function optionalAuth(req, res, next) {
  const token = req.cookies?.atlas_session;
  if (!token) { req.user = null; return next(); }
  try {
    const row = await loadSession(token);
    if (row) {
      req.user = { id: row.user_id, email: row.email, name: row.name, role: row.role };
      req.sessionToken = token;
    } else {
      req.user = null;
    }
  } catch (e) {
    console.error('Session lookup failed:', e.message);
    req.user = null;
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  next();
}

// Periodic cleanup of expired sessions.
async function pruneExpiredSessions() {
  try {
    await query('DELETE FROM sessions WHERE expires_at < NOW()');
  } catch (e) {
    console.error('Session prune failed:', e.message);
  }
}

module.exports = { optionalAuth, requireAuth, pruneExpiredSessions };
