import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { remember } from '../src/store.mjs'
import { searchHybrid } from '../src/semantic.mjs'

let fails = 0
const ok = (c, l, e = '') => { console.log((c ? 'PASS ' : 'FAIL ') + l + (e ? '  — ' + e : '')); if (!c) fails++ }

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-keepsake-sem-'))
remember({ text: '我对花生过敏，吃到会起疹子。', who: 'user', at: 1, home })
remember({ text: '咖啡只喝美式，不加糖。', who: 'user', at: 2, home })
remember({ text: '猫叫团子。', who: 'user', at: 3, home })

// 假的 embedder：按关键词给一维信号，不下载模型
const vecFor = (t) => {
  const s = String(t)
  return [s.includes('花生') || s.includes('吃') ? 1 : 0, s.includes('咖啡') ? 1 : 0, 0.05]
}
let docCalls = 0
const embedder = async (texts) => {
  const list = Array.isArray(texts) ? texts : [texts]
  if (list.length > 1 && list.some((t) => String(t).includes('花生') || String(t).includes('咖啡'))) docCalls++
  return { vectors: list.map(vecFor), dim: 3, model: 'mock' }
}

{
  const r = await searchHybrid({ home, query: '吃不了的东西', embedder, model: 'mock' })
  ok(r.mode === 'hybrid', '走 hybrid')
  ok(r.shown.length && r.shown[0].text.includes('花生'), '换说法命中过敏', r.shown[0]?.text)
  ok(fs.existsSync(path.join(home, 'vectors-mock.json')), '向量侧车已写')
}
{
  const before = docCalls
  const r = await searchHybrid({ home, query: '花生', embedder, model: 'mock' })
  ok(r.shown[0].text.includes('花生'), '第二次仍能查')
  ok(docCalls === before, '文档向量命中缓存，不重复算')
}
{
  const r = await searchHybrid({ home, query: '量子纠缠', embedder, model: 'mock' })
  ok(r.shown.length === 0, '没有相关就不给', String(r.shown.length))
}
{
  let threw = false
  try { await searchHybrid({ home, query: '花生', embedder: async () => { throw new Error('模型没装') }, model: 'bad' }) } catch { threw = true }
  ok(threw, 'embedder 失败会抛错，交给调用方回退')
}

fs.rmSync(home, { recursive: true, force: true })
console.log(fails ? 'FAILED ' + fails : 'OK：全部通过')
process.exit(fails ? 1 : 0)
