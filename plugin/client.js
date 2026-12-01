/**
 * dsh-keepsake · 浏览器半边（0.2）
 *
 * 两个侧栏入口：
 *   留念 · AI     只读（AI 的浏览面）
 *   留念 · 我的   搜索 / 删除 / 导出 / 设置
 */
window.__ModuleLoader__.load({
  id: 'dsh-keepsake',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const style = {
      page: { padding: 24, maxWidth: 860, margin: '0 auto', color: 'var(--dsh-text, #e6edf3)' },
      head: { display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 12 },
      title: { fontSize: 20, fontWeight: 600 },
      sub: { fontSize: 12, opacity: .6 },
      bar: { display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
      input: { font: 'inherit', fontSize: 13, padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(128,128,128,.35)', background: 'transparent', color: 'inherit' },
      btn: { font: 'inherit', fontSize: 12, padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(128,128,128,.4)', background: 'transparent', color: 'inherit', cursor: 'pointer' },
      row: { border: '1px solid rgba(128,128,128,.22)', borderRadius: 10, padding: '10px 12px', marginBottom: 8 },
      list: { maxHeight: '62vh', overflowY: 'auto', paddingRight: 6 },
      textarea: { width: '100%', minHeight: 64, font: 'inherit', fontSize: 13, padding: 8, borderRadius: 8, border: '1px solid rgba(128,128,128,.35)', background: 'transparent', color: 'inherit', marginTop: 6 },
      meta: { fontSize: 11, opacity: .6, marginBottom: 4 },
      text: { fontSize: 14, whiteSpace: 'pre-wrap' },
      danger: { color: '#e06c75', borderColor: 'rgba(224,108,117,.5)' },
    }

    function useList(kind) {
      const [items, setItems] = React.useState([])
      const [q, setQ] = React.useState('')
      const [day, setDay] = React.useState('')
      const load = React.useCallback(async () => {
        const u = `/memory/${kind}/api/list?q=${encodeURIComponent(q)}&day=${encodeURIComponent(day)}&limit=100`
        try { const r = await fetch(u); const j = await r.json(); setItems(j.items || []) } catch { setItems([]) }
      }, [kind, q, day])
      React.useEffect(() => { load() }, [load])
      return { items, q, setQ, day, setDay, load }
    }

    function AiPage() {
      const { items, q, setQ, day, setDay } = useList('ai')
      return h('div', { style: style.page },
        h('div', { style: style.head }, h('div', { style: style.title }, '留念 · AI'), h('div', { style: style.sub }, '只读；记录和改口由工具写')),
        h('div', { style: style.bar },
          h('input', { style: style.input, placeholder: '找词', value: q, onChange: (e) => setQ(e.target.value) }),
          h('input', { style: style.input, placeholder: 'YYYY-MM-DD', value: day, onChange: (e) => setDay(e.target.value) })),
        items.length ? items.map((it) => h('div', { key: it.id, style: style.row },
          h('div', { style: style.meta }, `${new Date(it.at).toLocaleString('zh-CN', { hour12: false })}｜${it.id}｜${it.who}｜${it.source}${it.kind === 'correction' ? '｜改口→' + (it.refs || []).join(',') : ''}`),
          h('div', { style: style.text }, it.text))) : h('div', { style: style.sub }, '还没有。'))
    }

    function UserPage() {
      const { items, q, setQ, day, setDay, load } = useList('user')
      const [settings, setSettings] = React.useState(null)
      React.useEffect(() => { fetch('/memory/user/api/settings').then((r) => r.json()).then((j) => setSettings(j.settings)).catch(() => {}) }, [])
      const [confirmId, setConfirmId] = React.useState('')
      const [edit, setEdit] = React.useState(null)
      const doForget = async (id) => {
        await fetch('/memory/user/api/forget', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })
        setConfirmId('')
        load()
      }
      const saveFix = async () => {
        if (!edit?.text?.trim()) { window.alert('更正内容不能空。'); return }
        const r = await fetch('/memory/user/api/correct', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: edit.id, text: edit.text }) })
        let j = null
        try { j = await r.json() } catch {}
        if (!r.ok || !j?.ok) { window.alert(j?.error || ('没改成（HTTP ' + r.status + '）')); return }
        setEdit(null)
        load()
      }
      const setS = async (patch) => {
        const r = await fetch('/memory/user/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) })
        const j = await r.json(); if (j.ok) setSettings(j.settings)
      }
      return h('div', { style: style.page },
        h('div', { style: style.head }, h('div', { style: style.title }, '留念 · 我的'), h('div', { style: style.sub }, '导出 / 删除 / 设置')),
        h('div', { style: style.bar },
          h('input', { style: style.input, placeholder: '找词', value: q, onChange: (e) => setQ(e.target.value) }),
          h('input', { style: style.input, placeholder: 'YYYY-MM-DD', value: day, onChange: (e) => setDay(e.target.value) }),
          h('a', { style: style.btn, href: '/memory/user/api/export' }, '导出 JSONL')),
        settings ? h('div', { style: { ...style.bar, fontSize: 12, opacity: .85, flexDirection: 'column', alignItems: 'flex-start' } },
          h('label', null, h('input', { type: 'checkbox', checked: settings.redact !== false, onChange: (e) => setS({ redact: e.target.checked }) }), ' 自动打码'),
          h('label', null, h('input', { type: 'checkbox', checked: settings.allowUserCorrect === true, onChange: (e) => setS({ allowUserCorrect: e.target.checked }) }), ' 允许我更正 AI 的记忆（默认关闭；AI 查询时会看到当前状态）'),
          h('label', null, h('input', { type: 'checkbox', checked: settings.semantic === true, onChange: (e) => setS({ semantic: e.target.checked }) }), ' 语义检索（可选；首次下模型约 23MB；失败自动退回字面）'),
          h('label', null, h('input', { type: 'checkbox', checked: settings.autoCapture === true, onChange: (e) => setS({ autoCapture: e.target.checked }) }), ' 自动收（默认关）'),
          h('label', null, h('input', { type: 'checkbox', checked: settings.captureAssistant === true, onChange: (e) => setS({ captureAssistant: e.target.checked }) }), ' 也收助手的话（默认关）'),
          h('label', null, '模式 ',
            h('select', { style: { ...style.input, color: '#000', background: '#fff' }, value: settings.mode || 'auto', onChange: (e) => setS({ mode: e.target.value }) },
              h('option', { value: 'auto' }, '自动'),
              h('option', { value: 'page' }, '翻页型'),
              h('option', { value: 'compact' }, '压缩型')))) : null,
        items.length ? h('div', { style: style.list }, items.map((it) => h('div', { key: it.id, style: style.row },
          h('div', { style: style.meta }, `${new Date(it.at).toLocaleString('zh-CN', { hour12: false })}｜${it.id}｜${it.who}｜${it.source}${it.kind === 'correction' ? '｜改口→' + (it.refs || []).join(',') : ''}`),
          h('div', { style: style.text }, it.text),
          h('div', { style: { ...style.bar, marginTop: 6, marginBottom: 0 } },
            h('button', { style: style.btn, onClick: () => { setEdit({ id: it.id, text: '' }); setConfirmId('') } }, '更正'),
            h('button', { style: { ...style.btn, ...style.danger }, onClick: () => { setConfirmId(it.id); setEdit(null) } }, '忘掉')),
          confirmId === it.id ? h('div', { style: { ...style.bar, marginTop: 6, marginBottom: 0 } },
            h('span', { style: style.sub }, '确认忘掉？原文仍在账里，可导出。'),
            h('button', { style: { ...style.btn, ...style.danger }, onClick: () => doForget(it.id) }, '确认'),
            h('button', { style: style.btn, onClick: () => setConfirmId('') }, '取消')) : null,
          edit?.id === it.id ? h('div', null,
            h('textarea', { style: style.textarea, value: edit.text, placeholder: '更正成什么？会写成新条指回 ' + it.id + '，原文不覆盖。', onChange: (e) => setEdit({ ...edit, text: e.target.value }) }),
            h('div', { style: { ...style.bar, marginTop: 6, marginBottom: 0 } },
              h('button', { style: style.btn, onClick: saveFix }, '保存更正'),
              h('button', { style: style.btn, onClick: () => setEdit(null) }, '取消'))) : null
        ))) : h('div', { style: style.sub }, '还没有。'))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'memory-ai', order: 40, label: () => '留念 · AI' }, () => h('span', null, '🧠')))
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'memory-user', order: 41, label: () => '留念 · 我的' }, () => h('span', null, '🗂')))
        ctx.slots.inject('main', () => {
          ctx.slots.register({ name: 'main', key: 'memory-ai' }, AiPage)
          ctx.slots.register({ name: 'main', key: 'memory-user' }, UserPage)
        })
      },
    }
  },
})
