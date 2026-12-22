/* 简记 · Windows 前端：明细账单 / 分类管理 / 回收站 / CSV 导出 / 提醒设置
 * 依赖 app.js 暴露的 window.App（store、M、D、C、toast、askConfirm 等）。
 * 无运行时第三方依赖；风格跟随 app.js：无分号、两空格。
 */
(function () {
  'use strict'

  const App = window.App
  const store = App.store
  const M = App.M
  const D = App.D
  const C = App.C

  const EMOJIS = ['🍜', '🥬', '🧸', '🧴', '👗', '🏠', '🧧', '🚗', '💊', '🎬', '📚', '📦', '💰', '🎁', '📈', '📥']

  const lg = { ym: D.thisMonth(), keyword: '', type: 'all', min: '', max: '', sort: 'date-desc' }
  const catEdit = { mode: 'add', type: 'expense', parentId: null, id: '', emoji: '📦' }

  /* ================= 明细账单 ================= */

  function matchKeyword(r, kw) {
    if (!kw) return true
    const c = C.getCat(r.cat)
    const hay = [r.note, c.name, r.cat, (r.tags || []).join(' ')].join(' ').toLowerCase()
    return hay.indexOf(kw) >= 0
  }

  function filterRecords(records, state) {
    const kw = String(state.keyword || '').trim().toLowerCase()
    let list = records.filter(function (r) {
      if (state.type !== 'all' && r.type !== state.type) return false
      if (!matchKeyword(r, kw)) return false
      const min = M.parse(state.min)
      const max = M.parse(state.max)
      if (min > 0 && r.amount < min) return false
      if (max > 0 && r.amount > max) return false
      return true
    })
    list.sort(function (a, b) {
      if (state.sort === 'date-asc') return a.date < b.date ? -1 : a.date > b.date ? 1 : b.ts - a.ts
      if (state.sort === 'amount-desc') return M.toCents(b.amount) - M.toCents(a.amount)
      if (state.sort === 'amount-asc') return M.toCents(a.amount) - M.toCents(b.amount)
      return b.ts - a.ts
    })
    return list
  }

  function renderLedger() {
    const ym = lg.ym
    App.$('lg-monthlabel').textContent = D.monthLabel(ym)
    App.$('lg-prev').onclick = function () { lg.ym = D.shiftMonth(ym, -1); renderLedger() }
    App.$('lg-next').onclick = function () {
      if (ym < D.thisMonth()) { lg.ym = D.shiftMonth(ym, 1); renderLedger() }
    }

    const all = store.getRecords(ym)
    const list = filterRecords(all, lg)

    const exp = list.filter(function (r) { return r.type === 'expense' })
      .reduce(function (s, r) { return s + M.toCents(r.amount) }, 0)
    const inc = list.filter(function (r) { return r.type === 'income' })
      .reduce(function (s, r) { return s + M.toCents(r.amount) }, 0)
    App.$('lg-summary').innerHTML =
      '命中 <span class="num bold">' + list.length + '</span> 笔' +
      ' · 支出 <span class="num expense">¥' + App.esc(M.fmt(M.toYuan(exp))) + '</span>' +
      ' · 收入 <span class="num income">¥' + App.esc(M.fmt(M.toYuan(inc))) + '</span>'

    const kwInput = App.$('lg-keyword')
    if (kwInput.value !== lg.keyword) kwInput.value = lg.keyword
    kwInput.oninput = function () { lg.keyword = kwInput.value; renderList() }

    App.$('lg-type').querySelectorAll('.seg-a').forEach(function (b) {
      b.classList.toggle('on', b.dataset.t === lg.type)
      b.onclick = function () { lg.type = b.dataset.t; renderLedger() }
    })

    const sortSel = App.$('lg-sort')
    if (sortSel.value !== lg.sort) sortSel.value = lg.sort
    sortSel.onchange = function () { lg.sort = sortSel.value; renderList() }

    const minIn = App.$('lg-min')
    const maxIn = App.$('lg-max')
    if (minIn.value !== lg.min) minIn.value = lg.min
    if (maxIn.value !== lg.max) maxIn.value = lg.max
    minIn.oninput = function () { lg.min = minIn.value; renderList() }
    maxIn.oninput = function () { lg.max = maxIn.value; renderList() }

    renderList()
  }

  function renderList() {
    const ym = lg.ym
    const list = filterRecords(store.getRecords(ym), lg)
    const groups = {}
    list.forEach(function (r) {
      if (!groups[r.date]) groups[r.date] = []
      groups[r.date].push(r)
    })
    const dates = Object.keys(groups).sort(function (a, b) { return a < b ? 1 : -1 })

    if (!dates.length) {
      App.$('lg-list').innerHTML = '<div class="empty"><div class="empty-txt">这个月没有匹配的记录</div></div>'
      return
    }

    App.$('lg-list').innerHTML = dates.map(function (date) {
      const rows = groups[date]
      const dayExp = rows.filter(function (r) { return r.type === 'expense' })
        .reduce(function (s, r) { return s + M.toCents(r.amount) }, 0)
      const dayInc = rows.filter(function (r) { return r.type === 'income' })
        .reduce(function (s, r) { return s + M.toCents(r.amount) }, 0)
      const rowsHtml = rows.map(function (r) {
        const c = C.getCat(r.cat)
        const tags = (r.tags || []).length ? '<span class="rec-tags">' + r.tags.map(App.esc).join(' · ') + '</span>' : ''
        return '<div class="rec lg-rec" data-id="' + App.esc(r.id) + '" data-ym="' + App.esc(ym) + '">' +
          '<div class="rec-ico">' + App.iconImg(r.cat) + '</div>' +
          '<div class="rec-mid"><div class="rec-note">' + App.esc(r.note || c.name) + '</div>' +
          '<div class="rec-sub">' + App.esc(c.name) + tags + '</div></div>' +
          '<span class="rec-amt num ' + (r.type === 'income' ? 'income' : '') + '">' +
          (r.type === 'income' ? '+' : '-') + '¥' + App.esc(M.fmt(r.amount)) + '</span>' +
          '<button class="rec-del" data-del="1" title="删除" aria-label="删除">' +
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6"/></svg>' +
          '</button></div>'
      }).join('')
      return '<div class="lg-day"><div class="lg-day-head">' +
        '<span class="lg-day-date">' + App.esc(date) + '</span>' +
        '<span class="lg-day-sum">支出 ¥' + App.esc(M.fmt(M.toYuan(dayExp))) +
        (dayInc > 0 ? ' · 收入 ¥' + App.esc(M.fmt(M.toYuan(dayInc))) : '') + '</span>' +
        '</div>' + rowsHtml + '</div>'
    }).join('')

    App.$('lg-list').querySelectorAll('.lg-rec').forEach(function (row) {
      row.onclick = function (e) {
        if (e.target.closest('[data-del]')) return
        App.openAddEdit(row.dataset.ym, row.dataset.id)
      }
    })
    App.$('lg-list').querySelectorAll('[data-del]').forEach(function (btn) {
      btn.onclick = function () {
        const row = btn.closest('.lg-rec')
        App.delRecordFlow(row.dataset.ym, row.dataset.id)
      }
    })
  }

  /* ================= 分类管理 ================= */

  function renderCats() {
    const accounts = store.listAccounts()
    renderCatGroup('expense', accounts)
    renderCatGroup('income', accounts)
    App.$('cat-add-expense').onclick = function () { openCatEdit('add', 'expense', null, null) }
    App.$('cat-add-income').onclick = function () { openCatEdit('add', 'income', null, null) }
  }

  function renderCatGroup(type, accounts) {
    const root = accounts.filter(function (a) { return a.type === type && !a.parentId && !a.isDeleted })
    const box = App.$('cat-list-' + type)
    if (!root.length) {
      box.innerHTML = '<div class="empty"><div class="empty-txt">还没有自定义分类</div></div>'
      return
    }
    box.innerHTML = root.map(function (a) {
      const children = accounts.filter(function (x) { return x.parentId === a._id && !x.isDeleted })
      const lock = a.builtIn
      const childHtml = children.map(function (c) {
        return '<div class="cat-row child" data-id="' + App.esc(c._id) + '">' +
          '<span class="cat-ico">' + App.esc(c.icon) + '</span>' +
          '<span class="cat-name">' + App.esc(c.name) + '</span>' +
          (c.builtIn ? '<span class="cat-lock">预设</span>' : '<span class="cat-ops"><button data-op="edit">改</button><button data-op="del" class="danger">删</button></span>') +
          '</div>'
      }).join('')
      return '<div class="cat-row" data-id="' + App.esc(a._id) + '">' +
        '<span class="cat-ico">' + App.esc(a.icon) + '</span>' +
        '<span class="cat-name">' + App.esc(a.name) + '</span>' +
        (lock ? '<span class="cat-lock">预设</span>' : '<span class="cat-ops"><button data-op="edit">改</button><button data-op="del" class="danger">删</button></span>') +
        '</div>' + childHtml
    }).join('')

    box.querySelectorAll('.cat-row').forEach(function (row) {
      const id = row.dataset.id
      const acct = accounts.filter(function (x) { return x._id === id })[0]
      row.querySelectorAll('[data-op]').forEach(function (btn) {
        btn.onclick = function () {
          if (btn.dataset.op === 'edit') openCatEdit('edit', acct.type, acct.parentId, acct)
          else if (btn.dataset.op === 'del') deleteCat(acct)
        }
      })
    })
  }

  function openCatEdit(mode, type, parentId, acct) {
    catEdit.mode = mode
    catEdit.type = type
    catEdit.parentId = parentId
    catEdit.id = acct ? acct._id : ''
    catEdit.emoji = acct ? acct.icon : '📦'
    App.$('cat-edit-title').textContent = mode === 'add' ? '新建分类' : '编辑分类'
    App.$('cat-edit-name').value = acct ? acct.name : ''
    App.$('cat-edit-del').hidden = mode !== 'edit' || acct.builtIn
    renderCatEmoji()
    App.$('cat-sheet').hidden = false
    App.$('gl-mask').classList.add('show')
    requestAnimationFrame(function () { App.$('cat-sheet').classList.add('show') })
    setTimeout(function () { App.$('cat-edit-name').focus() }, 300)
  }

  function renderCatEmoji() {
    App.$('cat-edit-emoji').innerHTML = EMOJIS.map(function (e) {
      return '<button type="button" class="cat-emoji' + (e === catEdit.emoji ? ' on' : '') + '" data-e="' + e + '">' + e + '</button>'
    }).join('')
    App.$('cat-edit-emoji').querySelectorAll('.cat-emoji').forEach(function (b) {
      b.onclick = function () { catEdit.emoji = b.dataset.e; renderCatEmoji() }
    })
  }

  async function saveCatEdit() {
    const name = String(App.$('cat-edit-name').value || '').trim()
    if (!name) { App.toast('分类名不能为空'); return }
    const payload = {
      _id: catEdit.id, name: name, type: catEdit.type,
      icon: catEdit.emoji, parentId: catEdit.parentId,
      builtIn: false, sortOrder: 0, isDeleted: false
    }
    const saved = await store.saveAccount(payload)
    if (!saved) { App.toast('保存失败，空间可能已满'); return }
    closeCatEdit()
    App.toast('已保存')
    renderCats()
  }

  async function deleteCat(acct) {
    if (acct.builtIn) { App.toast('预设分类不能删除'); return }
    const ok = await App.askConfirm('删掉分类「' + acct.name + '」？', '已记的账不会被删，只会失去这个分类标记。',
      { okText: '删除', cancelText: '留着', danger: true })
    if (!ok) return
    await store.deleteAccount(acct._id)
    App.toast('已删除')
    renderCats()
  }

  function closeCatEdit() {
    App.$('cat-sheet').classList.remove('show')
    App.$('gl-mask').classList.remove('show')
    setTimeout(function () { App.$('cat-sheet').hidden = true }, 300)
  }

  /* ================= 回收站 ================= */

  function renderTrash() {
    const trashed = store.listTrashed()
    App.$('me-trashtext').textContent = trashed.length ? trashed.length + ' 笔已删' : '空'
    const box = App.$('trash-list')
    if (!trashed.length) {
      box.innerHTML = '<div class="empty"><div class="empty-txt">回收站是空的</div></div>'
      return
    }
    box.innerHTML = trashed.map(function (r) {
      const c = C.getCat(r.cat)
      return '<div class="rec lg-rec" data-id="' + App.esc(r.id) + '">' +
        '<div class="rec-ico">' + App.iconImg(r.cat) + '</div>' +
        '<div class="rec-mid"><div class="rec-note">' + App.esc(r.note || c.name) + '</div>' +
        '<div class="rec-sub">' + App.esc(r.date) + ' · ' + App.esc(c.name) + '</div></div>' +
        '<span class="rec-amt num ' + (r.type === 'income' ? 'income' : '') + '">' +
        (r.type === 'income' ? '+' : '-') + '¥' + App.esc(M.fmt(r.amount)) + '</span>' +
        '<button class="trash-restore" data-restore="1">恢复</button></div>'
    }).join('')
    box.querySelectorAll('[data-restore]').forEach(function (btn) {
      btn.onclick = async function () {
        const row = btn.closest('.lg-rec')
        await store.restoreRecord(row.dataset.id)
        App.toast('已恢复')
        renderTrash()
      }
    })
    App.$('trash-clear').onclick = async function () {
      const ok = await App.askConfirm('清空回收站？', '删掉的记录会彻底移除，无法恢复。',
        { okText: '清空', cancelText: '留着', danger: true })
      if (!ok) return
      await store.purgeTrash()
      App.toast('已清空')
      renderTrash()
    }
  }

  /* ================= CSV 导出 ================= */

  function csvCell(v) {
    const s = String(v == null ? '' : v)
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"'
    return s
  }

  function exportCSV() {
    const keys = store.getMonthKeys()
    const rows = []
    keys.forEach(function (ym) {
      store.getRecords(ym).forEach(function (r) {
        const c = C.getCat(r.cat)
        rows.push([
          r.date,
          r.type === 'income' ? '收入' : '支出',
          c.name,
          M.fmt(r.amount),
          r.note
        ])
      })
    })
    rows.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0 })
    const head = ['日期', '类型', '分类', '金额', '备注']
    const lines = [head.map(csvCell).join(',')].concat(rows.map(function (r) { return r.map(csvCell).join(',') }))
    const text = '﻿' + lines.join('\r\n')
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const stamp = D.today().replace(/-/g, '')
    a.href = url
    a.download = '简记明细-' + stamp + '.csv'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(function () { URL.revokeObjectURL(url) }, 500)
    App.toast('已导出 ' + rows.length + ' 笔')
  }

  /* ================= 提醒设置 ================= */

  function bindRemind() {
    const remind = store.getRemindSettings()
    App.$('set-remindon').checked = remind.enabled
    App.$('set-remindtime').value = remind.time
    App.$('remind-timecell').hidden = !remind.enabled
    App.$('set-remindtext').textContent = remind.enabled ? remind.time : '关闭'

    App.$('set-remindon').onchange = async function () {
      const enabled = App.$('set-remindon').checked
      await store.saveRemindSettings({ enabled: enabled, time: App.$('set-remindtime').value })
      App.$('remind-timecell').hidden = !enabled
      App.$('set-remindtext').textContent = enabled ? App.$('set-remindtime').value : '关闭'
      if (!enabled) App.toast('提醒已关闭')
    }
    App.$('set-remindtime').onchange = async function () {
      const time = App.$('set-remindtime').value || '21:00'
      await store.saveRemindSettings({ enabled: App.$('set-remindon').checked, time: time })
      App.$('set-remindtext').textContent = App.$('set-remindon').checked ? time : '关闭'
    }
  }

  /* ================= 账单导入 ================= */

  const impState = { rows: [], sourceLabel: '' }

  function buildImportCtx() {
    const existingTxnIds = new Set()
    const existingBuckets = new Map()
    store.getAllRecords().forEach(function (r) {
      const key = JJImport.bucketKey({
        date: r.date,
        amountCentsOriginal: M.toCents(r.amount),
        merchant: r.note,
        categoryId: r.cat
      })
      existingBuckets.set(key, (existingBuckets.get(key) || 0) + 1)
    })
    return { existingTxnIds: existingTxnIds, existingBuckets: existingBuckets }
  }

  function failText(code) {
    const map = {
      HEADER_UNRECOGNIZED: '没能识别表头，支持微信标准 11 列、灵活模板与支付宝账单',
      PARSE_ABORTED: '账单内容解析失败',
      EXCEL_PARSE_FAILED: '表格解析失败，文件可能损坏或不是有效的 xlsx/xls',
      PDF_PARSE_FAILED: 'PDF 解析失败',
      PDF_HEADER_UNRECOGNIZED: 'PDF 不是可识别的微信交易明细证明',
      FILE_TOO_LARGE: '文件超过 8MB',
      NO_FILE: '文件为空',
      UNSUPPORTED_FILE_TYPE: '文件类型不支持',
      UNSUPPORTED_ZIP: '压缩包不支持，请使用 csv/xlsx/xls/pdf'
    }
    return map[code] || '账单未能识别'
  }

  function renderImpRows(rows) {
    App.$('imp-rows').innerHTML = rows.map(function (c) {
      const cat = C.getCat(c.categoryId)
      const dir = c.direction === 'income' ? '收入' : '支出'
      const amt = (c.direction === 'income' ? '+' : '-') + M.fmt(M.toYuan(c.amountInCents))
      return '<div class="imp-row">' +
        '<span class="ir-date">' + App.esc(c.date) + '</span>' +
        '<span class="ir-dir ' + (c.direction === 'income' ? 'in' : 'out') + '">' + dir + '</span>' +
        '<span class="ir-cat">' + App.esc(cat.name) + '</span>' +
        '<span class="ir-merchant">' + App.esc(c.merchant) + '</span>' +
        '<span class="ir-amt">' + App.esc(amt) + '</span>' +
      '</div>'
    }).join('')
  }

  async function handleImportFile(file) {
    if (!file) return
    const JJ = window.JJImport
    if (!JJ) { App.toast('解析器未就绪'); return }
    let out
    try {
      const buf = await file.arrayBuffer()
      const bytes = new Uint8Array(buf)
      const ext = JJ.getBillFileExtension(file.name)
      if (ext === 'csv') {
        out = JJ.previewCsvText(JJ.decodeCsvBytes(bytes), buildImportCtx(), false)
      } else {
        out = JJ.previewBillBytes(file.name, bytes, buildImportCtx())
      }
    } catch (e) {
      App.$('imp-ok').hidden = true
      App.$('imp-summary').textContent = failText('PARSE_ABORTED')
      App.$('imp-rows').innerHTML = ''
      App.$('imp-sheet').hidden = false
      return
    }
    if (!out.ok) {
      App.$('imp-ok').hidden = true
      App.$('imp-summary').textContent = failText(out.code || '')
      App.$('imp-rows').innerHTML = ''
      App.$('imp-sheet').hidden = false
      return
    }
    const p = out.preview
    impState.rows = p.rows
    impState.sourceLabel = out.sourceLabel || '账单'
    App.$('imp-summary').textContent = impState.sourceLabel + ' · 待导入 ' + p.added + ' 笔 · 已跳过 ' + (p.skippedByTxnId + p.skippedByCount)
    App.$('imp-ok').hidden = p.added === 0
    renderImpRows(p.rows)
    App.$('imp-sheet').hidden = false
  }

  async function confirmImport() {
    const rows = impState.rows
    if (!rows.length) return
    const added = []
    try {
      for (let i = 0; i < rows.length; i++) {
        const c = rows[i]
        const rec = await store.addRecord({
          type: c.direction,
          amount: M.toYuan(c.amountInCents),
          cat: c.categoryId,
          note: c.merchant,
          date: c.date,
          tags: []
        })
        if (!rec) throw new Error('第 ' + (i + 1) + ' 笔写入失败')
        added.push(rec)
      }
      App.toast('已导入 ' + added.length + ' 笔')
    } catch (e) {
      for (let j = 0; j < added.length; j++) {
        await store.deleteRecord(D.toMonthKey(added[j].date), added[j].id)
      }
      App.toast('导入失败，已回滚：' + (e.message || e))
    }
    App.$('imp-sheet').hidden = true
    App.refresh()
  }

  /* ================= 启动绑定 ================= */

  function init() {
    App.$('me-csv').onclick = exportCSV
    App.$('set-import').onclick = function () { App.$('import-file').click() }
    App.$('imp-cancel').onclick = function () { App.$('imp-sheet').hidden = true }
    App.$('imp-ok').onclick = confirmImport
    App.$('import-file').onchange = function () {
      handleImportFile(this.files && this.files[0])
      this.value = ''
    }
    App.$('cat-save').onclick = saveCatEdit
    App.$('cat-cancel').onclick = closeCatEdit
    App.$('cat-edit-del').onclick = function () {
      const acct = store.listAccounts().filter(function (x) { return x._id === catEdit.id })[0]
      if (acct) deleteCat(acct)
    }
    bindRemind()
  }

  window.Ledger = {
    renderLedger: renderLedger,
    renderCats: renderCats,
    renderTrash: renderTrash,
    exportCSV: exportCSV,
    bindRemind: bindRemind
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()
