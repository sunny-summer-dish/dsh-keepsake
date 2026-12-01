import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { apply } from '../plugin/index.js'

let fails = 0
const ok = (c, l, e = '') => { console.log((c ? 'PASS ' : 'FAIL ') + l + (e ? '  — ' + e : '')); if (!c) fails++ }

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keepsake-plugin-'))
process.env.DSH_KEEPSAKE_HOME = home

const tools = new Map()
let route = null
const ctx = {
  tools: { register: (t) => { tools.set(t.name, t); return () => {} } },
  webServer: { register: (r) => { route = r; return () => {} } },
  effect: (fn) => { fn(); },
  get: () => null,
  root: home,
}
apply(ctx)
ok(tools.has('memory_remember') && tools.has('memory_find') && tools.has('memory_correct'), 'AI 三个工具注册')
ok(!tools.has('memory_forget'), 'AI 没有 forget 工具')
ok(route && route.path === '/memory', '面板路由注册')

function req(method, url, body) {
  const e = new EventEmitter()
  e.method = method
  e.url = url
  if (body !== undefined) setTimeout(() => { e.emit('data', Buffer.from(JSON.stringify(body))); e.emit('end') }, 0)
  else setTimeout(() => e.emit('end'), 0)
  return e
}
function res() {
  const r = { code: 0, headers: {}, body: '' }
  r.writeHead = (code, headers) => { r.code = code; r.headers = headers || {} }
  r.end = (x) => { r.body = String(x ?? '') }
  return r
}
async function call(method, url, body) {
  const r = res()
  await route.handler(req(method, url, body), r)
  return r
}

await tools.get('memory_remember').execute({ text: '我对花生过敏。', who: 'user', source: 'dsh' })
let r = await call('GET', '/memory/ai/api/list')
ok(r.code === 200 && JSON.parse(r.body).items.length === 1, 'AI 列表能读')
ok(JSON.parse(r.body).items[0].id === 'm_000001', '列表带 id')
r = await call('POST', '/memory/ai/api/forget', { id: 'm_000001' })
ok(r.code === 403, 'AI 面拒绝删除', String(r.code))
r = await call('GET', '/memory/ai/api/export')
ok(r.code === 403, 'AI 面拒绝导出')
r = await call('POST', '/memory/user/api/correct', { id: 'm_000001', text: '更正一句' })
ok(r.code === 403, '用户更正默认关闭', String(r.code))
r = await call('POST', '/memory/ai/api/correct', { id: 'm_000001', text: 'AI 改' })
ok(r.code === 403, 'AI 面不能走用户更正路由')
r = await call('POST', '/memory/user/api/settings', { allowUserCorrect: true })
ok(JSON.parse(r.body).settings.allowUserCorrect === true, '打开更正权限')
r = await call('POST', '/memory/user/api/correct', { id: 'm_000001', text: '更正一句' })
ok(r.code === 200 && JSON.parse(r.body).ok, '打开后用户能更正')
const listAfter = JSON.parse((await call('GET', '/memory/user/api/list')).body).items
ok(!listAfter.some((x) => x.kind === 'permission'), '开关不往账里写 permission 记录')
ok(listAfter.some((x) => x.kind === 'correction' && (x.refs || []).includes('m_000001')), '更正指回旧条')
const findOn = await tools.get('memory_find').execute({ query: '花生' })
ok(String(findOn.text).includes('用户记忆权限：更正 开'), '查询时告诉 AI：更正开')
r = await call('POST', '/memory/user/api/settings', { allowUserCorrect: false })
ok(JSON.parse(r.body).settings.allowUserCorrect === false, '关闭更正权限')
r = await call('POST', '/memory/user/api/correct', { id: 'm_000001', text: '再改' })
ok(r.code === 403, '关闭后不能再更正')
const findOff = await tools.get('memory_find').execute({ query: '花生' })
ok(String(findOff.text).includes('用户记忆权限：更正 关'), '查询时告诉 AI：更正关')
for (let i = 0; i < 4; i++) {
  await call('POST', '/memory/user/api/settings', { allowUserCorrect: true })
  await call('POST', '/memory/user/api/settings', { allowUserCorrect: false })
}
const perm = JSON.parse((await call('GET', '/memory/user/api/list')).body).items.filter((x) => x.kind === 'permission')
ok(perm.length === 0, '反复开关不刷屏', String(perm.length))
r = await call('GET', '/memory/user/api/list')
ok(r.code === 200, '用户面能读')
r = await call('POST', '/memory/user/api/forget', { id: 'm_000001' })
ok(r.code === 200 && JSON.parse(r.body).ok, '用户面能删')
r = await call('GET', '/memory/ai/api/list')
ok(!JSON.parse(r.body).items.some((x) => x.id === 'm_000001'), '删后 AI 列表也看不到')
r = await call('GET', '/memory/user/api/export')
ok(r.code === 200 && r.body.includes('m_000001'), '导出仍含原文')
r = await call('POST', '/memory/user/api/settings', { semantic: true })
ok(JSON.parse(r.body).settings.semantic === true, '语义检索可打开')
const semList = JSON.parse((await call('GET', '/memory/user/api/list')).body).items
ok(!semList.some((x) => x.kind === 'permission' && /语义检索/.test(x.text)), '语义开关不写账')
r = await call('POST', '/memory/user/api/settings', { semantic: false })
ok(JSON.parse(r.body).settings.semantic === false, '语义检索可关闭')
r = await call('GET', '/memory/user/api/settings')
ok(r.code === 200 && JSON.parse(r.body).settings.redact === true, '默认打码开')
r = await call('POST', '/memory/user/api/settings', { redact: false })
ok(JSON.parse(r.body).settings.redact === false, '设置可改')

fs.rmSync(home, { recursive: true, force: true })
delete process.env.DSH_KEEPSAKE_HOME
console.log(fails ? 'FAILED ' + fails : 'OK：全部通过')
process.exit(fails ? 1 : 0)
