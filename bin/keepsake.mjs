#!/usr/bin/env node
/**
 * keepsake —— 大众版记忆 0.3（CLI）
 *
 * 只用本地 JSONL；不联网；不读任何人的私人目录。
 * 默认 ~/.keepsake，可用 DSH_KEEPSAKE_HOME 或 --home 改。
 */
import fs from 'node:fs'
import { homeDir, ledgerPath, ensureHome, readAll, remember, forget, correct, visible, VERSION } from '../src/store.mjs'
import { find, render, timeOf, dayOf } from '../src/search.mjs'

const argv = process.argv.slice(2)
const cmd = argv[0] || 'help'

function flags(args) {
  const out = { _: [] }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a.startsWith('--')) {
      const k = a.slice(2)
      if (k === 'no-redact') { out[k] = true; continue }
      const v = args[i + 1]
      if (v === undefined || v.startsWith('--')) { out[k] = true; continue }
      out[k] = v
      i++
    } else out._.push(a)
  }
  return out
}

const f = flags(argv.slice(1))
const home = f.home ? String(f.home) : homeDir()

function usage() {
  return `keepsake ${VERSION}

用法：
  keepsake remember --text "要记的话" [--who user|assistant|system] [--source cli] [--at ms] [--no-redact]
  keepsake find "词" [--day YYYY-MM-DD] [--who user] [--limit 10]
  keepsake correct --id m_000001 --text "改成这样"
  keepsake forget --id m_000001
  keepsake export [--visible] [--file out.jsonl]
  keepsake import --file in.jsonl
  keepsake stats

默认存储：${homeDir()}（可用 DSH_KEEPSAKE_HOME 或 --home 改）
`
}

function out(s) { process.stdout.write(String(s) + '\n') }

if (cmd === 'help' || cmd === '--help' || cmd === '-h') { out(usage()); process.exit(0) }

if (cmd === 'remember') {
  const r = remember({
    text: f.text ?? f._.join(' '),
    who: f.who ?? 'user',
    source: f.source ?? 'cli',
    at: f.at ? Number(f.at) : Date.now(),
    redactSecrets: f['no-redact'] !== true,
    home,
  })
  if (!r.ok) { out('没记：' + r.error); process.exit(1) }
  out(`记下了：${r.record.id}｜${timeOf(r.record.at)}｜${r.record.who}｜${r.record.text.slice(0, 80)}`)
  process.exit(0)
}

if (cmd === 'find' || cmd === 'recall') {
  const r = find({ query: f._.join(' ') || f.query, day: f.day, who: f.who, limit: f.limit, home })
  out(render(r))
  process.exit(r.ok ? 0 : 1)
}

if (cmd === 'correct') {
  const r = correct({ id: f.id, text: f.text ?? f._.join(' '), who: f.who ?? 'user', home })
  if (!r.ok) { out('没改：' + r.error); process.exit(1) }
  out(`改口记下了：${r.record.id} → ${r.record.refs.join(',')}`)
  process.exit(0)
}

if (cmd === 'forget') {
  const r = forget({ id: f.id, home })
  if (!r.ok) { out('没删：' + r.error); process.exit(1) }
  out(`忘掉了：${f.id}（软删，原文还在账里，可 export 查）`)
  process.exit(0)
}

if (cmd === 'export') {
  const { records, bad } = readAll(home)
  const list = f.visible ? visible(records) : records
  const text = list.map((r) => JSON.stringify(r)).join('\n') + (list.length ? '\n' : '')
  if (f.file) { fs.writeFileSync(String(f.file), text, 'utf8'); out(`导出 ${list.length} 条 → ${f.file}`) }
  else process.stdout.write(text)
  if (bad) process.stderr.write(`跳过坏行 ${bad} 条\n`)
  process.exit(0)
}

if (cmd === 'import') {
  if (!f.file) { out('要 --file in.jsonl'); process.exit(1) }
  const lines = fs.readFileSync(String(f.file), 'utf8').split('\n').filter(Boolean)
  ensureHome(home)
  const { records } = readAll(home)
  const seen = new Set(records.map((r) => `${r.at}|${String(r.text).replace(/\s+/g, '')}`))
  let add = 0, skip = 0
  const idMap = new Map()
  for (const line of lines) {
    let r
    try { r = JSON.parse(line) } catch { skip++; continue }
    if (!r || !r.text || r.kind === 'forget') { skip++; continue }
    const k = `${r.at}|${String(r.text).replace(/\s+/g, '')}`
    if (seen.has(k)) { skip++; continue }
    seen.add(k)
    const rec = remember({ text: r.text, who: r.who || 'user', source: r.source || 'import', at: r.at, kind: r.kind || 'note', redactSecrets: false, home })
    if (!rec.ok) { skip++; continue }
    if (r.id) idMap.set(String(r.id), rec.record.id)
    add++
  }
  out(`导入 ${add} 条，跳过 ${skip} 条`)
  process.exit(0)
}

if (cmd === 'stats') {
  const { records, bad } = readAll(home)
  const vis = visible(records)
  const byWho = {}
  const byKind = {}
  for (const r of vis) { byWho[r.who] = (byWho[r.who] || 0) + 1; byKind[r.kind] = (byKind[r.kind] || 0) + 1 }
  const ats = vis.map((r) => Number(r.at)).filter(Boolean)
  out(`存储：${ledgerPath(home)}`)
  out(`总条数：${records.length}（可见 ${vis.length}）${bad ? `｜坏行 ${bad}` : ''}`)
  out(`按谁：${JSON.stringify(byWho)}`)
  out(`按类型：${JSON.stringify(byKind)}`)
  if (ats.length) out(`时间：${timeOf(Math.min(...ats))} → ${timeOf(Math.max(...ats))}`)
  process.exit(0)
}

out(usage())
process.exit(1)
