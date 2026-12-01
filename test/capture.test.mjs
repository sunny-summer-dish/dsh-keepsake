import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { registerCapture } from '../plugin/capture.js'
import { readAll, visible } from '../src/store.mjs'

let fails = 0
const ok = (c, l, e = '') => { console.log((c ? 'PASS ' : 'FAIL ') + l + (e ? '  — ' + e : '')); if (!c) fails++ }
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keepsake-capture-'))
const set = (o) => fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify(o), 'utf8')

let handler = null
registerCapture({ on: (n, f) => { if (n === 'session/event') handler = f; return () => {} }, effect: (f) => f() }, { home })
const ev = (type, sid, content, time = 1000, turn = 1) => handler({ header: { id: sid } }, { type, time, data: { turn, content } })
const all = () => visible(readAll(home).records)

set({ autoCapture: false })
ev('user/message', 's1', [{ type: 'text', text: '关着的时候' }])
ok(all().length === 0, '默认关：不收')

set({ autoCapture: true, mode: 'page', captureAssistant: true })
ev('user/message', 's1', [{ type: 'text', text: '第一页的话' }], 1000, 1)
ev('user/message', 's1', [{ type: 'text', text: '第一页的话' }], 1001, 1)
ok(all().filter((r) => r.who === 'user').length === 1, '同一轮重复只收一条')
ev('assistant/message', 's1', [{ type: 'text', text: '第一页的回话' }], 1002, 1)
ok(all().some((r) => r.who === 'assistant' && r.text.includes('回话')), '助手话也收')
ev('user/message', 's2', [{ type: 'text', text: '第二页的话' }], 2000, 1)
ok(all().some((r) => r.kind === 'page' && r.text.includes('s2')), '翻页记页边界')
ok(all().some((r) => r.text.includes('第二页的话')), '新页的话收')

set({ autoCapture: true, mode: 'compact' })
const before = all().length
ev('user/message', 's3', [{ type: 'text', text: '压缩模式的话' }], 3000, 1)
ok(all().length === before + 1, '压缩模式不记页边界')
ev('compaction/start', 's3', [], 3001, 1)
ok(all().some((r) => r.kind === 'compact'), '记压缩标记')
const cCount = all().filter((r) => r.kind === 'compact').length
ev('compaction/summary', 's3', [], 3002, 1)
ok(all().filter((r) => r.kind === 'compact').length === cCount, 'summary 不重复记标记')

set({ autoCapture: true, mode: 'auto' })
const h = all().length
ev('user/message', 's4', [{ type: 'text', text: '  /command  ' }], 4000, 1)
ok(all().length === h + 1 && !all().some((r) => r.text.includes('/command')), '命令跳过（只多一条页边界）')
ev('user/message', 's4', [{ type: 'text', text: '正常一句' }], 4001, 1)
ok(all().some((r) => r.text === '正常一句' && r.session === 's4'), '带 session 元数据')
ev('user/message', 's4', [{ type: 'text', text: '你是一个独立评审，任务不是选边。' }], 4002, 1)
ok(!all().some((r) => r.text.includes('独立评审')), '注入式长提示不收')
ev('assistant/message', 's4', [{ type: 'text', text: '助手的话' }], 4003, 1)
ok(!all().some((r) => r.text === '助手的话'), '助手默认不收')

fs.rmSync(home, { recursive: true, force: true })
console.log(fails ? 'FAILED ' + fails : 'OK：全部通过')
process.exit(fails ? 1 : 0)
