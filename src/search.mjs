/**
 * search.mjs —— 按词 / 按天 / 按谁 查（0.3：多词 + 同义词种子）
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readAll, visible, homeDir } from './store.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
let SYN = null
function synonyms() {
  if (SYN) return SYN
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(HERE, 'synonyms.json'), 'utf8'))
    const map = new Map()
    for (const [group, terms] of Object.entries(raw)) {
      if (group.startsWith('_') || !Array.isArray(terms)) continue
      for (const t of terms) {
        const k = String(t).toLowerCase()
        if (!map.has(k)) map.set(k, new Set())
        for (const x of terms) map.get(k).add(String(x).toLowerCase())
      }
    }
    SYN = map
  } catch { SYN = new Map() }
  return SYN
}


const pad = (n) => String(n).padStart(2, '0')

export function dayOf(ms) {
  const d = new Date(Number(ms))
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function timeOf(ms) {
  const t = Number(ms)
  if (!t) return '时间读不到'
  const d = new Date(t)
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function find({ query = '', day = '', who = '', limit = 10, home = homeDir() } = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '要找什么？给一个词。' }
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: 'day 要 YYYY-MM-DD' }
  if (who && !['user', 'assistant', 'system'].includes(who)) return { ok: false, error: 'who 只能是 user / assistant / system' }
  const { records } = readAll(home)
  const all = visible(records)
  // 2026-12-01：多词按词命中；再叠一层可编辑的同义词种子（不是通用语义）。
  const terms = String(q).split(/[\s，。！？、,.!?;；:：()（）]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)
  const syn = synonyms()
  const expand = (t) => {
    const out = new Set()
    for (const [k, set] of syn) {
      if (t.includes(k) || k.includes(t)) for (const x of set) out.add(x)
    }
    return out
  }
  const scored = []
  for (const r of all) {
    if (who && r.who !== who) continue
    if (day && dayOf(r.at) !== day) continue
    const text = String(r.text ?? '').toLowerCase()
    const exact = terms.filter((t) => text.includes(t)).length
    const alts = new Set()
    for (const t of terms) for (const a of expand(t)) if (!text.includes(t) && text.includes(a)) alts.add(a)
    if (exact === 0 && alts.size === 0) continue
    scored.push({ r, score: exact * 3 + Math.min(4, alts.size) - Math.min(1, text.length / 400) })
  }
  scored.sort((a, b) => b.score - a.score || Number(b.r.at) - Number(a.r.at))
  const hits = scored.map((x) => x.r)
  const lim = Math.max(1, Math.min(50, Number(limit) || 10))
  return { ok: true, query: q, total: hits.length, shown: hits.slice(0, lim), hidden: Math.max(0, hits.length - lim) }
}

export function render(result) {
  if (!result.ok) return result.error
  if (!result.shown.length) return `没有找到「${result.query}」。`
  const lines = [`找「${result.query}」：${result.total} 条${result.hidden ? `（只列前 ${result.shown.length}，还有 ${result.hidden} 条）` : ''}`]
  for (const r of result.shown) {
    const mark = r.kind === 'correction' ? `（改口→${(r.refs || []).join(',')}）` : ''
    lines.push(`${timeOf(r.at)}｜${r.id}｜${r.who}${mark}｜${String(r.text).replace(/\s+/g, ' ').slice(0, 160)}`)
  }
  return lines.join('\n')
}
