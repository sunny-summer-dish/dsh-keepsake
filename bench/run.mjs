/**
 * bench/run.mjs —— 字面基线（0.3）
 * 合成数据；不是任何人的真实记忆。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { find } from '../src/search.mjs'
import { seed, cases } from './fixture.mjs'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keepsake-bench-'))
const ids = seed(home)

let rr = 0, hit1 = 0, hit3 = 0
const rows = []
for (const c of cases) {
  const expectedIds = c.expect.map((label) => ids[label]).filter(Boolean)
  const r = find({ query: c.q, limit: 3, home })
  const got = r.ok ? r.shown.map((x) => x.id) : []
  let rank = 0
  for (let i = 0; i < got.length; i++) if (expectedIds.includes(got[i])) { rank = i + 1; break }
  const ok = expectedIds.length === 0 ? got.length === 0 : rank > 0
  if (expectedIds.length === 0) { rr += ok ? 1 : 0; hit1 += ok ? 1 : 0; hit3 += ok ? 1 : 0 }
  else { if (rank === 1) hit1++; if (rank >= 1 && rank <= 3) hit3++; if (rank) rr += 1 / rank }
  rows.push({ ...c, rank, ok, got })
}

const n = cases.length
console.log('=== dsh-keepsake 检索评测（字面，合成数据） ===')
for (const r of rows) console.log(`${r.ok ? 'HIT ' : 'MISS'} [${r.cat}] ${r.q}  → rank ${r.rank || '-'}  got ${r.got.join(',') || '-'}`)
console.log('')
console.log(`recall@1  ${(hit1 / n * 100).toFixed(1)}%  (${hit1}/${n})`)
console.log(`recall@3  ${(hit3 / n * 100).toFixed(1)}%  (${hit3}/${n})`)
console.log(`MRR       ${(rr / n).toFixed(3)}`)
for (const cat of ['字面', '改口', '按人', '换说法', '精度', '无命中', '留出']) {
  const sub = rows.filter((r) => r.cat === cat)
  console.log(`${cat.padEnd(4)} ${sub.filter((r) => r.ok).length}/${sub.length}`)
}
fs.rmSync(home, { recursive: true, force: true })
