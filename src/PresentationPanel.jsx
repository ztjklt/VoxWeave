import React, { useEffect, useState } from 'react'
import { FolderOpen, Save, Trash2, MonitorPlay } from 'lucide-react'
import { PresentationDoc } from './PresentationDoc.jsx'
import { Artwork } from './Media.jsx'
import { presentationCue } from './presentation.js'
import {
  presentationNames,
  loadPresentation,
  savePresentation,
  deletePresentation,
} from './presentationLibrary.js'
import { archiveMessage } from './sessions.js'

// This lives alongside the presenter's transcript, outside the exported field.
export function SpeakerNotes({ doc, open }) {
  return (
    <details className="pd-cues">
      <summary>讲者提词 · 仅自己可见</summary>
      <div>
        {doc.outline && <p>{doc.outline}</p>}
        {!!doc.cards.length && (
          <ol>
            {doc.cards.map(({ id, title, keywords }, i) => (
              <li key={id}>
                {title || '图片 ' + (i + 1)}
                {keywords && <small> · {keywords}</small>}
              </li>
            ))}
          </ol>
        )}
      </div>
      <button type="button" onClick={open}>
        <MonitorPlay size={14} />
        {doc.cards.length ? '选择原图或编辑提词' : '编辑备用文档'}
      </button>
    </details>
  )
}

export function PosterShelf({ cards, show, locked }) {
  if (!cards.length) return null
  return (
    <div className="poster-shelf">
      <p>
        <MonitorPlay size={15} /> {locked ? '投影已锁定，点图仅在本机预览' : '手动展示 · 点图立即上屏'}
      </p>
      <div>
        {cards.map(({ id, src, title }, i) => (
          <button
            key={id}
            type="button"
            onClick={() => show(src)}
            aria-label={(locked ? '预览原图 ' : '展示原图 ') + (title || i + 1)}
          >
            <Artwork fieldClass="poster-thumb" src={src} alt="" visuals={{ motion: false }} />
            <span>{title || '图片 ' + (i + 1)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function PresentationPanel({
  doc,
  change,
  save,
  preparing,
  prepared,
  busy,
  wait,
  showPoster,
  locked,
}) {
  const [names, setNames] = useState([])
  const [name, rename] = useState('')
  const [message, note] = useState('')
  const [test, rehearse] = useState('')
  const [saved, mark] = useState(doc)
  const hit = presentationCue(test, doc.cards)
  const empty = !doc.outline.trim() && !doc.cards.length
  const key = name.trim()
  useEffect(() => {
    presentationNames()
      .then(setNames)
      .catch((e) => note(archiveMessage(e)))
  }, [])
  async function run(action) {
    wait('读写中')
    note('')
    try {
      await action()
      setNames(await presentationNames())
    } catch (e) {
      note(e.name === 'Error' ? e.message : archiveMessage(e))
    } finally {
      wait('')
    }
  }
  function store() {
    const replace = names.includes(key)
    if (replace && !window.confirm('更新本机备用文档「' + key + '」？已存画布中的副本不会改变。')) return
    run(async () => {
      await savePresentation(key, doc, replace)
      mark(doc)
      note('已保存「' + key + '」，新建画布时可从本机载入。')
    })
  }
  function load(next) {
    if (!next || (doc !== saved && !empty && !window.confirm('载入文档将替换当前编辑内容。继续吗？'))) return
    run(async () => {
      const value = await loadPresentation(next)
      change(value)
      mark(value)
      rename(next)
      rehearse('')
      note('已载入「' + next + '」，应用后本场生效。')
    })
  }
  function remove() {
    if (!window.confirm('删除本机备用文档「' + key + '」？当前编辑内容和已存画布仍然保留。')) return
    run(async () => {
      await deletePresentation(key)
      rename('')
      note('已删除本机文档')
    })
  }
  return (
    <>
      <div className="presentation-body">
        {showPoster && <PosterShelf cards={doc.cards} show={showPoster} locked={locked} />}
        <div className="pd-library">
          <input
            value={name}
            aria-label="备用文档名称"
            maxLength={60}
            placeholder="文档名称，如 信许卡制作"
            onChange={(e) => {
              rename(e.target.value)
              note('')
            }}
            disabled={!!busy}
          />
          <button type="button" onClick={store} disabled={!!busy || !key || empty}>
            <Save size={15} /> {names.includes(key) ? '更新本机文档' : '保存到本机'}
          </button>
          {!!names.length && (
            <label>
              <FolderOpen size={15} />
              <select
                aria-label="载入本机备用文档"
                value=""
                disabled={!!busy}
                onChange={(e) => load(e.target.value)}
              >
                <option value="" disabled>
                  从本机载入
                </option>
                {names.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          {names.includes(key) && (
            <button type="button" disabled={!!busy} aria-label="删除本机备用文档" onClick={remove}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
        {message && (
          <p className="pd-status" role="status">
            {message}
          </p>
        )}
        <PresentationDoc
          value={doc}
          onChange={change}
          onBusyChange={(value) => wait(value ? '读取中' : '')}
        />
        {!!doc.cards.length && (
          <div className="pd-test">
            <label>
              试触发 · 仅自己可见
              <input
                aria-label="试触发"
                value={test}
                maxLength={500}
                onChange={(e) => rehearse(e.target.value)}
                placeholder="输入一句现场会说的话，例如 现在看蓝色初稿"
              />
            </label>
            {test.trim() && (
              <div role="status">
                {hit ? (
                  <>
                    <Artwork src={hit.src} fieldClass="poster-thumb" alt="" visuals={{ motion: false }} />
                    {'会展示「' + (hit.title || '图片 ' + (doc.cards.indexOf(hit) + 1)) + '」'}
                  </>
                ) : (
                  '暂不出图，请试试更明确的说法。'
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="cta pd-apply">
        <p>
          仅按公开定稿匹配原图。提纲和图片留在本机，关闭 GPT 补图。
          {preparing ? '默认用原文摘录，可在「本次模型」改选。' : '应用后也会匹配本场已有发言。'}
        </p>
        <button
          type="button"
          className="confirm"
          disabled={!!busy || (empty && !prepared)}
          onClick={() => save(empty ? undefined : doc)}
        >
          {preparing ? '本场使用' : empty ? '从本场移除' : '应用到画布'}
        </button>
      </div>
    </>
  )
}
