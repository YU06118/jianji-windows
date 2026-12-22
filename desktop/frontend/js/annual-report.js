/* 简记 · Windows 前端：年度报告（annualReport 口径 + 750×1320 长图导出 PNG）
 * 依赖 app.js 暴露的 window.App；报表纯逻辑走 shared/core.js。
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
  const JJ = window.JJ

  const state = { year: Number(D.thisMonth().slice(0, 4)) }

  function v3Records() {
    return store.getAllRecords(36).map(function (r) { return JJ.internalToV3(r) })
  }

  function fmtCents(cents) { return M.fmt(M.toYuan(cents)) }

  function catName(key) { return C.getCat(key).name }

  function renderReport() {
    const rep = Core.annualReport(v3Records(), state.year, D.today())
    const maxMonth = rep.months.reduce(function (m, x) {
      return x.expenseInCents > m.expenseInCents ? x : m
    }, rep.months[0] || { expenseInCents: 0 })

    const bars = rep.months.map(function (mo, i) {
      const h = maxMonth.expenseInCents > 0 ? Math.max(4, Math.round(mo.expenseInCents / maxMonth.expenseInCents * 180)) : 4
      return { label: String(i + 1), h: h, amount: mo.expenseInCents, hot: mo.expenseInCents === maxMonth.expenseInCents && maxMonth.expenseInCents > 0 }
    })

    const topCats = rep.topCategories.slice(0, 4).map(function (c) {
      const meta = C.getCat(c.accountId)
      return {
        name: meta.name, emoji: meta.emoji, color: meta.color,
        amount: c.amountInCents, ratio: c.ratio
      }
    })
    const topRecords = rep.topRecords.map(function (r) {
      return { id: r._id, date: r.date, name: catName(r.accountId), amount: r.amountInCents, note: r.note }
    })

    $('rp-yearlabel').innerHTML = '<span>' + state.year + ' 年</span>'
    $('rp-prev').onclick = function () { state.year -= 1; renderReport() }
    $('rp-next').onclick = function () {
      if (state.year < Number(D.thisMonth().slice(0, 4))) { state.year += 1; renderReport() }
    }

    let html = ''
    html += '<div class="card rp-overall">' +
      '<div class="row-between"><span class="card-title">全年概览</span>' +
      '<span class="card-sub">' + rep.recordCount + ' 笔 · 活跃 ' + rep.activeDays + ' 天</span></div>' +
      '<div class="rp-grid">' +
      '<div class="rp-cell"><span class="rp-k">支出</span><span class="rp-v num expense">¥' + App.esc(fmtCents(rep.expense)) + '</span></div>' +
      '<div class="rp-cell"><span class="rp-k">收入</span><span class="rp-v num income">¥' + App.esc(fmtCents(rep.income)) + '</span></div>' +
      '<div class="rp-cell"><span class="rp-k">结余</span><span class="rp-v num">¥' + App.esc(fmtCents(rep.balance)) + '</span></div>' +
      '</div>' +
      '<div class="rp-sub">月均支出 ¥' + App.esc(fmtCents(rep.monthlyAverageExpenseInCents)) +
      (rep.maxExpenseDay ? ' · 单日最高 ' + App.esc(rep.maxExpenseDay.date) + ' ¥' + App.esc(fmtCents(rep.maxExpenseDay.expenseInCents)) : '') +
      '</div></div>'

    html += '<div class="card"><div class="row-between"><span class="card-title">每月支出</span></div>' +
      '<div class="rp-bars">' + bars.map(function (b) {
        return '<div class="rp-bar-col"><div class="rp-bar-track"><div class="rp-bar-fill' + (b.hot ? ' hot' : '') + '" style="height:' + b.h + '%;"></div></div>' +
          '<span class="rp-bar-x">' + b.label + '</span></div>'
      }).join('') + '</div></div>'

    if (topCats.length) {
      html += '<div class="card"><span class="card-title">支出分类 TOP4</span>' +
        '<div class="rp-cats">' + topCats.map(function (c, i) {
          const pct = Math.round((c.ratio || 0) * 100)
          return '<div class="rp-cat">' +
            '<span class="rp-rank">' + (i + 1) + '</span>' +
            '<span class="rp-cat-ico">' + App.esc(c.emoji) + '</span>' +
            '<div class="rp-cat-mid"><div class="rp-cat-name">' + App.esc(c.name) + '</div>' +
            '<div class="rp-cat-bar"><div class="rp-cat-fill" style="width:' + pct + '%;background:' + c.color + '"></div></div></div>' +
            '<span class="rp-cat-amt num">¥' + App.esc(fmtCents(c.amount)) + '</span></div>'
        }).join('') + '</div></div>'
    }

    if (topRecords.length) {
      html += '<div class="card"><span class="card-title">大额支出 TOP5</span>' +
        '<div class="rp-records">' + topRecords.map(function (r) {
          return '<div class="rp-rec" data-id="' + App.esc(r.id) + '" data-date="' + App.esc(r.date) + '">' +
            '<div class="rp-rec-mid"><div class="rp-rec-name">' + App.esc(r.name) + (r.note ? ' · ' + App.esc(r.note) : '') + '</div>' +
            '<div class="rp-rec-date">' + App.esc(r.date) + '</div></div>' +
            '<span class="rp-rec-amt num expense">¥' + App.esc(fmtCents(r.amount)) + '</span></div>'
        }).join('') + '</div></div>'
    }

    html += '<button class="btn btn-primary btn-block" id="rp-export">导出年度报告长图</button>'
    $('rp-body').innerHTML = html

    $('rp-export').onclick = function () { exportPoster(rep) }
    $('rp-body').querySelectorAll('.rp-rec').forEach(function (row) {
      row.onclick = function () {
        const ym = row.dataset.date.slice(0, 7)
        App.openAddEdit(ym, row.dataset.id)
      }
    })
  }

  function $(id) { return document.getElementById(id) }

  /* ---------- 750×1320 长图 ---------- */
  const W = 750
  const H = 1320
  const INK = '#2E2A2B'
  const SUB = '#8A7F83'
  const ACCENT = '#6B4EFF'
  const EXPENSE = '#E8836A'
  const INCOME = '#4CBFA3'

  function roundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }

  function exportPoster(rep) {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#F7F3F0'
    ctx.fillRect(0, 0, W, H)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = INK
    ctx.font = '700 34px sans-serif'
    ctx.fillText(rep.year + ' 年度报告', W / 2, 70)
    ctx.fillStyle = SUB
    ctx.font = '16px sans-serif'
    ctx.fillText('全年收支一览 · 数据仅保存在本机', W / 2, 108)

    /* 总览卡 */
    roundedRect(ctx, 40, 140, 670, 230, 20)
    ctx.fillStyle = '#FFFFFF'
    ctx.fill()
    const cols = [
      { k: '支出', v: rep.expense, color: EXPENSE },
      { k: '收入', v: rep.income, color: INCOME },
      { k: '结余', v: rep.balance, color: INK }
    ]
    const colW = 670 / 3
    cols.forEach(function (c, i) {
      const cx = 40 + colW * i + colW / 2
      ctx.fillStyle = SUB
      ctx.font = '16px sans-serif'
      ctx.fillText(c.k, cx, 190)
      ctx.fillStyle = c.color
      ctx.font = '700 28px sans-serif'
      ctx.fillText('¥' + fmtCents(c.v), cx, 238)
    })
    ctx.fillStyle = SUB
    ctx.font = '15px sans-serif'
    ctx.fillText('记账 ' + rep.recordCount + ' 笔 · 活跃 ' + rep.activeDays + ' 天 · 月均支出 ¥' + fmtCents(rep.monthlyAverageExpenseInCents), W / 2, 326)

    /* 12 月柱图 */
    ctx.textAlign = 'left'
    ctx.fillStyle = INK
    ctx.font = '700 20px sans-serif'
    ctx.fillText('每月支出', 40, 420)
    const maxMonth = rep.months.reduce(function (m, x) {
      return x.expenseInCents > m.expenseInCents ? x : m
    }, rep.months[0] || { expenseInCents: 0 })
    const chartTop = 460
    const chartH = 200
    const colGap = 14
    const barW = Math.floor((670 - colGap * 11) / 12)
    rep.months.forEach(function (mo, i) {
      const x = 40 + i * (barW + colGap)
      const h = maxMonth.expenseInCents > 0 ? Math.max(4, Math.round(mo.expenseInCents / maxMonth.expenseInCents * chartH)) : 4
      const hot = mo.expenseInCents === maxMonth.expenseInCents && maxMonth.expenseInCents > 0
      ctx.fillStyle = hot ? EXPENSE : '#C9BCF2'
      roundedRect(ctx, x, chartTop + chartH - h, barW, h, 6)
      ctx.fill()
      ctx.fillStyle = SUB
      ctx.font = '13px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(String(i + 1), x + barW / 2, chartTop + chartH + 22)
    })

    /* 分类 TOP4 */
    ctx.textAlign = 'left'
    ctx.fillStyle = INK
    ctx.font = '700 20px sans-serif'
    ctx.fillText('支出分类 TOP4', 40, 730)
    const topCats = rep.topCategories.slice(0, 4)
    topCats.forEach(function (c, i) {
      const y = 772 + i * 58
      const meta = C.getCat(c.accountId)
      const pct = Math.round((c.ratio || 0) * 100)
      ctx.fillStyle = SUB
      ctx.font = '15px sans-serif'
      ctx.fillText(String(i + 1), 40, y)
      ctx.fillStyle = INK
      ctx.font = '16px sans-serif'
      ctx.fillText(meta.emoji + ' ' + meta.name, 80, y)
      ctx.fillStyle = '#EFE9F7'
      roundedRect(ctx, 300, y - 10, 260, 20, 10)
      ctx.fill()
      ctx.fillStyle = meta.color
      roundedRect(ctx, 300, y - 10, Math.max(6, Math.round(260 * c.ratio)), 20, 10)
      ctx.fill()
      ctx.fillStyle = INK
      ctx.font = '16px sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText('¥' + fmtCents(c.amount) + ' · ' + pct + '%', 710, y)
    })

    /* 单日最高 */
    if (rep.maxExpenseDay) {
      roundedRect(ctx, 40, 1030, 670, 140, 20)
      ctx.fillStyle = '#FFFFFF'
      ctx.fill()
      ctx.textAlign = 'left'
      ctx.fillStyle = SUB
      ctx.font = '16px sans-serif'
      ctx.fillText('单日最高一笔', 70, 1080)
      ctx.fillStyle = INK
      ctx.font = '700 26px sans-serif'
      ctx.fillText(rep.maxExpenseDay.date, 70, 1124)
      ctx.textAlign = 'right'
      ctx.fillStyle = EXPENSE
      ctx.font = '700 26px sans-serif'
      ctx.fillText('¥' + fmtCents(rep.maxExpenseDay.expenseInCents), 680, 1124)
    }

    /* 落款 */
    ctx.textAlign = 'center'
    ctx.fillStyle = SUB
    ctx.font = '14px sans-serif'
    ctx.fillText('数据仅保存在本机 · 由简记生成', W / 2, 1250)

    canvas.toBlob(function (blob) {
      if (!blob) { App.toast('长图生成失败'); return }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = '简记年度报告-' + rep.year + '.png'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(function () { URL.revokeObjectURL(url) }, 500)
      App.toast('长图已导出')
    }, 'image/png')
  }

  window.Report = { renderReport: renderReport }
})()
