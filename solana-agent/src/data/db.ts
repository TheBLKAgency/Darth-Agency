import Database from 'better-sqlite3';
import { readFileSync } from 'fs';
import { join } from 'path';
import { config } from '../config';
import { logger } from '../monitoring/logger';

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!db) {
    db = new Database(config.dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    // Run migrations
    const migrationPath = join(__dirname, 'migrations', '001-init.sql');
    const migration = readFileSync(migrationPath, 'utf-8');
    db.exec(migration);

    logger.info({ path: config.dbPath }, 'Database initialized');
  }
  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
    logger.info('Database closed');
  }
}
