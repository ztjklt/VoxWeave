import React, { useState } from 'react'
import { ChevronDown, Plus, Pencil, Trash2, LockKeyhole, Sparkles, Check } from 'lucide-react'
import { Artwork } from './Media.jsx'
import { editTerm, releaseRecommendations } from './presentationGrant.js'
import { api } from './ai.js'
import { termBudget } from './terms.js'
import { presentationSummary, presentationHintList, maxTerms } from './presentationMaterials.js'
import { removeSection } from './materialIntake.js'
import { maxOutline } from './presentation.js'

const position = (section, i) => (section?.page ? '第 ' + section.page + ' 页' : '第 ' + (i + 1) + ' 节')

export function ChapterReview({ anchor, doc, change, canSummarize, wait, editText }) {
  const [summary, report] = useState()
  const [open, expand] = useState('')
  const shared = doc.sections.filter((s) => s.share && !s.private && s.text.trim())
  const excerpt = presentationSummary(doc)
  function edit(s, patch) {
    const value = 'title' in patch ? releaseRecommendations(doc, (item) => item.sectionId === s.id) : doc
    change({ ...value, sections: doc.sections.map((x) => (x === s ? { ...s, ...patch } : x)) })
  }
  async function summarize() {
    wait('正在整理')
    try {
      const data = await api('prepare-outline', { sections: shared.map((s) => s.text), approved: true })
      report({ source: doc.sections, text: data.summary })
    } catch (e) {
      report({ source: doc.sections, error: e.message })
    } finally {
      wait('')
    }
  }
  if (!doc.sections.length) return null
  return (
    <section className="pd-overview" aria-label="本场准备">
      <div className="pd-heading">
        <h3>内容概览</h3>
        <span className="pd-badge">本机摘句</span>
      </div>
      {excerpt && <p>{excerpt}</p>}
      <details id={anchor} className="pd-chapters" open>
        <summary aria-describedby={anchor + '-rules'}>
          <ChevronDown size={15} /> 章节与权限{' '}
          <small>{shared.length ? shared.length + ' 节供整理参考' : '默认仅自己可见'}</small>
        </summary>
        <p id={anchor + '-rules'} className="pd-help">勾选后，相关内容可发送给整理模型。隐藏页和讲者备注仅留在本机。</p>
        {doc.sections.map((s, i) => (
          <div className="pd-chapter" key={s.id}>
            <div>
              <button
                type="button"
                id={anchor + '-item-' + i}
                aria-expanded={open === s.id}
                onClick={() => expand(open === s.id ? '' : s.id)}
              >
                <ChevronDown size={14} />
                <small>{position(s, i)}</small>
                <strong>{s.title}</strong>
                {s.ocrConfidence !== undefined && (
                  <small>
                    {s.ocrConfidence < 80 ? '低置信度' : '识别'} {s.ocrConfidence}/100
                  </small>
                )}
              </button>
              {s.private ? (
                <small>
                  <LockKeyhole size={12} /> 私人
                </small>
              ) : (
                <label>
                  <input
                    type="checkbox"
                    aria-describedby={anchor + '-item-' + i}
                    disabled={!s.text.trim()}
                    checked={s.share}
                    onChange={(e) => edit(s, { share: e.target.checked })}
                  />
                  允许整理
                </label>
              )}
            </div>
            {open === s.id && (
              <div className="pd-chapter-editor">
                <input
                  aria-label="章节名称"
                  aria-describedby={anchor + '-edit-notice'}
                  maxLength={80}
                  value={s.title}
                  onChange={(e) => edit(s, { title: e.target.value, share: false })}
                />
                {doc.cards.some((c) => c.sectionId === s.id) && (
                  <div className="pd-linked-images">
                    {doc.cards
                      .filter((c) => c.sectionId === s.id)
                      .map((c) => (
                        <Artwork
                          key={c.id}
                          src={c.src}
                          fieldClass="pd-linked"
                          alt={c.title}
                          visuals={{ motion: false }}
                        />
                      ))}
                  </div>
                )}
                {s.ocrConfidence !== undefined && <small>文字来自图片识别，请对照原图核对专名和数字。</small>}
                <textarea
                  aria-label="章节正文"
                  aria-describedby={anchor + '-edit-notice'}
                  rows={4}
                  maxLength={Math.max(0, maxOutline - doc.outline.length + s.text.length)}
                  value={s.text}
                  placeholder="补充本页文字"
                  onChange={(e) => editText(s, e.target.value)}
                />
                <div className="pd-edit-footer">
                  <small id={anchor + '-edit-notice'}>{s.private ? '此项仅自己可见。' : '修改后需重新确认这一节的整理权限。'}</small>
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm('移除这一节及其提取的专名？关联图片会保留并改为仅自己可见。'))
                        return
                      change(removeSection(doc, s))
                      expand('')
                    }}
                  >
                    <Trash2 size={14} />
                    移除这一节
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        {canSummarize && (
          <div className="pd-ai">
            <button type="button" disabled={!shared.length} onClick={summarize}>
              <Sparkles size={14} />用 DeepSeek 摘要一次
            </button>
            <small>仅发送勾选的 {shared.length} 节正文 · 按量计费</small>
            {summary?.source === doc.sections && (
              <p role={summary.error ? 'alert' : 'status'}>{summary.error || 'DeepSeek · ' + summary.text}</p>
            )}
          </div>
        )}
      </details>
    </section>
  )
}

export function TermReview({ doc, change, manualHints }) {
  const [active, setActive] = useState(-1)
  const [all, showAll] = useState(false)
  const { terms } = doc
  const { hints, exceeded, withheld = 0 } = presentationHintList(doc, manualHints)
  const budget = termBudget(hints)
  const excluded = [...budget.excluded, ...exceeded.map((term) => ({ term, reason: '超出 600 字输入范围' }))]
  const current = terms[active]
  const index = doc.sections.findIndex((s) => s.id === current?.sectionId)
  function edit(i, patch) {
    change({
      ...doc,
      terms: terms.map((t, n) => {
        if (n !== i) return t
        return editTerm(t, patch)
      }),
    })
  }
  function add() {
    setActive(0)
    change({
      ...doc,
      terms: [{ name: '', selected: false, kind: '手填', sectionId: '', aliases: '', reading: '' }, ...terms],
    })
  }
  const sanitize = (s) => s.replace(/[,，、;；\n\r=＝]/gu, '')
  return (
    <section className="pd-terms" aria-label="重点词">
      <div className="pd-heading">
        <h3>重点词</h3>
        <span>已选 {terms.filter((t) => t.selected).length} 个</span>
        <button type="button" disabled={terms.length >= maxTerms} onClick={add}>
          <Plus size={14} />
          添加专名
        </button>
      </div>
      <p className="pd-help">
        点词选给识别服务，点笔改写法、读法或别称。手填词优先，未选候选词留在本机。
        {doc.sections.some(s => s.ocrConfidence !== undefined) &&
          '仅从图片识别出的词需对照原图，确认后点词选用。'}
      </p>
      <div className="pd-chips">
        {terms.map((t, i) =>
          !all && i >= 12 && !t.selected && active !== i ? null : (
            <div key={i} data-selected={t.selected} data-edit={active === i}>
              <button
                type="button"
                title={t.quickGranted ? '本场一键授权 · 点击取消' : t.excluded ? '已排除 · 点击选用' : t.kind}
                disabled={!t.name.trim()}
                aria-pressed={t.selected}
                onClick={() => edit(i, { selected: !t.selected })}
              >
                {t.selected && <Check size={12} />}
                {t.name || '新词'}
              </button>
              <button
                type="button"
                aria-label={'编辑专名 ' + t.name}
                aria-expanded={active === i}
                onClick={() => setActive(active === i ? -1 : i)}
              >
                <Pencil size={11} />
              </button>
            </div>
          ),
        )}
        {terms.length > 12 && (
          <button type="button" className="pd-more" onClick={() => showAll(!all)}>
            {all ? '收起' : '查看全部 ' + terms.length + ' 个'}
          </button>
        )}
      </div>
      {current && (
        <div className="pd-term-form">
          <small>
            <select
              aria-label="词项类别"
              value={current.kind}
              onChange={(e) => edit(active, { kind: e.target.value, custom: true })}
            >
              {[...new Set([current.kind, '人名', '地名', '机构', '产品', '缩写', '专业术语', '其他'])].map(
                (kind) => (
                  <option key={kind}>{kind}</option>
                ),
              )}
            </select>
            {index >= 0 ? ' · ' + position(doc.sections[index], index) + ' ' + doc.sections[index].title : ''}
          </small>
          <label>
            标准写法
            <input
              aria-label="标准写法"
              value={current.name}
              maxLength={64}
              onChange={(e) => edit(active, { name: sanitize(e.target.value), custom: true })}
            />
          </label>
          <label>
            读法 · 一并提示
            <input
              value={current.reading}
              maxLength={64}
              onChange={(e) => edit(active, { reading: sanitize(e.target.value) })}
            />
          </label>
          <label>
            别称 · 仅本机
            <input
              value={current.aliases}
              maxLength={120}
              placeholder="用逗号隔开"
              onChange={(e) => edit(active, { aliases: e.target.value })}
            />
          </label>
          {!current.selected && <p>点「确认选用」后，修改过的词才会进入本场识别提示。</p>}
          <div>
            <button
              type="button"
              aria-label="移除专名"
              onClick={() => {
                change({ ...doc, terms: terms.filter((_, i) => i !== active) })
                setActive(-1)
              }}
            >
              <Trash2 size={14} />
              移除
            </button>
            <button
              type="button"
              disabled={!current.name.trim()}
              onClick={() => {
                edit(active, { selected: true })
                setActive(-1)
              }}
            >
              确认选用
            </button>
          </div>
        </div>
      )}
      <details className="pd-budget">
        <summary>
          <ChevronDown size={14} />
          开场识别提示 {budget.terms.length}/24 项 · {budget.terms.join('').length}/160 字{' '}
          <small>百炼即时热词 {budget.hotwords.length} 项</small>
        </summary>
        <p>计划提示 · {budget.terms.join('、') || '无'}</p>
        <p>百炼即时热词 · {budget.hotwords.join('、') || '无'}</p>
        <p>名称和读音各占一项。单条即时热词最多 15 字。连接后改词只更新文字上下文，可点「热词」保持收音并更新即时热词，也可等下次收音。</p>
      </details>
      {!!(excluded.length || withheld) && (
        <div className="pd-excluded" role="status">
          {!!withheld && <p>已排除 {withheld} 项受限内容，不随专名发送。</p>}
          {excluded.map(({ term, reason }, i) => (
            <p key={i}>
              {term} · {reason}
            </p>
          ))}
        </div>
      )}
    </section>
  )
}
