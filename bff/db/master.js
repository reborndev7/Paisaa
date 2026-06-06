import Database from 'better-sqlite3'
import { readFileSync, mkdirSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join, resolve, isAbsolute } from 'path'

const here = dirname(fileURLToPath(import.meta.url))
const bffDir = resolve(here, '..')

function resolveDataDir() {
  const raw = process.env.DATA_DIR ?? '../data'
  return isAbsolute(raw) ? raw : resolve(bffDir, raw)
}

let _masterDb = null

export function getMasterDb() {
  if (_masterDb) return _masterDb
  const dataDir = resolveDataDir()
  mkdirSync(dataDir, { recursive: true })
  mkdirSync(join(dataDir, 'users'), { recursive: true })
  const file = join(dataDir, 'master.db')
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  const sql = readFileSync(join(here, 'masterSchema.sql'), 'utf8')
  db.exec(sql)
  _masterDb = db
  return db
}

export function userDbPath(userId) {
  const dataDir = resolveDataDir()
  return join(dataDir, 'users', `${userId}.db`)
}

export function dataDir() {
  return resolveDataDir()
}
