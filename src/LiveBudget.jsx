import React from 'react'
import { Gauge } from 'lucide-react'
import { liveAvailability, liveLimits } from './liveBudget.js'

export function BudgetPicker({ limit, change }) {
  return <div className="lc-budget">
    <label>本场实时观点上限
      <select aria-label="本场实时观点上限" value={limit} onChange={e => change(Number(e.target.value))}>
        {liveLimits.map(n => <option key={n} value={n}>{n ? n + ' 次' : '不设上限'}</option>)}
      </select>
    </label>
    <small>含语音提炼、补漏和已开启的结构、关系复核。失败和重试都占次数。到限后继续听写，改用本机摘录。听写、配图、导入文件等另计。</small>
  </div>
}

export function LiveBudget({ budget, pause, compact }) {
  if (!budget) return null
  if (budget.needsLimit && !budget.invalid) {
    const hint = '旧档的上限和已用次数未知。当前为本机摘录，选择本次上限后需确认启用 DeepSeek 实时提炼。'
    const choose = <select value="" aria-label={hint} title={hint}
      className={compact ? 'action lc-stop-writer' : undefined}
      data-warning="true" onChange={e => pause(false, Number(e.target.value))}>
      <option value="" disabled>{compact ? '本机摘录' : '选择本次上限'}</option>
      {liveLimits.filter(n => n > 0).map(n => <option key={n} value={n}>最多 {n} 次</option>)}
    </select>
    return compact ? choose : (
      <div className="lc-budget-status lc-budget" data-warning="true">
        <strong role="status">本机摘录 · 旧档用量未知</strong>
        <label>DeepSeek 实时提炼 {choose}</label>
        <p>选择上限并确认后，仅从后续发言开始计数。已发请求仍可能计费。</p>
      </div>
    )
  }
  const { used, remaining, blocked, warning } = liveAvailability(budget)
  const tally = used + (budget.limit ? '/' + budget.limit : '') + ' 次'
  const action = budget.paused ? '恢复实时提炼' : '暂停实时提炼'
  const state = budget.invalid ? '计数异常' : !remaining ? '已达上限' : budget.paused ? '已暂停' : warning ? '还剩 ' + remaining + ' 次' : ''
  const label = 'DeepSeek 实时观点 · ' + tally + (state ? ' · ' + state : '')
  const detail = blocked ? ' · 听写继续，已切换到本机摘录' : ''
  const hint = label + detail + (remaining && !budget.invalid ? ' · ' + action : '')
  const compactText = budget.invalid ? '计数异常 · 本机摘录' : !remaining ?
    used + '/' + budget.limit + ' 已达限 · 本机摘录' :
    budget.paused ? '本机摘录 · 恢复提炼' : warning ? state + ' · 暂停' : '观点 ' + used + '/' + budget.limit
  if (compact) return (!budget.limit && !blocked ? null :
    <button className="action lc-stop-writer" type="button" disabled={budget.invalid || !remaining}
      aria-label={hint} title={hint}
      data-warning={warning || blocked} onClick={() => pause(!budget.paused)}>
      <Gauge size={15}/><span role={blocked || warning ? 'status' : undefined}>{compactText}</span>
    </button>)
  const {outline, repair, architecture, relations} = budget.counts
  return <div className="lc-budget-status" data-warning={warning || blocked}>
    <div><strong>{label}</strong>
      {!!remaining && !budget.invalid && <button type="button" onClick={() => pause(!budget.paused)}>{action}</button>}</div>
    <details>
      <summary>{blocked ? '继续听写与本机摘录' : '查看本场次数'}</summary>
      <p>提炼 {outline} · 补漏 {repair} · 结构 {architecture} · 关系 {relations}</p>
      {budget.invalid && <p>本场历史计数无法完整核对，只保留已知次数。如需重新启用实时提炼，请另开一场。</p>}
      {budget.earlierUnknown && <p>仅含恢复后新设上限内的用量，旧档此前的次数未知。</p>}
      <p>含失败，不代表实收费用。已发出的请求可能计费。听写、配图、导入文件等另计。</p>
    </details>
  </div>
}
