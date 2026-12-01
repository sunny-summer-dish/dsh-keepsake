import { pipeline, env } from '@huggingface/transformers'

env.cacheDir = 'D:/dsh-stuff/projects/dsh-keepsake/.cache/models'
env.remoteHost = 'https://hf-mirror.com'
env.remotePathTemplate = '{model}/resolve/{revision}/'
const t0 = Date.now()
const extractor = await pipeline('feature-extraction', 'Xenova/bge-small-zh-v1.5', { dtype: 'q8' })
console.log('loaded in', Date.now() - t0, 'ms')
const t1 = Date.now()
const out = await extractor(['我对花生过敏', '咖啡只喝美式', '猫叫团子', '我不能吃的东西'], { pooling: 'mean', normalize: true })
console.log('embed in', Date.now() - t1, 'ms', 'dims', out.dims)
const arr = out.tolist()
console.log(arr.map((v) => v.slice(0, 3)))
