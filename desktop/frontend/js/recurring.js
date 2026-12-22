/* 简记 · Windows 前端：周期记账（列表 / 新建 / 编辑 / 启停 / 删除 / 到期物化）
 * 依赖 app.js 暴露的 window.App；纯规则校验与物化口径走 shared/core.js。
 * 无运行时第三方依赖；风格跟随 app.js：无分号、两空格。
 */
(function () {
  'use strict'

  const App = window.App
  const store = App.store
  const M = App.M
  const D = App.D
  const C = App.C
  const Core = App.Core

  const form = {
    id: '', type: 'expense', accountId: 'food', amount: '', note: '',
    dayOfMonth: 1, startMonth: '', endMonth: '', enabled: true
  }

  function renderRecurring() {
    const rules = store.listRecurring().filter(function (r) { return !r.isDeleted })
    const box = App.$('rc-list')
    if (!rules.length) {
      box.innerHTML = '<div class="empty"><div class="empty-txt">还没有周期规则</div>' +
        '<div class="empty-txt">比如每月 5 号记一笔房租，到点自动生成</div></div>'
      return
    }
    box.innerHTML = rules.map(function (r) {
      const c = C.getCat(r.accountId)
      const period = r.startMonth + (r.endMonth ? ' ~ ' + r.endMonth : ' 起')
      const amt = (r.type === 'income' ? '+' : '-') + '¥' + M.fmt(M.toYuan(r.amountInCents))
      return '<div class="rc-row" data-id="' + App.esc(r._id) + '">' +
        '<div class="rc-ico">' + App.iconImg(r.accountId) + '</div>' +
        '<div class="rc-mid">' +
        '<div class="rc-name">' + App.esc(c.name) + '</div>' +
        '<div class="rc-sub">' + App.esc(period) + ' · 每月 ' + r.dayOfMonth + ' 号' +
        (r.note ? ' · ' + App.esc(r.note) : '') + '</div>' +
        '</div>' +
        '<span class="rc-amt num ' + (r.type === 'income' ? 'income' : '') + '">' + App.esc(amt) + '</span>' +
        '<label class="switch rc-switch">' +
        '<input type="checkbox" data-toggle="' + App.esc(r._id) + '" ' + (r.enabled ? 'checked' : '') + ' />' +
        '<span class="switch-track"></span></label>' +
        '<button class="rc-del" data-del="' + App.esc(r._id) + '" title="删除" aria-label="删除">✕</button>' +
        '</div>'
    }).join('')

    box.querySelectorAll('[data-toggle]').forEach(function (el) {
      el.onchange = function () { toggleRule(el.dataset.toggle, el.checked) }
    })
    box.querySelectorAll('[data-del]').forEach(function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation()
        removeRule(btn.dataset.del)
      }
    })
    box.querySelectorAll('.rc-row').forEach(function (row) {
      row.onclick = function (e) {
        if (e.target.closest('[data-toggle]') || e.target.closest('[data-del]')) return
        openSheet(store.listRecurring().filter(function (x) { return x._id === row.dataset.id })[0])
      }
    })
  }

  function renderCats() {
    const cats = C.catsOf(form.type)
    if (!cats.some(function (c) { return c.key === form.accountId })) form.accountId = cats[0].key
    App.$('rc-cats').innerHTML = cats.map(function (c) {
      return '<button class="cat ' + (form.accountId === c.key ? 'on' : '') + '" data-k="' + c.key + '">' +
        '<span class="c-ico">' + App.iconImg(c.key) + '</span><span class="c-name">' + App.esc(c.name) + '</span></button>'
    }).join('')
    App.$('rc-cats').querySelectorAll('.cat').forEach(function (b) {
      b.onclick = function () { form.accountId = b.dataset.k; renderCats() }
    })
  }

  function openSheet(rule) {
    if (rule) {
      form.id = rule._id
      form.type = rule.type
      form.accountId = rule.accountId
      form.amount = String(M.toYuan(rule.amountInCents))
      form.note = rule.note || ''
      form.dayOfMonth = rule.dayOfMonth
      form.startMonth = rule.startMonth
      form.endMonth = rule.endMonth || ''
      form.enabled = rule.enabled !== false
      App.$('rc-title').textContent = '编辑周期规则'
      App.$('rc-del').hidden = false
    } else {
      const now = D.thisMonth()
      form.id = ''
      form.type = 'expense'
      form.accountId = C.catsOf('expense')[0].key
      form.amount = ''
      form.note = ''
      form.dayOfMonth = 1
      form.startMonth = now
      form.endMonth = ''
      form.enabled = true
      App.$('rc-title').textContent = '新建周期规则'
      App.$('rc-del').hidden = true
    }
    App.$('rc-amt').value = form.amount
    App.$('rc-note').value = form.note
    App.$('rc-day').value = form.dayOfMonth
    App.$('rc-start').value = form.startMonth
    App.$('rc-end').value = form.endMonth
    App.$('rc-endclear').hidden = !form.endMonth
    App.$('rc-typeseg').querySelectorAll('.type-seg-i').forEach(function (b) {
      b.classList.toggle('on', b.dataset.t === form.type)
    })
    renderCats()
    App.$('rc-sheet').hidden = false
    App.$('rc-mask').classList.add('show')
    requestAnimationFrame(function () { App.$('rc-sheet').classList.add('show') })
  }

  function closeSheet() {
    App.$('rc-sheet').classList.remove('show')
    App.$('rc-mask').classList.remove('show')
    setTimeout(function () { App.$('rc-sheet').hidden = true }, 300)
  }

  async function submitSheet() {
    const amount = M.parse(App.$('rc-amt').value)
    const day = Number(App.$('rc-day').value)
    const startMonth = App.$('rc-start').value
    const endMonth = App.$('rc-end').value || null
    const candidate = {
      _id: form.id || undefined,
      type: form.type,
      accountId: form.accountId,
      amountInCents: M.toCents(amount),
      note: App.$('rc-note').value,
      dayOfMonth: Number.isInteger(day) ? day : 1,
      startMonth: startMonth,
      endMonth: endMonth,
      enabled: form.enabled
    }
    const check = Core.validateRecurringRule(candidate)
    if (!check.valid) { App.toast(check.errors[0]); return }
    const saved = await store.saveRecurring(candidate)
    if (!saved) { App.toast('保存失败，空间可能已满'); return }
    const created = await store.materializeDueRecords()
    closeSheet()
    renderRecurring()
    App.toast(created > 0 ? '已保存，自动生成 ' + created + ' 笔周期账单' : '规则已保存')
  }

  async function toggleRule(id, enabled) {
    const ok = await store.toggleRecurring(id, enabled)
    if (!ok) { App.toast('保存失败，空间可能已满'); return }
    renderRecurring()
  }

  async function removeRule(id) {
    const rule = store.listRecurring().filter(function (x) { return x._id === id })[0]
    if (!rule) return
    const ok = await App.askConfirm('删掉这个规则？', '已生成的账单不会被删，只是以后不再自动记。',
      { okText: '删除', cancelText: '留着', danger: true })
    if (!ok) return
    await store.deleteRecurring(id)
    App.toast('已删除')
    renderRecurring()
  }

  function init() {
    App.$('rc-add').onclick = function () { openSheet(null) }
    App.$('rc-cancel').onclick = closeSheet
    App.$('rc-mask').onclick = closeSheet
    App.$('rc-save').onclick = submitSheet
    App.$('rc-typeseg').querySelectorAll('.type-seg-i').forEach(function (b) {
      b.onclick = function () {
        form.type = b.dataset.t
        renderCats()
      }
    })
    App.$('rc-end').oninput = function () { App.$('rc-endclear').hidden = !App.$('rc-end').value }
    App.$('rc-endclear').onclick = function () {
      App.$('rc-end').value = ''
      App.$('rc-endclear').hidden = true
    }
    App.$('rc-del').onclick = function () { removeRule(form.id) }
  }

  window.Recurring = {
    renderRecurring: renderRecurring,
    openSheet: openSheet,
    materialize: function () { return store.materializeDueRecords() }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()
