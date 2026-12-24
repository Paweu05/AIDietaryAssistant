import * as SQLite from 'expo-sqlite';

const DB_NAME = 'diet_assistant.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function initializeSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS user_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      sex TEXT NOT NULL,
      age INTEGER NOT NULL,
      height_cm REAL NOT NULL,
      weight_kg REAL NOT NULL,
      body_fat_pct REAL,
      body_comp_tier TEXT NOT NULL,
      pal_multiplier REAL NOT NULL,
      activity_desc TEXT NOT NULL DEFAULT '',
      goal_type TEXT NOT NULL,
      target_weight_kg REAL NOT NULL,
      goal_pace_kg_per_week REAL NOT NULL,
      diet_type TEXT NOT NULL,
      allergies_json TEXT NOT NULL DEFAULT '[]',
      favorites_json TEXT NOT NULL DEFAULT '[]',
      dislikes_json TEXT NOT NULL DEFAULT '[]',
      meal_count INTEGER NOT NULL,
      meal_times_json TEXT NOT NULL DEFAULT '[]',
      cooking_time TEXT NOT NULL,
      budget TEXT NOT NULL,
      equipment_json TEXT NOT NULL DEFAULT '[]',
      strict_protein_mode INTEGER NOT NULL DEFAULT 0,
      daily_kcal INTEGER NOT NULL,
      daily_protein INTEGER NOT NULL,
      daily_carbs INTEGER NOT NULL,
      daily_fat INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meal_plan_days (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      base_kcal INTEGER NOT NULL,
      base_protein INTEGER NOT NULL,
      base_carbs INTEGER NOT NULL,
      base_fat INTEGER NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS planned_meals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_day_id INTEGER NOT NULL,
      slot_index INTEGER NOT NULL,
      scheduled_time TEXT NOT NULL,
      name TEXT NOT NULL,
      kcal INTEGER NOT NULL,
      protein INTEGER NOT NULL,
      carbs INTEGER NOT NULL,
      fat INTEGER NOT NULL,
      prep_time_min INTEGER NOT NULL DEFAULT 15,
      equipment_used_json TEXT NOT NULL DEFAULT '[]',
      ingredients_json TEXT NOT NULL DEFAULT '[]',
      instructions_json TEXT NOT NULL DEFAULT '[]',
      is_consumed INTEGER NOT NULL DEFAULT 0,
      consumed_log_id INTEGER,
      FOREIGN KEY (plan_day_id) REFERENCES meal_plan_days(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS food_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      logged_at TEXT NOT NULL,
      source TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      kcal INTEGER NOT NULL,
      protein INTEGER NOT NULL,
      carbs INTEGER NOT NULL,
      fat INTEGER NOT NULL,
      is_off_plan INTEGER NOT NULL DEFAULT 0,
      planned_meal_id INTEGER
    );

    CREATE TABLE IF NOT EXISTS daily_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      kcal_delta INTEGER NOT NULL,
      protein_delta INTEGER NOT NULL,
      carbs_delta INTEGER NOT NULL,
      fat_delta INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      source_log_id INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shopping_lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      date_range_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shopping_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      quantity_text TEXT NOT NULL,
      category TEXT NOT NULL,
      is_checked INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (list_id) REFERENCES shopping_lists(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_planned_meals_day ON planned_meals(plan_day_id);
    CREATE INDEX IF NOT EXISTS idx_food_logs_date ON food_logs(date);
    CREATE INDEX IF NOT EXISTS idx_daily_adjustments_date ON daily_adjustments(date);
    CREATE INDEX IF NOT EXISTS idx_shopping_items_list ON shopping_items(list_id);
  `);
}

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await initializeSchema(db);
      return db;
    })();
  }
  return dbPromise;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
