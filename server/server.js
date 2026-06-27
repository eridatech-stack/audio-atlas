// =============================================================
//  Audio Atlas — Main server
// =============================================================

require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');

const { optionalAuth, pruneExpiredSessions } = require('./auth-middleware');

const PORT = parseInt(process.env.PORT || '3001', 10);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const app = express();

app.use(express.json({ limit: '20mb' }));  // photos via Wikipedia come in as base64
app.use(cookieParser());

// Health check (also used by uptime monitoring)
app.get('/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// Apply session loading globally — login/signup don't need it but /me does,
// and putting it before the auth router ensures the session cookie is parsed
// for every request.
app.use(optionalAuth);

// Public routes (signup/login don't require an existing session)
app.use('/api/auth', require('./routes/auth'));

// Routes
app.use('/api/tours', require('./routes/tours'));
app.use('/api/files', require('./routes/files'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/tts', require('./routes/ai'));  // /voices, /synth etc.
app.use('/api', require('./routes/publish'));  // /publish/* (ZIP-build helpers)

// Static studio
app.use(express.static(PUBLIC_DIR, { index: 'index.html', maxAge: '1h' }));

// SPA fallback for any unmatched path → studio index. Using middleware form
// because Express 5 changed the wildcard route syntax.
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  if (req.method !== 'GET') return next();
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Internal server error.' });
});

// Periodically clear expired sessions (hourly)
setInterval(pruneExpiredSessions, 60 * 60 * 1000);
pruneExpiredSessions();

// Last-resort: catch any unhandled promise rejections so a single bad query
// or external API failure can't tank the whole process. Log them and move on.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason?.message || reason);
});

app.listen(PORT, () => {
  const publicUrl = process.env.PUBLIC_URL || `http://localhost:${PORT}`;
  console.log(`\n  ◆ Audio Atlas server`);
  console.log(`  ──────────────────────`);
  console.log(`  Listening on port ${PORT}`);
  console.log(`  Public URL: ${publicUrl}`);
  console.log(`  Studio:     ${publicUrl}\n`);
});
