/**
 * replay-capture.mjs —— 用真实的 DSH 会话事件回放，验采集
 * 用验证者自己的会话（不是她的），只写临时目录，跑完删。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { registerCapture } from '../plugin/capture.js'
import { readAll, visible } from '../src/store.mjs'

const require = createRequire('D:/dsh-stuff/qq-bridge/src/bridge.js')
const { decompress } = require('fzstd')
const base = 'C:/Users/summer/.dsh/sessions/--C-Users-summer-Documents-deepseek-harness-default-workspace--'
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keepsake-replay-'))
fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ autoCapture: true, mode: 'auto' }), 'utf8')

let handler = null
registerCapture({ on: (n, f) => { if (n === 'session/event') handler = f; return () => {} }, effect: (f) => f() }, { home })

let rows = 0
let compactions = 0
const sessions = []
for (const sid of fs.readdirSync(base)) {
  const f = path.join(base, sid, 'session.v4.jsonl.zstd')
  if (!fs.existsSync(f)) continue
  let list = []
  try { list = Buffer.from(decompress(fs.readFileSync(f))).toString('utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean) } catch { continue }
  sessions.push(sid)
  for (const ev of list) {
    rows++
    if (String(ev.type) === 'compaction/start') compactions++
    handler({ header: { id: sid } }, ev)
  }
}

const recs = visible(readAll(home).records)
const byKind = {}
for (const r of recs) byKind[r.kind] = (byKind[r.kind] || 0) + 1
const byWho = {}
for (const r of recs) byWho[r.who] = (byWho[r.who] || 0) + 1
console.log({ sessions: sessions.length, rows, compactions })
console.log('records', recs.length, 'kinds', byKind, 'who', byWho)
console.log('page markers', recs.filter((r) => r.kind === 'page').length)
console.log('compact markers', recs.filter((r) => r.kind === 'compact').length)
console.log('sample user:', recs.find((r) => r.who === 'user')?.text?.slice(0, 60))
console.log('sample assistant:', recs.find((r) => r.who === 'assistant')?.text?.slice(0, 60))
fs.rmSync(home, { recursive: true, force: true })
