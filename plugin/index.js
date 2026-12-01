/**
 * dsh-keepsake · DSH 插件面（0.2）
 *
 * 两个面：
 *   AI 面     工具 remember / find / correct；只读页面 /memory/ai
 *   用户面    只读列表 + 删除（软删）+ 导出 + 设置；/memory/user
 *
 * 权限在服务端判：AI 路由没有删除/导出，用户路由才有。
 */
import fs from 'node:fs'
import path from 'node:path'
import { homeDir, ensureHome, readAll, remember, correct, forget, visible } from '../src/store.mjs'
import { find, dayOf } from '../src/search.mjs'
import { searchHybrid } from '../src/semantic.mjs'
import { registerCapture } from './capture.js'

export const name = 'dsh-keepsake'
export const inject = ['tools', 'webServer']

const settingsFile = (home) => path.join(home, 'settings.json')
const defaultSettings = { autoCapture: false, captureAssistant: false, redact: true, retentionDays: 0, allowUserCorrect: false, semantic: false, semanticModel: 'Xenova/bge-small-zh-v1.5', mode: 'auto' }

function loadSettings(home) {
  try { return { ...defaultSettings, ...JSON.parse(fs.readFileSync(settingsFile(home), 'utf8')) } } catch { return { ...defaultSettings } }
}
function saveSettings(home, s) {
  ensureHome(home)
  fs.writeFileSync(settingsFile(home), JSON.stringify({ ...defaultSettings, ...s }, null, 2), 'utf8')
}

// 2026-12-01（她报的）：反复开关会刷屏。只通知“开启”，同一句 24 小时内只写一次；关闭不写。
function notePermissionOnce(home, text, { hours = 24 } = {}) {
  try {
    const recs = visible(readAll(home).records).filter((r) => r.kind === 'permission' && r.source === 'settings')
    const last = recs.reverse().find((r) => String(r.text).startsWith(text.slice(0, 12)))
    if (last && Date.now() - Number(last.at) < hours * 3600_000) return
    remember({ text, who: 'system', source: 'settings', kind: 'permission', home })
  } catch {}
}

function listFor(home, { q = '', day = '', who = '', limit = 50 } = {}) {
  const { records } = readAll(home)
  let items = visible(records)
  if (who) items = items.filter((r) => r.who === who)
  if (day) items = items.filter((r) => dayOf(r.at) === day)
  if (q) items = items.filter((r) => String(r.text).toLowerCase().includes(String(q).toLowerCase()))
  items.sort((a, b) => b.at - a.at)
  return items.slice(0, Math.max(1, Math.min(200, Number(limit) || 50))).map((r) => ({
    id: r.id, at: r.at, who: r.who, source: r.source, kind: r.kind, text: r.text, refs: r.refs || [],
  }))
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(obj))
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (c) => { if (raw.length < 200000) raw += c })
    req.on('end', () => { try { resolve(JSON.parse(raw || '{}')) } catch { resolve({}) } })
  })
}

export function register(ctx, { root } = {}) {
  const home = homeDir()

  ctx.tools.register({
    name: 'memory_remember',
    description: '记一条记忆（本地、只追加）。who=user/assistant/system；source 标来源；默认自动打码 token/密码。',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '要记的原话' },
        who: { type: 'string', enum: ['user', 'assistant', 'system'] },
        source: { type: 'string', description: '来源，如 dsh / cli / import' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    output: { schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, render: (_a, v) => [{ type: 'text', text: v.text }] },
    async execute(a) {
      const s = loadSettings(home)
      const r = remember({ text: a?.text, who: a?.who || 'user', source: a?.source || 'dsh', redactSecrets: s.redact !== false, home })
      return { text: r.ok ? `记下了：${r.record.id}` : `没记：${r.error}` }
    },
  })

  ctx.tools.register({
    name: 'memory_find',
    description: '按词/天/谁找记忆；每条带 id 和时间，只读。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        day: { type: 'string', description: 'YYYY-MM-DD' },
        who: { type: 'string', enum: ['user', 'assistant', 'system'] },
        limit: { type: 'number' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: { schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, render: (_a, v) => [{ type: 'text', text: v.text }] },
    async execute(a) {
      const s = loadSettings(home)
      const useSemantic = s.semantic === true && !a?.day && !a?.who
      let r = null
      let note = ''
      if (useSemantic) {
        try {
          r = await searchHybrid({ home, query: a?.query, limit: a?.limit, model: s.semanticModel })
        } catch (e) {
          note = '（语义检索不可用，已退回字面）\n'
        }
      }
      if (!r) r = find({ query: a?.query, day: a?.day, who: a?.who, limit: a?.limit, home })
      const state = `（用户记忆权限：更正 ${s.allowUserCorrect === true ? '开' : '关'}；语义 ${s.semantic === true ? '开' : '关'}）\n`
      if (!r.ok) return { text: state + r.error }
      if (!r.shown.length) return { text: state + note + `没有找到「${r.query}」。` }
      return { text: state + note + r.shown.map((x) => `${new Date(x.at).toLocaleString('zh-CN', { hour12: false })}｜${x.id}｜${x.who}${x.kind === 'correction' ? '（改口）' : ''}｜${String(x.text).slice(0, 160)}`).join('\n') }
    },
  })

  ctx.tools.register({
    name: 'memory_correct',
    description: '改口：新条指回旧 id，原文不覆盖。',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' }, text: { type: 'string' } },
      required: ['id', 'text'],
      additionalProperties: false,
    },
    output: { schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, render: (_a, v) => [{ type: 'text', text: v.text }] },
    async execute(a) {
      const r = correct({ id: a?.id, text: a?.text, home })
      return { text: r.ok ? `改口记下了：${r.record.id} → ${a.id}` : `没改：${r.error}` }
    },
  })

  registerCapture(ctx, { home })

  const ws = ctx.webServer ?? ctx.get?.('webServer')
  if (!ws) return
  ctx.effect(() => ws.register({
    kind: 'prefix',
    path: '/memory',
    handler: async (req, res) => {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const p = url.pathname.replace(/^\/memory/, '') || '/'
        const isAi = p.startsWith('/ai/')
        const api = p.replace(/^\/(ai|user)\//, '/')
        if (req.method === 'GET' && api === '/api/list') {
          sendJson(res, 200, { ok: true, items: listFor(home, {
            q: url.searchParams.get('q') || '', day: url.searchParams.get('day') || '',
            who: url.searchParams.get('who') || '', limit: url.searchParams.get('limit') || 50,
          }) })
          return
        }
        if (isAi) { sendJson(res, 403, { ok: false, error: 'AI 面只读；删除/导出只在用户面' }); return }
        if (req.method === 'POST' && api === '/api/correct') {
          const s = loadSettings(home)
          if (s.allowUserCorrect !== true) { sendJson(res, 403, { ok: false, error: '用户更正默认关闭；先在设置里打开' }); return }
          const body = await readBody(req)
          const r = correct({ id: body?.id, text: body?.text, who: 'user', source: 'user-page', home })
          sendJson(res, r.ok ? 200 : 400, r)
          return
        }
        if (req.method === 'GET' && api === '/api/export') {
          const { records } = readAll(home)
          const text = records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : '')
          res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'content-disposition': 'attachment; filename="keepsake.jsonl"' })
          res.end(text)
          return
        }
        if (req.method === 'POST' && api === '/api/forget') {
          const body = await readBody(req)
          const r = forget({ id: body?.id, home })
          sendJson(res, r.ok ? 200 : 400, r)
          return
        }
        if (req.method === 'GET' && api === '/api/settings') { sendJson(res, 200, { ok: true, settings: loadSettings(home) }); return }
        if (req.method === 'POST' && api === '/api/settings') {
          const body = await readBody(req)
          const before = loadSettings(home)
          const next = { ...before, ...body }
          saveSettings(home, next)
          // 2026-12-01（她）：不要往账里刷“开关”记录；AI 查询时看当前状态即可。
          sendJson(res, 200, { ok: true, settings: loadSettings(home) })
          return
        }
        sendJson(res, 404, { ok: false, error: 'no such memory api' })
      } catch (e) {
        sendJson(res, 500, { ok: false, error: String(e?.message ?? e) })
      }
    },
  }))
}

export function apply(ctx) {
  register(ctx, { root: ctx?.root })
}
