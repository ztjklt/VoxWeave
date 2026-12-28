import React, { useRef, useState } from 'react'
import { FileInput, ImagePlus, LockKeyhole, Trash2 } from 'lucide-react'
import { Artwork, readImage } from './Media.jsx'
import { maxCards, maxImageData, maxOutline } from './presentation.js'
import './presentationDoc.css'

const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

async function appendNotes(outline, file) {
  if (!/\.(txt|md)$/i.test(file.name)) throw Error('请选择 TXT 或 Markdown 文件。')
  if (file.size > maxOutline * 4) throw Error('文件太大，笔记最多可保存 20,000 字。')
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw Error('无法读取文字，请使用 UTF-8 编码或直接粘贴。')
  }
  if (text.includes('\0')) throw Error('请导入 UTF-8 纯文本文件。')
  if (!text.trim()) throw Error('文件中没有可用的文字。')
  const next = (outline ? outline + '\n\n' : '') + text.replace(/\r\n?/g, '\n')
  if (next.length > maxOutline) throw Error('追加后将超过 20,000 字。请精简内容后再导入。')
  return next
}

// Read one original at a time. A bad file should not discard the other posters in the batch.
async function addPosters(cards, files) {
  const next = [...cards]
  const errors = []
  let size = cards.reduce((sum, card) => sum + card.src.length, 0)
  for (const file of files) {
    if (next.length >= maxCards) {
      errors.push('本场最多放 24 张图片，已跳过剩余文件。')
      break
    }
    try {
      if (!imageTypes.includes(file.type)) throw Error('请选择 PNG、JPG、WebP 或 GIF。')
      if (file.size > 18 * 1024 * 1024) throw Error('单张图片需小于 18 MB。')
      const src = await readImage(file, 18)
      if (next.some((item) => item.src === src)) throw Error('已添加这张图，可直接补充其他说法。')
      if (size + src.length > maxImageData) throw Error('图片总量超限，请压缩或移除部分图片。')
      const title = file.name
        .replace(/\.[^.]+$/, '')
        .trim()
        .slice(0, 80)
      next.push({ id: crypto.randomUUID(), title, keywords: '', src })
      size += src.length
    } catch (error) {
      errors.push(file.name + ' · ' + error.message)
    }
  }
  return { cards: next, errors }
}

export function PresentationDoc({ value, onChange, onBusyChange }) {
  const { outline, cards } = value
  const notes = useRef(null)
  const images = useRef(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState([])
  const [dragging, setDragging] = useState(false)

  async function importFiles(files, asNotes = false) {
    if (!files.length || busy) return
    setBusy(true)
    onBusyChange?.(true)
    setErrors([])
    try {
      if (asNotes) {
        onChange({ ...value, outline: await appendNotes(outline, files[0]) })
      } else {
        const result = await addPosters(cards, files)
        if (result.cards.length !== cards.length) onChange({ ...value, cards: result.cards })
        setErrors(result.errors)
      }
    } catch (error) {
      setErrors([error.message])
    } finally {
      setBusy(false)
      onBusyChange?.(false)
    }
  }

  function edit(card, patch) {
    onChange({ ...value, cards: cards.map((item) => (item === card ? { ...item, ...patch } : item)) })
  }

  return (
    <fieldset className="presentation-doc" aria-label="备用文档" disabled={busy} aria-busy={busy}>
      <div className="pd-heading">
        <h3>大纲与讲者笔记</h3>
        <button type="button" onClick={() => notes.current.click()}>
          <FileInput size={15} /> 导入 TXT / MD
        </button>
        <input
          hidden
          ref={notes}
          type="file"
          accept=".txt,.md"
          onChange={(e) => {
            importFiles([...e.target.files], true)
            e.target.value = ''
          }}
        />
      </div>
      <textarea
        className="pd-notes"
        aria-label="大纲与讲者笔记"
        placeholder="粘贴分享大纲，记下每一段要讲的内容和展示时机…"
        maxLength={maxOutline}
        value={outline}
        rows={4}
        onChange={(e) => onChange({ ...value, outline: e.target.value })}
      />
      <div className="pd-meta">
        <LockKeyhole size={13} />
        <span>仅讲者可见。导入的文字会追加到末尾。</span>
        <span>{outline.length.toLocaleString()} / 20,000</span>
      </div>
      <div
        className="pd-images"
        data-dragging={dragging}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          if (!busy) setDragging(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          importFiles([...e.dataTransfer.files])
        }}
      >
        <div className="pd-heading">
          <h3>本场图片</h3>
          <span>
            {cards.length} / {maxCards}
          </span>
          {!!cards.length && (
            <button type="button" disabled={cards.length >= maxCards} onClick={() => images.current.click()}>
              <ImagePlus size={16} /> 添加图片
            </button>
          )}
          <input
            hidden
            ref={images}
            type="file"
            multiple
            accept={imageTypes.join(',')}
            onChange={(e) => {
              importFiles([...e.target.files])
              e.target.value = ''
            }}
          />
        </div>
        <p className="pd-help">
          说到图片名称或其他说法时，织语会调出原图。用“蓝色初稿”这样的具体短语，多种说法用逗号隔开。只说“海报”不会触发。
        </p>
        {busy && <div role="status">正在读取本机文件…</div>}
        {!!errors.length && (
          <div role="alert">
            {errors.map((error, index) => (
              <div key={index}>{error}</div>
            ))}
          </div>
        )}
        {!cards.length && (
          <button type="button" className="pd-empty" onClick={() => images.current.click()}>
            <ImagePlus size={24} />
            <strong>添加图片或将图片拖到这里</strong>
            <span>可多选 · PNG、JPG、WebP、GIF · 合计约 18 MB</span>
          </button>
        )}
        {cards.map((card, index) => (
          <div className="pd-row" key={card.id} role="group" aria-label={'第 ' + (index + 1) + ' 张图'}>
            <Artwork src={card.src} fieldClass="pd-thumb" alt={card.title} visuals={{ motion: false }} />
            <div className="pd-fields">
              <label>
                图片名称
                <input
                  value={card.title}
                  maxLength={80}
                  placeholder="第一版海报"
                  onChange={(e) => edit(card, { title: e.target.value })}
                />
              </label>
              <label>
                其他说法（选填）
                <textarea
                  value={card.keywords}
                  maxLength={300}
                  rows={2}
                  placeholder="蓝色初稿，最早的设计"
                  onChange={(e) => edit(card, { keywords: e.target.value })}
                />
              </label>
            </div>
            <button
              type="button"
              className="pd-remove"
              title="移除图片"
              aria-label={'移除图片 ' + (card.title || index + 1)}
              onClick={() => {
                setErrors([])
                onChange({ ...value, cards: cards.filter((item) => item.id !== card.id) })
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
    </fieldset>
  )
}
