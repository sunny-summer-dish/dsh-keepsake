import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { remember, readAll, correct, forget, visible, redact, homeDir, ledgerPath } from '../src/store.mjs'
import { find } from '../src/search.mjs'

let fails = 0
const ok = (c, l, e = '') => { console.log((c ? 'PASS ' : 'FAIL ') + l + (e ? '  — ' + e : '')); if (!c) fails++ }

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keepsake-'))
const at = (day, h = 12, m = 0) => new Date(2026, 10, day, h, m, 0).getTime()

// 记 + 顺号
const a = remember({ text: '今天去看了海。', who: 'user', source: 'cli', at: at(29), home })
const b = remember({ text: '海那版鱼群要再散一点。', who: 'user', source: 'cli', at: at(30), home })
ok(a.ok && a.record.id === 'm_000001', '第一条 m_000001')
ok(b.ok && b.record.id === 'm_000002', '第二条 m_000002')

// 找：按词、按天、按谁
{
  const r = find({ query: '海', home })
  ok(r.ok && r.total === 2, '按词命中两条', String(r.total))
  const d = find({ query: '海', day: '2026-11-30', home })
  ok(d.total === 1 && d.shown[0].id === 'm_000002', '按天过滤')
  const w = find({ query: '海', who: 'assistant', home })
  ok(w.total === 0, '按谁过滤：没有 assistant 的话')
  const n = find({ query: '量子纠缠', home })
  ok(n.ok && n.total === 0, '没有就说没有')
}

// 打码
{
  const r = remember({ text: 'token=abcdef123456 别外传', home })
  ok(r.record.text.includes('[已打码]') && !r.record.text.includes('abcdef123456'), 'token 默认打码')
  const raw = remember({ text: 'token=abcdef123456', redactSecrets: false, home })
  ok(raw.record.text.includes('abcdef123456'), '--no-redact 能留原文')
  ok(redact('Bearer abcdefghijklmnop') .includes('[已打码]'), 'Bearer 也打码')
}

// 改口：原文不动，新条指回旧条
{
  const r = correct({ id: 'm_000001', text: '今天去看了海，风很大。', home })
  ok(r.ok && r.record.kind === 'correction' && r.record.refs[0] === 'm_000001', '改口指向旧 id')
  const recs = readAll(home).records
  const old = recs.find((x) => x.id === 'm_000001')
  ok(old.text === '今天去看了海。', '原文没被覆盖')
  const hit = find({ query: '风很大', home })
  ok(hit.total === 1 && hit.shown[0].kind === 'correction', '改口能搜到，且标出来')
}

// 忘掉：软删，find 看不到，export 还在
{
  const r = forget({ id: 'm_000002', home })
  ok(r.ok, '忘掉一条')
  const hit = find({ query: '鱼群', home })
  ok(hit.total === 0, '忘掉后 find 看不到')
  ok(readAll(home).records.some((x) => x.id === 'm_000002'), '原文还在账里（可导出）')
  ok(visible(readAll(home).records).every((x) => x.id !== 'm_000002'), 'visible 不包含它')
}

// 存储位置：只写指定 home，不写别处
{
  ok(fs.existsSync(ledgerPath(home)), '账在指定 home 里')
  ok(homeDir().endsWith('.dsh-keepsake') || process.env.DSH_KEEPSAKE_HOME, '默认目录是 ~/.dsh-keepsake')
}

fs.rmSync(home, { recursive: true, force: true })
console.log(fails ? 'FAILED ' + fails : 'OK：全部通过')
process.exit(fails ? 1 : 0)
