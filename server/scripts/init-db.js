// =============================================================
//  Database initialization
//  -----------------------------------------------------------
//  Run: node server/scripts/init-db.js
//  Creates the database (if missing) and all tables. Idempotent —
//  safe to re-run.
// =============================================================

require('dotenv').config();
const mysql = require('mysql2/promise');

const DDL = [
  `CREATE TABLE IF NOT EXISTS users (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    email         VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name          VARCHAR(255),
    role          ENUM('owner','editor','viewer') NOT NULL DEFAULT 'editor',
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    -- API keys are encrypted using KEY_ENCRYPTION_SECRET before being stored.
    elevenlabs_key_encrypted TEXT,
    anthropic_key_encrypted  TEXT,
    -- Voice preferences (per-user)
    voice_id        VARCHAR(255),
    voice_settings  JSON
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

  `CREATE TABLE IF NOT EXISTS sessions (
    token       VARCHAR(64) PRIMARY KEY,
    user_id     INT NOT NULL,
    expires_at  TIMESTAMP NOT NULL,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    user_agent  VARCHAR(255),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user (user_id),
    INDEX idx_expires (expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

  `CREATE TABLE IF NOT EXISTS tours (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    owner_id    INT NOT NULL,
    title       VARCHAR(500),
    subtitle    VARCHAR(1000),
    -- The full tour structure: stops with all their fields (lat, lng, photos
    -- reference photo_files table by id). JSON column is fine for read/write
    -- patterns since we always load the whole tour at once.
    data        JSON NOT NULL,
    archived    BOOLEAN DEFAULT FALSE,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_owner (owner_id, archived)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

  `CREATE TABLE IF NOT EXISTS tour_collaborators (
    tour_id   INT NOT NULL,
    user_id   INT NOT NULL,
    access    ENUM('view','edit') NOT NULL DEFAULT 'edit',
    added_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tour_id, user_id),
    FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

  `CREATE TABLE IF NOT EXISTS script_versions (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    tour_id     INT NOT NULL,
    version     INT NOT NULL,
    tracks      JSON NOT NULL,
    note        VARCHAR(500),
    created_by  INT,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_current  BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_tour (tour_id, version),
    UNIQUE KEY uniq_tour_version (tour_id, version)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

  `CREATE TABLE IF NOT EXISTS audio_files (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    tour_id        INT NOT NULL,
    track_id       VARCHAR(255) NOT NULL,
    file_path      VARCHAR(500) NOT NULL,
    voice_id       VARCHAR(255),
    voice_name     VARCHAR(255),
    characters     INT,
    size_bytes     INT,
    duration_seconds DECIMAL(10, 2),
    created_by     INT,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_tour_track (tour_id, track_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

  `CREATE TABLE IF NOT EXISTS photo_files (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    tour_id       INT NOT NULL,
    stop_id       INT NOT NULL,
    file_path     VARCHAR(500) NOT NULL,
    attribution   VARCHAR(500),
    source_url    VARCHAR(500),
    display_order INT DEFAULT 0,
    size_bytes    INT,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE,
    INDEX idx_tour_stop (tour_id, stop_id, display_order)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

  `CREATE TABLE IF NOT EXISTS usage_log (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT NOT NULL,
    tour_id       INT,
    kind          ENUM('tts','claude','fetch','build') NOT NULL,
    characters    INT,
    cost_cents    INT,
    metadata      JSON,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_kind (user_id, kind, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,

  `CREATE TABLE IF NOT EXISTS published_guides (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    tour_id      INT UNIQUE NOT NULL,
    owner_id     INT NOT NULL,
    slug         VARCHAR(255) UNIQUE NOT NULL,
    is_public    BOOLEAN DEFAULT TRUE,
    password     VARCHAR(255),
    published_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    view_count   INT DEFAULT 0,
    FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
];

async function main() {
  const cfg = {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
  };
  const dbName = process.env.DB_NAME || 'audioatlas';

  console.log(`\n  ◆ Connecting to MySQL at ${cfg.host}:${cfg.port} as ${cfg.user}`);
  const root = await mysql.createConnection(cfg);

  console.log(`  ◆ Creating database "${dbName}" if missing...`);
  await root.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  await root.end();

  const conn = await mysql.createConnection({ ...cfg, database: dbName });
  for (let i = 0; i < DDL.length; i++) {
    const sql = DDL[i];
    const tableName = sql.match(/CREATE TABLE IF NOT EXISTS (\w+)/)?.[1];
    console.log(`  ◆ Creating table ${tableName || '?'}`);
    await conn.query(sql);
  }
  await conn.end();

  console.log(`\n  ✓ Database initialised.\n`);
  console.log(`  Next steps:`);
  console.log(`    1. Start the server: npm start`);
  console.log(`    2. Sign up at: ${process.env.PUBLIC_URL || 'http://localhost:3001'}\n`);
}

main().catch(err => {
  console.error('\n  ✗ Init failed:', err.message, '\n');
  if (err.code === 'ECONNREFUSED') {
    console.error('  Hint: make sure MySQL is running and your .env credentials are correct.\n');
  }
  process.exit(1);
});
