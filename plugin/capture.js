/**
 * capture.js —— 可选的 turn 级自动采集（0.4）
 *
 * 一个核心，两种模式：
 *   page      翻页型：记页边界；翻页后的重复上下文去重
 *   compact   压缩型：记压缩标记；摘要不当“原话”收
 *   auto      有页边界记页，有压缩记压缩
 *
 * 默认 autoCapture=false；只有用户在设置里打开才收。
 */
import fs from 'node:fs'
import path from 'node:path'
import { remember, readAll, visible } from '../src/store.mjs'

const SKIP = /^\[SCHEDULE|This is a scheduled message|^\/|^!/
const textOf = (content) => (Array.isArray(content) ? content : [])
  .filter((c) => c && c.type === 'text')
  .map((c) => String(c.text ?? ''))
  .join('\n')
  .trim()

function looksInjected(text) {
  const t = String(text)
  return t.length > 2000 ||
    /^(<|你是一个|You are|【|\[|This is a scheduled message|Current runtime context|Time sampled|Browser time zone|Agent session)/.test(t) ||
    /system-reminder|workspace instructions|【会话令牌】|【硬边界】|【醒来时】/.test(t)
}

function settings(home) {
  try { return JSON.parse(fs.readFileSync(path.join(home, 'settings.json'), 'utf8')) } catch { return {} }
}

function keyOf(who, text, session, turn) {
  return `${who}|${session ?? ''}|${turn ?? ''}|${String(text).replace(/\s+/g, '')}`
}

export function registerCapture(ctx, { home, log } = {}) {
  let lastSession = ''
  const recent = []
  try {
    for (const r of visible(readAll(home).records).slice(-80)) recent.push(keyOf(r.who, r.text, r.session, r.turn))
  } catch {}
  const already = (who, text, at, session, turn) => {
    const k = keyOf(who, text, session, turn)
    return recent.some((x, i) => x === k)
  }
  const mark = (who, text, session, turn) => recent.push(keyOf(who, text, session, turn))
  try {
    const off = ctx.on?.('session/event', (session, event) => {
      try {
        const s = settings(home)
        if (s.autoCapture !== true) return
        const mode = ['page', 'compact', 'auto'].includes(s.mode) ? s.mode : 'auto'
        const sid = String(session?.header?.id ?? session?.id ?? '')
        const type = String(event?.type ?? '')
        const at = Number(event?.time) || Date.now()
        const turn = Number(event?.data?.turn ?? event?.turn) || undefined

        if (sid && lastSession && sid !== lastSession && (mode === 'page' || mode === 'auto')) {
          remember({ text: `页边界：${sid}`, who: 'system', source: 'dsh', kind: 'page', at, session: sid, home })
          log?.(`[memory] 记页边界 ${sid}`)
        }
        if (sid) lastSession = sid

        if (/compact/i.test(type)) {
          // DSH 真实事件：compaction/start、summary、end、prune。
          // 只记 start 一条；summary 不当原话，end/prune 不重复记。
          if ((type === 'compaction/start' || type === 'compact/start') && (mode === 'compact' || mode === 'auto')) {
            remember({ text: `压缩标记：${type}`, who: 'system', source: 'dsh', kind: 'compact', at, session: sid, home })
            log?.(`[memory] 记压缩标记 ${type}`)
          }
          return
        }

        if (type === 'user/message') {
          const text = textOf(event?.data?.content)
          if (!text || SKIP.test(text) || looksInjected(text)) return
          if (already('user', text, at, sid, turn)) return
          remember({ text, who: 'user', source: 'dsh', at, session: sid, turn, home })
          mark('user', text, sid, turn)
          return
        }
        if (type === 'assistant/message') {
          if (s.captureAssistant !== true) return
          const text = textOf(event?.data?.message?.content ?? event?.data?.content)
          if (!text || SKIP.test(text) || looksInjected(text)) return
          if (already('assistant', text, at, sid, turn)) return
          remember({ text, who: 'assistant', source: 'dsh', at, session: sid, turn, home })
          mark('assistant', text, sid, turn)
        }
      } catch (e) {
        log?.(`[memory] 采集失败：${e?.message ?? e}`)
      }
    })
    if (typeof off === 'function' && typeof ctx.effect === 'function') ctx.effect(() => off)
  } catch (e) {
    log?.(`[memory] 采集监听失败：${e?.message ?? e}`)
  }
}
