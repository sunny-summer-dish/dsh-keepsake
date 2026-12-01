/**
 * embed.mjs —— 可选的本地向量后端（0.4 起）
 *
 * 默认不用；只有调用 embedTexts 才会加载 @huggingface/transformers。
 * 模型下载到 ~/.dsh-keepsake/models（或 DSH_KEEPSAKE_MODEL_CACHE），
 * 文本不出本机。官方源不通时可用 DSH_KEEPSAKE_MODEL_HOST 指镜像。
 */
import path from 'node:path'
import os from 'node:os'

let mod = null
const pipes = new Map()

function settings() {
  const cacheDir = process.env.DSH_KEEPSAKE_MODEL_CACHE || path.join(os.homedir(), '.dsh-keepsake', 'models')
  const host = process.env.DSH_KEEPSAKE_MODEL_HOST || 'https://huggingface.co'
  return { cacheDir, host }
}

async function load() {
  if (mod) return mod
  try {
    mod = await import('@huggingface/transformers')
  } catch (e) {
    throw new Error('没有装 @huggingface/transformers；语义检索是可选增强，不装就只用字面。')
  }
  const { env } = mod
  const { cacheDir, host } = settings()
  env.cacheDir = cacheDir
  env.remoteHost = host
  env.remotePathTemplate = '{model}/resolve/{revision}/'
  return mod
}

export async function embedTexts(texts, { model = 'Xenova/bge-small-zh-v1.5', dtype = 'q8' } = {}) {
  const list = (Array.isArray(texts) ? texts : [texts]).map((t) => String(t ?? ''))
  const m = await load()
  let pipe = pipes.get(model)
  if (!pipe) {
    pipe = await m.pipeline('feature-extraction', model, { dtype })
    pipes.set(model, pipe)
  }
  const out = await pipe(list, { pooling: 'mean', normalize: true })
  return { vectors: out.tolist(), dim: out.dims?.[1] ?? 0, model }
}
