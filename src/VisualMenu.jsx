import { LabButton, VisualLab } from './VisualLab.jsx'
import React from 'react'
import {
  Check,
  Palette,
  Images,
  ChartSpline,
  TrendingUp,
  Smile,
  Clapperboard,
  Leaf,
  Trees,
  ChevronRight,
} from 'lucide-react'
import { canvasMotionModes, styles } from './visuals.js'
import { automaticEconomy, economyMode, setEconomy, subscribePower } from './fieldPower.js'
import { artworks } from './art.js'
import { Artwork } from './Media.jsx'

const view = artworks.find((a) => a.id === 'river').src
export function VisualMenu({ expanded, toggle, visuals, setVisuals, showExample, browse }) {
  const [lab, show] = React.useState(false)
  const economy = React.useSyncExternalStore(subscribePower, economyMode, () => false)
  const auto = React.useSyncExternalStore(subscribePower, automaticEconomy, () => false)
  return (
    <div className="menu-wrap visual-menu">
      <button
        className={'action' + (expanded ? ' picked' : '')}
        aria-label="视觉与素材"
        title="视觉与素材"
        aria-expanded={expanded}
        onClick={toggle}
      >
        <Palette size={17} />
        <span>视觉</span>
      </button>
      {lab && (
        <VisualLab
          theme={visuals.theme}
          motion={visuals.motion}
          apply={(theme) => setVisuals({ theme })}
          close={() => show(false)}
        />
      )}
      {expanded && (
        <div className="popover looks">
          <div className="looks-label">画布风格</div>
          <div className="style-gallery">
            {styles.slice(0, 3).map(({ id, name }) => (
              <button
                key={id}
                className={'look look-' + id}
                aria-pressed={id === visuals.theme}
                onClick={() => {
                  setVisuals({ theme: id })
                  toggle()
                }}
              >
                <div className="swatch">
                  <Artwork alt="" src={view} visuals={{ theme: id }} />
                  <i />
                  <i />
                </div>
                <b>{name}</b>
                {visuals.theme === id && <Check />}
              </button>
            ))}
          </div>
          <hr />
          <LabButton
            theme={visuals.theme}
            open={() => {
              toggle()
              show(true)
            }}
          />
          <button onClick={browse}>
            <Images />
            本地素材库
            <ChevronRight className="link-end" />
          </button>
          {showExample && (
            <button onClick={showExample}>
              <ChartSpline />
              体验图表与插画
              <ChevronRight className="link-end" />
            </button>
          )}
          <hr />
          <div className="looks-label">演讲画布动效</div>
          <div className="canvas-motion-options" role="group" aria-label="演讲画布动效">
            {Object.entries(canvasMotionModes).map(([mode, name]) => (
              <button
                key={mode}
                aria-pressed={mode === (visuals.canvasMotion || 'simple')}
                onClick={() => setVisuals({ canvasMotion: mode })}
              >
                {name}
              </button>
            ))}
          </div>
          {[
            ['emphasis', '突出反复提及的主题', TrendingUp],
            ['reactions', '情绪插画与趣味图', Smile],
            ['scenes', '随讲场景', Trees],
            ['motion', '播放动效与 GIF', Clapperboard],
          ].map(([key, title, Icon]) => (
            <button
              key={key}
              role="switch"
              aria-checked={visuals[key]}
              onClick={() => setVisuals({ [key]: !visuals[key] })}
            >
              <Icon />
              {title}
              <span className={'toggle' + (visuals[key] ? ' on' : '')}>
                <i />
              </span>
            </button>
          ))}
          <button
            role="switch"
            aria-checked={economy}
            disabled={auto}
            title="降低自动跟随的刷新频率和插画分辨率，保留文字与手动操作"
            onClick={() => setEconomy(!economy)}
          >
            <Leaf />
            {auto ? '低耗模式 · 设备自动开启' : '低耗模式'}
            <span className={'toggle' + (economy ? ' on' : '')}>
              <i />
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
