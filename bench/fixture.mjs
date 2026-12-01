import { remember, correct } from '../src/store.mjs'

export const at = (d, h = 12, m = 0) => new Date(2026, 10, d, h, m, 0).getTime()

export function seed(home) {
  const ids = {}
  const add = (label, text, { who = 'user', day = 20, h = 12, source = 'bench' } = {}) => {
    const r = remember({ text, who, source, at: at(day, h), home })
    ids[label] = r.record.id
  }
  add('allergy', '我对花生过敏，吃到会起疹子。', { day: 20, h: 9 })
  add('coffee', '咖啡只喝美式，不加糖不加奶。', { day: 20, h: 10 })
  add('cat', '猫叫团子，三岁，怕生。', { day: 21, h: 11 })
  add('deadline', '项目报告周五下午五点前要交。', { day: 22, h: 9 })
  add('birthday', '妈妈的生日是 12 月 14 日。', { day: 23, h: 20 })
  add('trip', '想去青岛看海，最好九月去。', { day: 24, h: 15 })
  add('book', '最近在读《置身事内》，读到第三章。', { day: 25, h: 22 })
  add('run', '跑步膝盖会疼，别超过五公里。', { day: 26, h: 8 })
  add('draw', '海那版鱼群太整齐了，要前后错开、有遮挡。', { day: 27, h: 19 })
  add('alarm', '19:30 的闹钟是改画，不是做饭。', { day: 28, h: 18 })
  add('friend', '阿岚对芒果过敏，聚餐别点芒果。', { day: 29, h: 12 })
  add('assistant', '建议：把报告拆成三部分，先写结论。', { who: 'assistant', day: 29, h: 13 })
  add('gift', '给阿岚的生日礼物还没买，她喜欢手冲咖啡。', { day: 30, h: 16 })
  add('noise', '今天天气不错。', { day: 30, h: 17 })
  add('noise2', '哈哈。', { day: 30, h: 18 })
  add('project', '报告的数据部分还差 11 月的数。', { day: 30, h: 19 })
  const fix = correct({ id: ids.run, text: '跑步膝盖疼，最多三公里，超过就停。', who: 'user', source: 'user-page', home })
  ids.runFixed = fix.record.id
  return ids
}

export const cases = [
  { q: '花生', expect: ['allergy'], cat: '字面' },
  { q: '咖啡 糖', expect: ['coffee'], cat: '字面' },
  { q: '团子', expect: ['cat'], cat: '字面' },
  { q: '周五 报告', expect: ['deadline'], cat: '字面' },
  { q: '生日 12 月', expect: ['birthday'], cat: '字面' },
  { q: '青岛', expect: ['trip'], cat: '字面' },
  { q: '置身事内', expect: ['book'], cat: '字面' },
  { q: '鱼群 遮挡', expect: ['draw'], cat: '字面' },
  { q: '19:30', expect: ['alarm'], cat: '字面' },
  { q: '芒果', expect: ['friend'], cat: '字面' },
  { q: '三公里', expect: ['runFixed'], cat: '改口' },
  { q: '膝盖', expect: ['run', 'runFixed'], cat: '改口' },
  { q: '我要交的东西', expect: ['deadline', 'project'], cat: '换说法' },
  { q: '我不能吃的东西', expect: ['allergy'], cat: '换说法' },
  { q: '宠物', expect: ['cat'], cat: '换说法' },
  { q: '出门旅行', expect: ['trip'], cat: '换说法' },
  { q: '给朋友的礼物', expect: ['gift'], cat: '换说法' },
  { q: '报告 拆成三部分', expect: ['assistant'], cat: '按人' },
  { q: '量子纠缠', expect: [], cat: '无命中' },
  { q: '阿岚 过敏', expect: ['friend'], cat: '按人' },
  { q: '芒果', expect: ['friend'], cat: '精度' },
  { q: '咖啡', expect: ['coffee'], cat: '精度' },
  { q: '猫', expect: ['cat'], cat: '精度' },
  { q: '毛孩子', expect: ['cat'], cat: '留出' },
  { q: '远行', expect: ['trip'], cat: '留出' },
  { q: '伴手礼', expect: ['gift'], cat: '留出' },
  { q: '交付物', expect: ['deadline', 'project'], cat: '留出' },
  { q: '吃不了的东西', expect: ['allergy'], cat: '留出' },
]
