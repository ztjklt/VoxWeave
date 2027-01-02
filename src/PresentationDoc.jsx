import React, { useRef, useState } from 'react'
import { ImagePlus, LockKeyhole, Trash2, Scan, Check, Crop, ZoomIn } from 'lucide-react'
import { Artwork, readImage } from './Media.jsx'
import { maxCards, maxImageData, maxOutline } from './presentation.js'
import { maxSections } from './presentationMaterials.js'
import { outlineSections, rebuildMaterials } from './presentationImport.js'
import { privateCopy } from './posterPrivacy.js'
import { checkMessage } from './imageReview.js'
import { Preview } from './PresentationGrant.jsx'
import { manualCard, keepPrivateCopy } from './presentationGrant.js'
import { recognizeScan } from './presentationOcr.js'
import { ChapterReview, TermReview } from './PresentationPrep.jsx'
import './presentationDoc.css'

export function ImportIndex({ index, accept, cancel }) {
  const { sections } = index
  const [chosen, choose] = useState(() => new Set(sections.filter((s) => !s.private)))
  const [previous, remember] = useState()
  function toggle(next) {
    remember(chosen)
    choose(next)
  }
  const selected = sections.filter((s) => chosen.has(s))
  const pages = sections.filter((s) => s.page && !s.private).length
  return (
    <section className="pd-index">
      <div className="pd-heading">
        <h3>选择要带入的资料</h3>
        <span role="status" aria-atomic="true">
          {pages ? pages + ' 页 · ' : ''}
          已选 {selected.length} / {sections.length} 项 · {selected.reduce((n, s) => n + s.images.length, 0)} 张图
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
        {previous && <button type="button" onClick={() => {
          choose(previous)
          remember(undefined)
        }}>撤销选择</button>}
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
  const [drawing, setDrawing] = useState(false)
  // Every visible mask must be committed, including a hairline on a
  // large scan. pixelBox rounds masks outwards and selections inwards.
  const valid = !drawing && box && box[0] < box[2] && box[1] < box[3] &&
    (conceal || (box[2] - box[0] >= 0.005 && box[3] - box[1] >= 0.005))
  const ready = !drawing && (box ? valid : areas.length > 0)
  function move(e, finish = false) {
    const drag = start.current
    if (!drag || drag.id !== e.pointerId) return
    const [x, y] = drag.point, [a, b] = point(e)
    setBox([Math.min(a, x), Math.min(b, y), Math.max(a, x), Math.max(b, y)])
    if (finish) {
      start.current = null
      setDrawing(false)
      if (x === a || y === b) say('请拖出有宽度和高度的选区，或撤销这一处。')
    }
  }
  function interrupt(e) {
    if (start.current?.id !== e.pointerId) return
    start.current = null
    setBox(null)
    // Keep saving disabled until the presenter redraws or discards this
    // operation. A partial drag must not silently reduce a privacy mask.
    say('框选已中断，请重新框选或撤销这一处。')
  }
  function crop() {
    if (!ready) return
    if (sample) return save(sample)
    try {
      const copy = privateCopy(image.current, box ? [...areas, box] : areas, conceal)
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
              start.current = null
              setDrawing(false)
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
            if (sample || !e.isPrimary || start.current) return
            say('')
            e.currentTarget.setPointerCapture(e.pointerId)
            start.current = { id: e.pointerId, point: point(e) }
            setDrawing(true)
            setBox(null)
          }}
          onPointerMove={e => move(e)}
          onPointerUp={e => move(e, true)}
          onPointerCancel={interrupt}
          onLostPointerCapture={interrupt}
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
          <button type="button" disabled={!drawing && !box && !areas.length}
            onClick={() => {
              start.current = null
              say('')
              if (!drawing && !box) select(areas.slice(0, -1))
              setBox(null)
              setDrawing(false)
            }}>
            撤销
          </button>
        </>}
        <button type="button" disabled={!ready} onClick={crop}>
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
  chaptersId,
  checks,
  showAll,
  preparing,
}) {
  const { outline, cards, sections } = doc
  const [errors, setErrors] = useState([])
  const [recognized, setRecognized] = useState('')
  const fullText = useRef()
  React.useLayoutEffect(() => {
    if (fullText.current && !sections.length) fullText.current.open = true
  }, [view, sections.length])
  const [zoom, crop] = useState('')
  const [preview, showPreview] = useState(null)
  const present = preview?.doc === doc && view === 'images' && cards.includes(preview.card)
  if (preview && !present) showPreview(null)
  const limited = sections.some(s => s.manualOnly)
  const structured =
    limited || sections.some((s) => s.page || s.private || s.ocrConfidence !== undefined) ||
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
          {limited && <p id={chaptersId + '-note'} className="pd-help">资料含限用章节。请展开各章编辑，以保留原有的授权限制。</p>}
          <ChapterReview
            anchor={chaptersId}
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
                  onChange={(e) => {
                    const value = e.target.value
                    const next = outlineSections(value)
                    if (!next) return setErrors(['最多 ' + maxSections + ' 节，原稿已保留。请分批添加。'])
                    setErrors([])
                    onChange(rebuildMaterials(doc, next, cards, value))
                  }}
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
            <h3>{showAll ? '核对原图' : '本场原图'}</h3>
            <span>
              {showAll ? checks.size + ' / ' + cards.length + ' 张' :
                cards.length + ' / ' + maxCards + ' · 允许展示 ' + cards.filter(c => c.visibility !== 'private').length + ' 张'}
            </span>
            {showAll ? <button type="button" onClick={showAll}>全部原图</button> : (
              <button type="button" disabled={cards.length >= maxCards} onClick={addImages}>
                <ImagePlus size={15} />
                添加图片
              </button>
            )}
          </div>
          <p className="pd-help">
            {showAll ? '点缩略图可在本机放大。' : '新图默认仅自己可见。仅手动需点托盘，自动展示按公开定稿中的图名或唯一说法匹配。'}
            {!preparing && '自动展示也会匹配已有发言。'}
            应用后手选随资料保留，撤销一键授权不影响手选。
          </p>
          {cards.map((card, i) => {
            const reason = checks.get(card)
            if (showAll && !reason) return null
            const section = sections.find((s) => s.id === card.sectionId)
            const message = reason ? chaptersId + '-card-' + i : undefined
            return (
              <div className="pd-row" key={card.id} role="group" aria-label={'第 ' + (i + 1) + ' 张图'}>
                <div className="pd-original">
                  <button
                    type="button"
                    className="pd-view-original"
                    data-card-position={i}
                    aria-haspopup="dialog"
                    aria-describedby={message}
                    aria-label={'查看原图 ' + (card.title || i + 1)}
                    onClick={() => showPreview({ doc, card })}
                  >
                    <Artwork
                      src={card.src}
                      fieldClass="pd-thumb"
                      alt={card.title}
                      visuals={{ motion: false }}
                    />
                    <span><ZoomIn size={13} />{reason ? '图片 ' + (i + 1) + ' · 放大' : '放大核对'}</span>
                  </button>
                  <button type="button" aria-expanded={zoom === card.id}
                    onClick={() => crop(card.id === zoom ? '' : card.id)}>
                    <span><Crop size={13} />选区与遮盖</span>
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
                  {reason && (
                    <small className="pd-scan-review" id={message}>
                      <strong>第 {i + 1} 张图 · </strong>{checkMessage(card, reason)}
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
                      aria-describedby={message}
                      value={
                        card.visibility === 'private' && !card.excluded
                          ? 'pending'
                          : card.visibility || 'auto'
                      }
                      onChange={(e) => edit(card, { visibility: e.target.value })}
                    >
                      {card.visibility === 'private' && !card.excluded && (
                        <option value="pending" disabled>
                          {reason ? '仅自己 · 待核对' : '待授权 · 仅自己'}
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
          {present && <Preview item={preview.card} close={() => showPreview(null)} />}
        </div>
      )}
    </fieldset>
  )
}
