import React, { useRef, useState } from 'react'
import { ImagePlus, LockKeyhole, Trash2, Scan, Check, Crop } from 'lucide-react'
import { Artwork, readImage } from './Media.jsx'
import { maxCards, maxImageData, maxOutline } from './presentation.js'
import { maxSections, textSections } from './presentationMaterials.js'
import { rebuildMaterials } from './presentationImport.js'
import { privateCopy } from './posterPrivacy.js'
import { reviewLabels } from './materialPrivacy.js'
import { manualCard, keepPrivateCopy } from './presentationGrant.js'
import { recognizeScan } from './presentationOcr.js'
import { ChapterReview, TermReview } from './PresentationPrep.jsx'
import './presentationDoc.css'

export function ImportIndex({ index, accept, cancel }) {
  const { sections } = index
  const [chosen, toggle] = useState(() => new Set(sections.filter((s) => !s.private)))
  const selected = sections.filter((s) => chosen.has(s))
  const pages = sections.filter((s) => s.page && !s.private).length
  return (
    <section className="pd-index">
      <div className="pd-heading">
        <h3>选择要带入的资料</h3>
        <span>
          {pages ? pages + ' 页 · ' : ''}
          {sections.length} 项 · {sections.reduce((n, s) => n + s.images.length, 0)} 张图
        </span>
        <button
          type="button"
          onClick={() => toggle(new Set(chosen.size ? [] : sections.filter((s) => !s.private)))}
        >
          {chosen.size ? '清空' : '全选公开页'}
        </button>
      </div>
      <div>
        {sections.map((s) => (
          <label key={s.id}>
            <input
              type="checkbox"
              checked={chosen.has(s)}
              onChange={(e) => {
                const next = new Set(chosen)
                if (e.target.checked) next.add(s)
                else next.delete(s)
                toggle(next)
              }}
            />
            {s.page && <small>{'页 ' + s.page}</small>}
            <strong>{s.title}</strong>
            <small>
              {s.private ? '私人 · ' : ''}
              {s.text.length} 字 · {s.images.length} 图
            </small>
          </label>
        ))}
      </div>
      <p className="pd-help">
        按原顺序追加 · 最多 20,000 字和 24 张图，图片编码后合计 24 MiB。超限项会列在下方。
      </p>
      <footer>
        <button type="button" onClick={cancel}>
          取消导入
        </button>
        <button type="button" onClick={() => accept(selected)} disabled={!selected.length}>
          导入选中 {selected.length} 项
        </button>
      </footer>
    </section>
  )
}

// The public image is a newly encoded bitmap. Clipping an <img> in CSS would
// still transmit the hidden pixels in a projection, archive export or replay.
function RegionEditor({ card, save, cancel }) {
  const [box, setBox] = useState(null)
  const start = useRef(),
    image = useRef()
  function point(e) {
    const r = image.current.getBoundingClientRect()
    return [
      Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    ]
  }
  const [conceal, setConceal] = useState(false)
  const [areas, select] = useState([])
  const [sample, preview] = useState()
  const [problem, say] = useState('')
  const valid = box && box[2] - box[0] >= 0.005 && box[3] - box[1] >= 0.005
  function crop() {
    if (sample) return save(sample)
    try {
      const copy = privateCopy(image.current, valid ? [...areas, box] : areas, conceal)
      if (!copy) return say('选区过小，请重新框选。')
      if (conceal) preview(copy)
      else save(copy)
    } catch {
      say('未能处理该图片，原图未改动。')
    }
  }
  return (
    <div className="pd-crop">
      <section className="pd-mask-controls">
        {['保留选区', '遮盖隐私'].map((label, i) => (
          <button type="button" key={i} aria-pressed={conceal === !!i}
            onClick={() => {
              if (conceal === !!i) return
              setConceal(!!i)
              setBox(null)
              select([])
              preview(undefined)
              say('')
            }}>{label}</button>
        ))}
      </section>
      <p className="pd-help">{sample ? '这是保存后的实际像素。确认没有遗漏，再保存副本。' :
        conceal ? '拖出需要遮盖的部分。可连续添加，原图不会跟随副本上屏。' :
        '拖出可见区域，另存一张静态局部图。原图和新图都会先设为仅自己。'}</p>
      <div>
        <img
          ref={image}
          src={sample?.src || card.src}
          alt={sample ? '已遮盖的图片预览' : '待框选原图'}
          draggable={false}
          onPointerDown={(e) => {
            if (sample || !e.isPrimary) return
            say('')
            e.currentTarget.setPointerCapture(e.pointerId)
            start.current = point(e)
            setBox(null)
          }}
          onPointerMove={(e) => {
            if (!start.current) return
            const [x, y] = start.current,
              [a, b] = point(e)
            setBox([Math.min(a, x), Math.min(b, y), Math.max(a, x), Math.max(b, y)])
          }}
          onLostPointerCapture={() => {
            start.current = null
          }}
        />
        {!sample && [...areas, ...(box ? [box] : [])].map((area, i) => (
          <span key={i} data-conceal={conceal}
            style={{
              left: area[0] * 100 + '%',
              top: area[1] * 100 + '%',
              width: (area[2] - area[0]) * 100 + '%',
              height: (area[3] - area[1]) * 100 + '%',
            }}
          />
        ))}
      </div>
      {problem && <p className="pd-help" role="alert">{problem}</p>}
      <footer>
        <button type="button" onClick={() => sample ? preview(undefined) : cancel()}>
          {sample ? '继续修改' : '返回'}
        </button>
        {conceal && !sample && <>
          <button type="button" disabled={!valid} onClick={() => { select([...areas, box]); setBox(null) }}>
            再遮一处
          </button>
          <button type="button" disabled={!box && !areas.length}
            onClick={() => box ? setBox(null) : select(areas.slice(0, -1))}>
            撤销
          </button>
        </>}
        <button type="button" disabled={!valid && !areas.length} onClick={crop}>
          <Check size={14} />
          {conceal ? (sample ? '另存已遮盖副本' : '预览副本') : '另存选区'}
        </button>
      </footer>
    </div>
  )
}

export function PresentationDoc({
  value: doc,
  onChange,
  busy,
  wait,
  manualHints,
  canSummarize,
  addImages,
  view,
}) {
  const { outline, cards, sections } = doc
  const [errors, setErrors] = useState([])
  const [recognized, setRecognized] = useState('')
  const fullText = useRef()
  React.useLayoutEffect(() => {
    if (fullText.current && !sections.length) fullText.current.open = true
  }, [view, sections.length])
  const [zoom, crop] = useState('')
  const structured =
    sections.some((s) => s.page || s.private || s.ocrConfidence !== undefined) ||
    cards.some((c) => c.sectionId)
  function edit(card, patch) {
    const next = cards.map((c) => {
      if (c !== card) return c
      if (patch.visibility) return manualCard(c, patch.visibility)
      const amended = { ...c, ...patch }
      if ('sectionId' in patch || 'keywords' in patch || 'title' in patch) {
        if (c.quickGranted) return manualCard(amended, 'private')
        delete amended.cueHints
      }
      return amended
    })
    onChange(rebuildMaterials(doc, sections, next, outline))
  }
  function editText(section, text, ocrConfidence) {
    const next = sections.map((s) => (s === section ? { ...s, text, share: false, ocrConfidence } : s))
    const body = next
      .map((s) => s.text)
      .filter(Boolean)
      .join('\n\n')
    if (body.length > maxOutline) {
      setErrors(['合计超出 20,000 字。'])
      return
    }
    onChange(rebuildMaterials(doc, next, cards, body))
  }
  async function recognize(card) {
    wait('本机识别中')
    setRecognized('')
    setErrors([])
    try {
      const { text, confidence } = await recognizeScan(card.src)
      const s = sections.find((s) => s.id === card.sectionId)
      if (text.length + outline.length + 2 > maxOutline) {
        setErrors(['识别文字过长，请先精简文档或缩小识别区域。'])
        return
      }
      if (s) editText(s, text, confidence)
      else {
        if (sections.length >= maxSections) {
          setErrors(['本场资料章节已达上限，请拆分后识别。'])
          return
        }
        const section = {
          id: crypto.randomUUID(),
          title: card.title,
          text,
          share: false,
          ocrConfidence: confidence,
        }
        onChange(
          rebuildMaterials(
            doc,
            [...sections, section],
            cards.map((c) => (c === card ? { ...card, sectionId: section.id } : c)),
            [outline, text].filter(Boolean).join('\n\n'),
          ),
        )
      }
      setRecognized(card.id)
    } catch (e) {
      setErrors(['本机文字识别未完成，可在章节中补字。'])
    } finally {
      wait('')
    }
  }
  return (
    <fieldset className="presentation-doc" aria-label="编辑资料" disabled={!!busy} aria-busy={!!busy}>
      {busy && <div role="status">{busy}…</div>}
      {!!errors.length && (
        <div className="pd-errors" role="alert">
          {errors.map((msg, i) => (
            <div key={i}>{msg}</div>
          ))}
        </div>
      )}
      {view === 'sections' && (
        <>
          <ChapterReview
            doc={doc}
            change={onChange}
            editText={editText}
            canSummarize={canSummarize}
            wait={wait}
          />
          {!structured && (
            <>
              <details className="pd-full-notes" ref={fullText}>
                <summary>直接编辑全文</summary>
                <div className="pd-heading">
                  <h3>大纲与讲者笔记</h3>
                  <span>{outline.length.toLocaleString()} / 20,000</span>
                </div>
                <textarea
                  className="pd-notes"
                  aria-label="大纲与讲者笔记"
                  placeholder="也可以直接粘贴。按标题、转场和段落整理章节…"
                  maxLength={maxOutline}
                  value={outline}
                  rows={3}
                  onChange={(e) =>
                    onChange(rebuildMaterials(doc, textSections(e.target.value), cards, e.target.value))
                  }
                />
                <div className="pd-meta">
                  <LockKeyhole size={13} />
                  默认仅讲者可见。编辑全文会重新分章，并重置章节授权。
                </div>
              </details>
            </>
          )}
        </>
      )}
      {view === 'terms' && <TermReview doc={doc} manualHints={manualHints} change={onChange} />}
      {view === 'images' && (
        <div className="pd-images">
          <div className="pd-heading">
            <h3>本场原图</h3>
            <span>
              {cards.length} / {maxCards} · 允许展示 {cards.filter((c) => c.visibility !== 'private').length}{' '}
              张
            </span>
            <button type="button" disabled={cards.length >= maxCards} onClick={addImages}>
              <ImagePlus size={15} />
              添加图片
            </button>
          </div>
          <p className="pd-help">
            新图仅自己可见。改成自动展示后，公开定稿提及名称或唯一触发语才会上图。仅手动的图可从原图托盘点选。
          </p>
          {cards.map((card, i) => {
            const section = sections.find((s) => s.id === card.sectionId)
            return (
              <div className="pd-row" key={card.id} role="group" aria-label={'第 ' + (i + 1) + ' 张图'}>
                <div className="pd-original">
                  <button
                    type="button"
                    aria-label={'查看原图 ' + card.title}
                    onClick={() => crop(card.id === zoom ? '' : card.id)}
                  >
                    <Artwork
                      src={card.src}
                      fieldClass="pd-thumb"
                      alt={card.title}
                      visuals={{ motion: false }}
                    />
                    <span>
                      <Crop size={13} />
                      选区与遮盖
                    </span>
                  </button>
                  {!section?.text && (
                    <button type="button" onClick={() => recognize(card)}>
                      <Scan size={13} />
                      识别文字
                    </button>
                  )}
                  {section?.ocrConfidence !== undefined && (
                    <small className="pd-confidence" role={recognized === card.id ? 'status' : undefined}>
                      {section.ocrConfidence < 80 ? '低置信度' : '本机识别'} {section.ocrConfidence} / 100 ·
                      请核对章节
                    </small>
                  )}
                </div>
                <div className="pd-fields">
                  {card.reviewReason && (
                    <small className="pd-scan-review">
                      {reviewLabels[card.reviewReason]} · {card.visibility === 'private'
                        ? '已排除一键授权，请核对范围后手动选择。'
                        : '当前按你的手动选择展示。'}
                    </small>
                  )}
                  {card.quickGranted && (
                    <small>
                      本场已一键授权
                      {card.cueHints && ' · 也可说「' + card.cueHints.replace(/[,，、]/gu, '」「') + '」'}
                    </small>
                  )}
                  <label>
                    展示权限
                    <select
                      value={
                        card.visibility === 'private' && !card.excluded
                          ? 'pending'
                          : card.visibility || 'auto'
                      }
                      onChange={(e) => edit(card, { visibility: e.target.value })}
                    >
                      {card.visibility === 'private' && !card.excluded && (
                        <option value="pending" disabled>
                          待授权 · 仅自己
                        </option>
                      )}
                      <option value="private">仅自己 · 排除一键授权</option>
                      <option value="manual">仅手动</option>
                      <option value="auto">自动展示</option>
                    </select>
                  </label>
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
                    其他说法
                    <input
                      value={card.keywords}
                      maxLength={300}
                      placeholder="用逗号分开多个触发语"
                      onChange={(e) => edit(card, { keywords: e.target.value })}
                    />
                  </label>
                  {!!sections.length && (
                    <label>
                      关联章节
                      <select
                        value={card.sectionId || ''}
                        onChange={(e) => edit(card, { sectionId: e.target.value })}
                      >
                        <option value="">独立原图</option>
                        {sections.map((s, i) => (
                          <option value={s.id} key={s.id}>
                            {s.page ? '第 ' + s.page + ' 页' : '第 ' + (i + 1) + ' 节'} · {s.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    图片来源
                    <input
                      value={card.credit || ''}
                      maxLength={120}
                      placeholder="作者或出处，留在讲者端"
                      onChange={(e) => edit(card, { credit: e.target.value })}
                    />
                  </label>
                  {card.region && card.visibility === 'auto' && (
                    <small className="pd-scan-review">
                      说出带“局部”的完整名称，或填一个与原图和其他选区都不同的说法。同名时不会自动展示。
                    </small>
                  )}
                </div>
                <button
                  type="button"
                  className="pd-remove"
                  title="移除图片"
                  aria-label={'移除图片 ' + (card.title || i + 1)}
                  onClick={() => {
                    setErrors([])
                    onChange(
                      rebuildMaterials(
                        doc,
                        sections,
                        cards.filter((c) => c !== card),
                        outline,
                      ),
                    )
                  }}
                >
                  <Trash2 size={16} />
                </button>
                {zoom === card.id && (
                  <RegionEditor
                    card={card}
                    cancel={() => crop('')}
                    save={(part) => {
                      if (
                        cards.length >= maxCards ||
                        cards.reduce((n, c) => n + c.src.length, part.src.length) > maxImageData
                      ) {
                        setErrors(['已超出容量，请先移除部分图片再另存选区。'])
                        return
                      }
                      const next = keepPrivateCopy(cards, i, part)
                      crop('')
                      onChange({ ...doc, cards: next })
                    }}
                  />
                )}
              </div>
            )
          })}
        </div>
      )}
    </fieldset>
  )
}
