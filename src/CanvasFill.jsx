import React from 'react'
import { unlimited, validImageLimit } from './imageLimits.js'
import { imageProviderName } from './artProvider.js'

// These settings live on the current launch, never on the user's document.
export function PhotoPermission({ files }) {
  return (
    <span>
      DeepSeek 查找实景
      <small>
        用公开地名或物名查 Commons。
        {files ? '本机可辅助筛图，' : ''}你确认后才上屏。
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
  return (
    <section className="canvas-fill" aria-label="原位补图">
      <strong>原位补图</strong>
      <p>
        先显示观点与连线。{documentMode ? '优先放已授权的原图。' : '优先用本地素材。'}
        讲到下一段，前面的图也会补上。
      </p>
      {canSearch && (
        <label>
          <input
            type="checkbox"
            checked={value.photos}
            disabled={disabled}
            onChange={(e) => change({ ...value, photos: e.target.checked })}
          />
          <PhotoPermission files={photoReviewFiles} />
        </label>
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

// This view belongs to the presenter's record panel only.
export function PhotoSuggestions({ items = [], decide, paused }) {
  const [active, choose] = React.useState(null)
  const item = items.find(({ job }) => job === active) || items[0]
  if (!item) return null
  const { job, term } = item
  const index = items.indexOf(item)
  return (
    <section className="photo-review" tabIndex={-1} aria-label="实景候选">
      <header>
        <strong>实景候选 · 仅你可见</strong>
        {items.length > 1 && (
          <button type="button" onClick={() => choose(items[(index + 1) % items.length].job)}>
            下一张 {index + 1}/{items.length}
          </button>
        )}
      </header>
      <div key={job.key}>
        <img src={job.src} alt={'请核对实景是否对应' + term} />
        <b>{term}</b>
        <small>
          {item.visuallyChecked
            ? '本机已初筛，请核对是否为所讲的实物。'
            : '请核对画面主体，名称相似的图片可能有误。'}
        </small>
        <PhotoSource job={job} />
        <footer>
          <button type="button" disabled={paused} onClick={() => decide(job, false)}>
            忽略
          </button>
          <button type="button" disabled={paused} onClick={() => decide(job, true)}>
            放到画布
          </button>
        </footer>
        {paused && <small>处理结束后可选图</small>}
      </div>
    </section>
  )
}
