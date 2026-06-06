/**
 * Application-level field encryption.
 *
 * Architecture:
 *   - Each user has a randomly-generated 32-byte Data Encryption Key (DEK).
 *   - The DEK is wrapped (encrypted) with the server's Key Encryption Key (KEK)
 *     via AES-256-GCM and stored in master.db users.wrapped_dek.
 *   - At login, the BFF unwraps the DEK and caches it in-memory for the session.
 *   - Sensitive fields are encrypted with the user's DEK before write and
 *     decrypted on read. Ciphertext format: "enc:v1:<iv_b64>:<tag_b64>:<ct_b64>".
 *
 * Rotating the KEK only requires re-wrapping each user's DEK — the per-row
 * ciphertext does not need to be touched.
 */
import { randomBytes, createCipheriv, createDecipheriv } from 'crypto'

const VERSION = 'v1'
const PREFIX  = `enc:${VERSION}:`
const ALGO    = 'aes-256-gcm'
const IV_LEN  = 12   // 96 bits — NIST recommendation for GCM
const KEY_LEN = 32   // 256 bits

function getKek() {
  const hex = process.env.KEY_ENCRYPTION_KEY
  if (!hex) {
    throw new Error('KEY_ENCRYPTION_KEY env var is required (32-byte hex string).')
  }
  const buf = Buffer.from(hex, 'hex')
  if (buf.length !== KEY_LEN) {
    throw new Error(`KEY_ENCRYPTION_KEY must be ${KEY_LEN} bytes (got ${buf.length}).`)
  }
  return buf
}

function encryptWithKey(key, plaintext) {
  if (plaintext == null) return null
  const iv = randomBytes(IV_LEN)
  const cipher = createCipheriv(ALGO, key, iv)
  const ct = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${ct.toString('base64')}`
}

function decryptWithKey(key, payload) {
  if (payload == null) return null
  if (typeof payload !== 'string' || !payload.startsWith(PREFIX)) {
    // Not encrypted (legacy plaintext or non-string column value) — pass through.
    return payload
  }
  const [, , ivB64, tagB64, ctB64] = payload.split(':')
  const iv  = Buffer.from(ivB64, 'base64')
  const tag = Buffer.from(tagB64, 'base64')
  const ct  = Buffer.from(ctB64, 'base64')
  const decipher = createDecipheriv(ALGO, key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
}

/** Generate a new random per-user DEK. */
export function generateDek() {
  return randomBytes(KEY_LEN)
}

/** Wrap a DEK using the master KEK so it can be stored at rest. */
export function wrapDek(dekBuf) {
  return encryptWithKey(getKek(), dekBuf.toString('base64'))
}

/** Unwrap a stored DEK. Returns a Buffer. */
export function unwrapDek(wrapped) {
  const b64 = decryptWithKey(getKek(), wrapped)
  return Buffer.from(b64, 'base64')
}

/**
 * Build a per-user crypto helper bound to a specific DEK.
 *   const { encrypt, decrypt, encryptRow, decryptRow } = makeUserCrypto(dek)
 */
export function makeUserCrypto(dekBuf) {
  if (!Buffer.isBuffer(dekBuf) || dekBuf.length !== KEY_LEN) {
    throw new Error('makeUserCrypto: invalid DEK')
  }
  const enc = (s) => encryptWithKey(dekBuf, s)
  const dec = (s) => decryptWithKey(dekBuf, s)
  return {
    encrypt: enc,
    decrypt: dec,
    /** Encrypt a list of string fields on an object (in-place). Skips null/undefined. */
    encryptRow(row, fields) {
      if (!row) return row
      for (const f of fields) {
        if (row[f] != null) row[f] = enc(row[f])
      }
      return row
    },
    /** Decrypt those same fields on a row read from DB. */
    decryptRow(row, fields) {
      if (!row) return row
      for (const f of fields) {
        if (row[f] != null) row[f] = dec(row[f])
      }
      return row
    },
    decryptRows(rows, fields) {
      if (!Array.isArray(rows)) return rows
      for (const r of rows) this.decryptRow(r, fields)
      return rows
    },
  }
}
