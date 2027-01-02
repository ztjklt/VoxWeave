import React from 'react'
import { Expand, Check, X } from 'lucide-react'
import { ModalLayer } from './ModalLayer.jsx'
import { photoOptions } from './engine/canvasFill.js'
import { unlimited, validImageLimit } from './imageLimits.js'
import { imageProviderName } from './artProvider.js'

// These settings live on the current launch, never on the user's document.
export function PhotoPermission({ files }) {
  return (
    <span>
      DeepSeek 查找实景
      <small>
        用公开地名或物名查 Commons。{files ? '本机可辅助筛图。' : ''}
      </small>
    </span>
  )
}

export function ImageLimit({ label, value, change, disabled, used = 0 }) {
  const custom = value !== unlimited
  const valid = validImageLimit(value)
  return (
    <div className="canvas-fill-count">
      <label>
        {label}上限
        <select
          aria-label={'本场' + label + '上限'}
          disabled={disabled}
          value={custom ? 'custom' : unlimited}
          onChange={(e) => change(e.target.value === unlimited ? unlimited : '')}
        >
          <option value={unlimited}>不限次数</option>
          <option value="custom">自定义</option>
        </select>
      </label>
      {custom && (
        <label>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            placeholder="次数"
            aria-label={'本场' + label + '次数'}
            disabled={disabled}
            value={value}
            aria-invalid={!valid}
            onChange={(e) => change(e.target.value === '' ? '' : e.target.valueAsNumber)}
          />
          次
        </label>
      )}
      {!valid ? (
        <small role="alert">请输入正整数</small>
      ) : (
        <small>
          已用 {used} 次，含失败{custom && used >= value && ' · 已达上限'}
        </small>
      )}
    </div>
  )
}

export function CanvasFill({
  offer,
  canSearch,
  disabled,
  value,
  change,
  session,
  documentMode,
  photoReviewFiles,
}) {
  const name = offer && imageProviderName(offer.provider)
  const draw = value.draw && !!offer && value.draw === offer.provider
  const modeHint = React.useId()
  const automatic = value.photoMode === 'auto'
  return (
    <section className="canvas-fill" aria-label="原位补图">
      <strong>原位补图</strong>
      <p>
        先显示观点与连线。{documentMode ? '优先放已授权的原图。' : '优先用本地素材。'}
        讲到下一段，也能把图补到原处。
      </p>
      {canSearch && (
        <div className="canvas-fill-photo">
          <label>
            <input
              type="checkbox"
              checked={value.photos}
              disabled={disabled}
              aria-describedby={value.photos ? modeHint : undefined}
              onChange={(e) => change({ ...value, photos: e.target.checked })}
            />
            <PhotoPermission files={photoReviewFiles} />
          </label>
          {value.photos && (
            <>
              <select
                aria-label="实景上屏方式"
                aria-describedby={modeHint}
                disabled={disabled}
                value={automatic ? 'auto' : 'manual'}
                onChange={(e) => change({ ...value, photoMode: e.target.value })}
              >
                <option value="auto">自动</option>
                <option value="manual">手选</option>
              </select>
              <small id={modeHint} role="status">
                {automatic
                  ? '本场只需授权一次。来源和主体都核对通过才自动补到原处，拿不准就跳过，不打断讲解。'
                  : '候选图仅你可见，手选后才上屏。'}
              </small>
            </>
          )}
        </div>
      )}
      {canSearch && value.photos && (
        <ImageLimit
          label="搜实景"
          value={value.photoLimit}
          used={session.photoJobs?.length}
          disabled={disabled}
          change={(photoLimit) => change({ ...value, photoLimit })}
        />
      )}
      {offer && (
        <label>
          <input
            type="checkbox"
            checked={!!draw}
            disabled={disabled}
            onChange={(e) => change({ ...value, draw: e.target.checked ? offer.provider : null })}
          />
          <span>
            {name} 补示意图
            <small>向 {name} 发送公开画面描述和画风，生成的插画会标明来源。</small>
          </span>
        </label>
      )}
      {offer && draw && (
        <ImageLimit
          label="生图"
          value={value.limit}
          used={session.artJobs?.length}
          disabled={disabled}
          change={(limit) => change({ ...value, limit })}
        />
      )}
      {!canSearch && !offer && <p>启用本机服务并配置配图模型后可开启。</p>}
      {(canSearch || offer) && <p>设置仅本场有效，手动与自动请求合计。按量计费，随时可关闭。</p>}
    </section>
  )
}

export function PhotoSource({ job }) {
  if (!job.source) return null
  return (
    <details className="photo-source">
      <summary>来源与许可</summary>
      <small>{job.title}</small>
      <small>{job.credit}</small>
      <span>{job.source}</span>
    </details>
  )
}

const photoHints = {
  detail: '说明提到了局部或内部，请确认能看清主体。',
  distance: '主体可能在远处，请确认缩小后仍能认出。',
  nearby: '可能拍的是周边，请核对画面主体。',
}

function PhotoReviewCard({ item, decide, paused }) {
  const { job, term } = item
  const { other, cue, otherCue, otherChecked } = photoOptions(item) || {}
  const [picked, pick] = React.useState(null)
  const [zoom, show] = React.useState(null)
  const second = !!other && picked === other
  const selected = second ? other : job
  const hint = photoHints[second ? otherCue : cue]
  const checked = second ? otherChecked : item.visuallyChecked
  const label = term + (other ? ' · 图 ' + (second ? 2 : 1) : '')
  return (
    <div>
      <strong className="photo-subject" aria-live="polite">{label}</strong>
      <button className="photo-preview" type="button" aria-label={'放大查看' + label}
        onClick={() => show(selected)}>
        <img src={selected.src} alt={'核对画面是否对应' + term} />
        <Expand size={22} aria-hidden="true" />
      </button>
      {other && (
        <div className="photo-choices" role="group" aria-label={'比较' + term + '的实景'}>
          {[job, other].map((view, i) => (
            <button type="button" key={view.source} aria-pressed={selected === view}
              onClick={() => pick(view)}>
              <img src={view.src} alt="" />
              图 {i + 1}
              {selected === view && <Check size={14} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
      <small className="photo-hint">{second && !checked && '待核对。'}{hint || (checked
        ? '本机已初筛，请确认缩小后能看清主体。'
        : '请核对画面主体，名称相似的图片可能有误。')}</small>
      <PhotoSource job={selected} key={selected.source} />
      <footer>
        <button type="button" disabled={paused} onClick={() => decide(job, false)}>
          只留文字
        </button>
        <button type="button" disabled={paused} onClick={() => decide(job, true, selected)}>
          放到画布
        </button>
      </footer>
      {paused && <small>处理结束后可选图</small>}
      {zoom === selected && (
        <ModalLayer label={'核对实景 · ' + label} close={() => show(null)}>
          <section className="photo-enlarged">
            <header>
              <strong>{label} · 仅你可见</strong>
              <button type="button" data-initial-focus="" aria-label="关闭放大预览" onClick={() => show(null)}>
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <img src={selected.src} alt={'实景候选 · ' + label} />
            <small>{selected.credit}</small>
          </section>
        </ModalLayer>
      )}
    </div>
  )
}

// This view belongs to the presenter's record panel only.
export function PhotoSuggestions({ items = [], decide, paused }) {
  const [active, choose] = React.useState(null)
  const item = items.find(({ job }) => job === active) || items[0]
  if (!item) return null
  const index = items.indexOf(item)
  return (
    <section className="photo-review" tabIndex={-1} aria-label="实景候选">
      <header>
        <strong>实景候选 · 仅你可见</strong>
        {items.length > 1 && (
          <button type="button" onClick={() => choose(items[(index + 1) % items.length].job)}>
            下一主题 {index + 1}/{items.length}
          </button>
        )}
      </header>
      <PhotoReviewCard key={item.job.key} item={item} decide={decide} paused={paused} />
    </section>
  )
}
