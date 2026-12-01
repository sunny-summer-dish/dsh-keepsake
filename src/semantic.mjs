/**
 * semantic.mjs —— 可选语义检索（0.4）
 *
 * 契约：
 *   · 默认不调用；只有 settings.semantic=true 才走这里
 *   · 模型/推理装不上、下载失败 → 抛错，调用方退回字面
 *   · 向量侧车缓存在 ~/.dsh-keepsake/vectors-<model>.json，账不动
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { readAll, visible, homeDir } from './store.mjs'
import { embedTexts } from './embed.mjs'

const sha = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 16)
const cos = (a, b) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}
const termsOf = (q) => String(q).split(/[\s，。！？、,.!?;；:：()（）]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)

function cacheFile(home, model) {
  return path.join(home, 'vectors-' + String(model).replace(/[^\w.-]+/g, '_') + '.json')
}

function loadCache(file, model) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (j?.model === model && j.items && typeof j.items === 'object') return j
  } catch {}
  return { model, dim: 0, items: {} }
}

export async function searchHybrid({ home = homeDir(), query = '', limit = 10, model = 'Xenova/bge-small-zh-v1.5', embedder = embedTexts } = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '要找什么？给一个词。' }
  const records = visible(readAll(home).records)
  if (!records.length) return { ok: true, query: q, total: 0, shown: [], hidden: 0, mode: 'hybrid' }

  const file = cacheFile(home, model)
  const cache = loadCache(file, model)
  const pending = []
  for (const r of records) {
    const h = sha(r.text)
    const hit = cache.items[r.id]
    if (!hit || hit.hash !== h) pending.push({ r, h })
  }
  if (pending.length) {
    const out = await embedder(pending.map((x) => x.r.text), { model })
    const dim = out.dim || out.vectors?.[0]?.length || 0
    pending.forEach((x, i) => { cache.items[x.r.id] = { hash: x.h, vec: out.vectors[i] } })
    cache.dim = dim || cache.dim
    const ids = new Set(records.map((r) => r.id))
    for (const id of Object.keys(cache.items)) if (!ids.has(id)) delete cache.items[id]
    cache.model = model
    try {
      fs.mkdirSync(home, { recursive: true })
      fs.writeFileSync(file, JSON.stringify(cache), 'utf8')
    } catch {}
  }

  const qv = (await embedder([q], { model })).vectors[0]
  const terms = termsOf(q)
  const scored = records.map((r) => {
    const sim = cos(qv, cache.items[r.id]?.vec || [])
    const text = String(r.text).toLowerCase()
    const lex = terms.length ? terms.filter((t) => text.includes(t)).length / terms.length : 0
    return { r, sim, lex, score: sim * 0.7 + Math.min(1, lex) * 0.3 }
  })
  const filtered = scored.filter((x) => x.lex > 0 || x.sim >= 0.42)
  filtered.sort((a, b) => b.score - a.score || Number(b.r.at) - Number(a.r.at))
  const lim = Math.max(1, Math.min(50, Number(limit) || 10))
  return { ok: true, query: q, total: filtered.length, shown: filtered.slice(0, lim).map((x) => ({ ...x.r, sim: x.sim })), hidden: Math.max(0, filtered.length - lim), mode: 'hybrid' }
}
