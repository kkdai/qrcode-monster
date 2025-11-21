import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const db = new Database(join(__dirname, 'game.db'))

console.log('🗄️  Initializing database...')

// Enable foreign keys
db.pragma('foreign_keys = ON')

// Create tables
db.exec(`
  -- Players table
  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE,
    password_hash TEXT,
    coins INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1,
    exp INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- Monsters table
  CREATE TABLE IF NOT EXISTS monsters (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    qr_hash TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    element TEXT NOT NULL CHECK(element IN ('fire', 'water', 'electric', 'wood')),
    rarity TEXT NOT NULL CHECK(rarity IN ('common', 'rare', 'epic', 'legendary')),
    level INTEGER DEFAULT 1,
    exp INTEGER DEFAULT 0,
    hp INTEGER NOT NULL,
    max_hp INTEGER NOT NULL,
    atk INTEGER NOT NULL,
    def INTEGER NOT NULL,
    mp INTEGER NOT NULL,
    max_mp INTEGER NOT NULL,
    evolution_stage INTEGER DEFAULT 0,
    is_favorite BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  );

  -- Monster skills table
  CREATE TABLE IF NOT EXISTS monster_skills (
    monster_id TEXT NOT NULL,
    skill_id INTEGER NOT NULL,
    skill_level INTEGER DEFAULT 1,
    PRIMARY KEY (monster_id, skill_id),
    FOREIGN KEY (monster_id) REFERENCES monsters(id) ON DELETE CASCADE
  );

  -- Scanned QRs table (prevent duplicate scans)
  CREATE TABLE IF NOT EXISTS scanned_qrs (
    qr_hash TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    scanned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  );

  -- Battles table
  CREATE TABLE IF NOT EXISTS battles (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    opponent_type TEXT NOT NULL CHECK(opponent_type IN ('ai', 'player')),
    opponent_id TEXT,
    result TEXT NOT NULL CHECK(result IN ('win', 'lose', 'draw')),
    coins_earned INTEGER DEFAULT 0,
    exp_earned INTEGER DEFAULT 0,
    battle_data TEXT, -- JSON data
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  );

  -- Skills definition table
  CREATE TABLE IF NOT EXISTS skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    element TEXT NOT NULL CHECK(element IN ('fire', 'water', 'electric', 'wood')),
    type TEXT NOT NULL CHECK(type IN ('attack', 'defend', 'heal', 'buff', 'debuff')),
    power REAL NOT NULL,
    mp_cost INTEGER NOT NULL,
    description TEXT
  );

  -- Items table
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('enhancer', 'evolution', 'healing')),
    price INTEGER NOT NULL,
    effect TEXT NOT NULL,
    description TEXT
  );

  -- Player inventory
  CREATE TABLE IF NOT EXISTS player_items (
    player_id TEXT NOT NULL,
    item_id INTEGER NOT NULL,
    quantity INTEGER DEFAULT 1,
    PRIMARY KEY (player_id, item_id),
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
    FOREIGN KEY (item_id) REFERENCES items(id)
  );
`)

console.log('✅ Database tables created successfully!')

// Create indexes for better performance
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_monsters_player_id ON monsters(player_id);
  CREATE INDEX IF NOT EXISTS idx_monsters_element ON monsters(element);
  CREATE INDEX IF NOT EXISTS idx_monsters_rarity ON monsters(rarity);
  CREATE INDEX IF NOT EXISTS idx_battles_player_id ON battles(player_id);
  CREATE INDEX IF NOT EXISTS idx_scanned_qrs_player_id ON scanned_qrs(player_id);
`)

console.log('✅ Database indexes created successfully!')

db.close()

console.log('🎉 Database initialization complete!')
