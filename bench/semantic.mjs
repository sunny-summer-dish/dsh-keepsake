/**
 * bench/semantic.mjs —— 可选语义后端评测（hybrid：字面 + 向量）
 *
 * 用同一套合成题；模型走 DSH_KEEPSAKE_MODEL_HOST（测试用镜像）。
 * 不写任何人的真实记忆。
 */
process.env.DSH_KEEPSAKE_MODEL_HOST = process.env.DSH_KEEPSAKE_MODEL_HOST || 'https://hf-mirror.com'
process.env.DSH_KEEPSAKE_MODEL_CACHE = process.env.DSH_KEEPSAKE_MODEL_CACHE || 'D:/dsh-stuff/projects/dsh-keepsake/.cache/models'

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readAll, visible } from '../src/store.mjs'
import { embedTexts } from '../src/embed.mjs'
import { seed, cases } from './fixture.mjs'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keepsake-sem-'))
const ids = seed(home)
const records = visible(readAll(home).records)

const t0 = Date.now()
const docs = await embedTexts(records.map((r) => r.text))
console.log(`索引 ${records.length} 条，用时 ${Date.now() - t0} ms，维度 ${docs.dim}`)

const cos = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
const termsOf = (q) => String(q).split(/[\s，。！？、,.!?;；:：()（）]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)

let rr = 0, hit1 = 0, hit3 = 0
const rows = []
for (const c of cases) {
  const expectedIds = c.expect.map((label) => ids[label]).filter(Boolean)
  const qv = (await embedTexts([c.q])).vectors[0]
  const terms = termsOf(c.q)
  const scored = records.map((r, i) => {
    const sim = cos(qv, docs.vectors[i])
    const text = String(r.text).toLowerCase()
    const lex = terms.length ? terms.filter((t) => text.includes(t)).length / terms.length : 0
    return { r, sim, lex, score: sim * 0.7 + Math.min(1, lex) * 0.3 }
  })
  const best = scored.reduce((m, x) => Math.max(m, x.sim), 0)
  const filtered = scored.filter((x) => x.lex > 0 || x.sim >= 0.42 || (best < 0.42 && x.sim === best))
  filtered.sort((a, b) => b.score - a.score)
  const got = filtered.slice(0, 3).map((x) => x.r.id)
  let rank = 0
  for (let i = 0; i < got.length; i++) if (expectedIds.includes(got[i])) { rank = i + 1; break }
  const ok = expectedIds.length === 0 ? filtered.filter((x) => x.score >= 0.5).length === 0 : rank > 0
  if (expectedIds.length === 0) { rr += ok ? 1 : 0; hit1 += ok ? 1 : 0; hit3 += ok ? 1 : 0 }
  else { if (rank === 1) hit1++; if (rank >= 1 && rank <= 3) hit3++; if (rank) rr += 1 / rank }
  rows.push({ ...c, rank, ok, got, sim: filtered[0]?.sim })
}

const n = cases.length
console.log('')
for (const r of rows) console.log(`${r.ok ? 'HIT ' : 'MISS'} [${r.cat}] ${r.q}  → rank ${r.rank || '-'}  sim ${r.sim?.toFixed(2)}  got ${r.got.join(',') || '-'}`)
console.log('')
console.log(`recall@1  ${(hit1 / n * 100).toFixed(1)}%  (${hit1}/${n})`)
console.log(`recall@3  ${(hit3 / n * 100).toFixed(1)}%  (${hit3}/${n})`)
console.log(`MRR       ${(rr / n).toFixed(3)}`)
for (const cat of ['字面', '改口', '按人', '换说法', '精度', '无命中', '留出']) {
  const sub = rows.filter((r) => r.cat === cat)
  console.log(`${cat.padEnd(4)} ${sub.filter((r) => r.ok).length}/${sub.length}`)
}
fs.rmSync(home, { recursive: true, force: true })
