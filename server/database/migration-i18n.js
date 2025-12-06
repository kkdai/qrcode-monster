import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const db = new Database(join(__dirname, 'game.db'))

console.log('🔄 Running i18n migration...')

// Enable foreign keys
db.pragma('foreign_keys = ON')

// Create translation tables
db.exec(`
  -- Skills translations table
  CREATE TABLE IF NOT EXISTS skill_translations (
    skill_id INTEGER NOT NULL,
    language TEXT NOT NULL CHECK(language IN ('en', 'zh-TW', 'ja')),
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    PRIMARY KEY (skill_id, language),
    FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
  );

  -- Items translations table
  CREATE TABLE IF NOT EXISTS item_translations (
    item_id INTEGER NOT NULL,
    language TEXT NOT NULL CHECK(language IN ('en', 'zh-TW', 'ja')),
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    effect TEXT NOT NULL,
    PRIMARY KEY (item_id, language),
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
  );

  -- Monster names translations table
  CREATE TABLE IF NOT EXISTS monster_name_translations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    element TEXT NOT NULL CHECK(element IN ('fire', 'water', 'electric', 'wood')),
    name_index INTEGER NOT NULL,
    language TEXT NOT NULL CHECK(language IN ('en', 'zh-TW', 'ja')),
    name TEXT NOT NULL,
    UNIQUE(element, name_index, language)
  );
`)

console.log('✅ Translation tables created successfully!')

// Create indexes for better query performance
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_skill_translations_language ON skill_translations(language);
  CREATE INDEX IF NOT EXISTS idx_item_translations_language ON item_translations(language);
  CREATE INDEX IF NOT EXISTS idx_monster_name_translations_element_language ON monster_name_translations(element, language);
`)

console.log('✅ Translation indexes created successfully!')

db.close()

console.log('🎉 i18n migration complete!')
