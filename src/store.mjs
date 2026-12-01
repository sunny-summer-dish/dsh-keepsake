/**
 * store.mjs —— 大众版记忆的存储层（0.1）
 *
 * 只做四件：追加、读、改口、忘掉（软删）。
 * 不读任何人的私人目录；默认 DSH_KEEPSAKE_HOME 或 ~/.dsh-keepsake。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

export const VERSION = '0.3.0'

export function homeDir() {
  return path.resolve(process.env.DSH_KEEPSAKE_HOME || path.join(os.homedir(), '.dsh-keepsake'))
}

export function ledgerPath(home = homeDir()) {
  return path.join(home, 'ledger.jsonl')
}

export function ensureHome(home = homeDir()) {
  fs.mkdirSync(home, { recursive: true })
  return home
}

/** 读全量；坏行跳过但报数，不静默。 */
export function readAll(home = homeDir()) {
  const file = ledgerPath(home)
  let raw = ''
  try { raw = fs.readFileSync(file, 'utf8') } catch { return { records: [], bad: 0 } }
  const records = []
  let bad = 0
  for (const line of raw.split('\n')) {
    const t = line.trim()
    if (!t) continue
    try {
      const r = JSON.parse(t)
      if (r && r.id) records.push(r)
      else bad++
    } catch { bad++ }
  }
  return { records, bad }
}

const pad6 = (n) => String(n).padStart(6, '0')

export function nextId(records) {
  const max = records.reduce((m, r) => Math.max(m, Number(String(r.id).replace(/\D/g, '')) || 0), 0)
  return 'm_' + pad6(max + 1)
}

// 进程内编号缓存：避免每次 append 都重读整本账。
// 文件大小变了（别的进程写过）就重新读一次，防止撞号。
const idCache = new Map()
function nextIdFor(home) {
  let size = 0
  try { size = fs.statSync(ledgerPath(home)).size } catch {}
  const cached = idCache.get(home)
  if (cached && cached.size === size) return 'm_' + pad6(cached.n + 1)
  const { records } = readAll(home)
  const max = records.reduce((m, r) => Math.max(m, Number(String(r.id).replace(/\D/g, '')) || 0), 0)
  idCache.set(home, { n: max, size })
  return 'm_' + pad6(max + 1)
}

const SECRET = [
  /\bsk-[A-Za-z0-9_-]{12,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{12,}\b/gi,
  /\b(token|password|passwd|secret|cookie)\s*[:=]\s*[^\s,，。;；]{6,}/gi,
]

/** 默认打码；想留原文可用 --no-redact。 */
export function redact(text) {
  let s = String(text ?? '')
  for (const re of SECRET) s = s.replace(re, (m) => m.slice(0, Math.min(6, m.length)) + '…[已打码]')
  return s
}

export function append(home, rec) {
  ensureHome(home)
  fs.appendFileSync(ledgerPath(home), JSON.stringify(rec) + '\n', 'utf8')
  return rec
}

export function remember({ text, who = 'user', source = 'cli', at = Date.now(), kind = 'note', refs = [], session, page, turn, redactSecrets = true, home = homeDir() } = {}) {
  const t = String(text ?? '').trim()
  if (!t) return { ok: false, error: '要记什么？text 不能空。' }
  if (!['user', 'assistant', 'system'].includes(who)) return { ok: false, error: 'who 只能是 user / assistant / system' }
  const rec = {
    id: nextIdFor(home),
    at: Number(at) || Date.now(),
    who,
    source: String(source || 'cli'),
    kind: String(kind || 'note'),
    text: redactSecrets ? redact(t) : t,
    refs: Array.isArray(refs) ? refs.filter(Boolean).map(String) : [],
  }
  if (session) rec.session = String(session)
  if (page) rec.page = String(page)
  if (turn !== undefined) rec.turn = Number(turn)
  append(home, rec)
  try { idCache.set(home, { n: Number(String(rec.id).replace(/\D/g, '')) || 0, size: fs.statSync(ledgerPath(home)).size }) } catch {}
  return { ok: true, record: rec }
}

export function forget({ id, home = homeDir(), by = 'user' } = {}) {
  const { records } = readAll(home)
  const target = records.find((r) => r.id === String(id))
  if (!target) return { ok: false, error: '没有这条：' + id }
  const rec = {
    id: nextId(records),
    at: Date.now(),
    who: by,
    source: 'cli',
    kind: 'forget',
    text: '',
    refs: [String(id)],
  }
  append(home, rec)
  return { ok: true, record: rec }
}

export function correct({ id, text, who = 'user', source = 'cli', home = homeDir() } = {}) {
  const { records } = readAll(home)
  const target = records.find((r) => r.id === String(id))
  if (!target) return { ok: false, error: '没有这条：' + id }
  return remember({ text, who, source, kind: 'correction', refs: [String(id)], home })
}

export function visible(records) {
  const forgotten = new Set(records.filter((r) => r.kind === 'forget').flatMap((r) => r.refs || []))
  return records.filter((r) => r.kind !== 'forget' && !forgotten.has(r.id))
}
