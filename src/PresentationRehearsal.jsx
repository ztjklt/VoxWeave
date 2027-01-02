import React, { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { microphone } from './studioMicrophone.js'
import { inputNotice } from './inputStartup.js'
import { beginRehearsal } from './presentationRehearsal.js'
import { presentationHints } from './presentationMaterials.js'

export function Rehearsal({ doc, manualHints, services, busy, wait, value, change, children }) {
  const capture = useRef()
  const [provider, select] = useState('whisper')
  const [approval, approve] = useState()
  const [phase, setPhase] = useState('')
  const [input, setInput] = useState('连接中')
  const opening = inputNotice(input)
  const [notice, note] = useState('')
  const [heard, raw] = useState('')
  const [draft, partial] = useState('')
  const [words, connected] = useState()
  const [fromMic, actual] = useState(false)
  const hints = presentationHints(doc, manualHints)
  const cloud = provider === 'aliyun'
  const enabled =
    !!services &&
    (services.whisper || services.aliyun) &&
    ['127.0.0.1', 'localhost'].includes(location.hostname)
  const agreed = approval?.hints === hints && approval.doc === doc
  useEffect(() => () => capture.current?.cancel(), [])
  function clear() {
    raw('')
    partial('')
    connected()
    note('')
    actual(false)
  }
  function cancel() {
    capture.current?.cancel()
    capture.current = null
    setPhase('')
    wait('')
    clear()
    change('')
  }
  function start() {
    if (!enabled || !services[provider] || busy || capture.current || (cloud && !agreed)) return
    clear()
    approve()
    wait('麦克风预检中')
    setPhase('connecting')
    setInput('连接中')
    actual(true)
    change('')
    let final = '',
      heard = ''
    capture.current = beginRehearsal({
      service: provider,
      hints,
      open: microphone,
      onInput: setInput,
      approved: agreed,
      report(item) {
        if (item.state) setPhase(item.state)
        if (item.decoding?.connected) connected(item.decoding.hotwords || [])
        if (item.restricted) {
          partial('')
          note('私密或待核的语句已跳过。')
        }
        if (item.partial) partial(item.partial)
        if (item.final) {
          partial('')
          final += item.final
          heard += item.heard || item.final
          raw(heard === final ? '' : heard)
          change(final)
        }
      },
      finish(error) {
        capture.current = null
        partial('')
        setPhase('')
        wait('')
        if (error) note(error)
        else if (!final) note('未收到可用定稿，请重试或输入一句。')
      },
    })
  }
  return (
    <>
      <label>
        {fromMic ? '试音定稿 · 仅自己可见' : '试触发 · 本机文字匹配，未收音'}
        <input
          aria-label="试触发"
          value={value}
          disabled={!!busy}
          maxLength={500}
          onChange={(e) => {
            clear()
            change(e.target.value)
          }}
          placeholder="输入一句现场会说的话，例如 现在看蓝色初稿"
        />
      </label>
      {children}
      {enabled && (
        <div className="pd-audio">
          <div>
            <select
              aria-label="试音识别服务"
              disabled={!!busy}
              value={provider}
              onChange={(e) => {
                select(e.target.value)
                approve()
                clear()
                change('')
              }}
            >
              <option value="whisper">本机 Whisper{services.whisper ? '' : ' · 未就绪'}</option>
              {services.aliyun && <option value="aliyun">阿里百炼 · 云端</option>}
            </select>
            {!phase ? (
              <button
                type="button"
                disabled={!!busy || !services[provider] || (cloud && !agreed)}
                onClick={start}
              >
                <Mic size={14} />
                试说一句
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => capture.current?.stop()}
                  disabled={phase !== 'listening'}
                >
                  <Square size={13} />
                  {phase === 'listening' ? opening?.action || '停止收音' : phase === 'connecting' ? '连接中…' : '等待定稿…'}
                </button>
                <button type="button" onClick={cancel}>
                  取消试音
                </button>
              </>
            )}
            <small>最多 10 秒 · 不写入画布或存档</small>
          </div>
          {cloud && !phase && (
            <label className="pd-probe-grant">
              <input
                type="checkbox"
                checked={agreed}
                disabled={!!busy}
                onChange={(e) => approve(e.target.checked ? { doc, hints } : undefined)}
              />
              允许本次试音将声音和选中词发送至阿里百炼，按量计费
            </label>
          )}
          {phase === 'listening' && (
            <p role="status">{opening ? opening.title + '。' + opening.detail
              : draft ? '临时听写 · ' + draft : '可以讲话了，请说一句…'}</p>
          )}
          {words && <p>百炼已连接 · 本次即时热词 {words.join('、') || '无'}</p>}
          {heard && <p>原始听写 · {heard}</p>}
          {notice && <p role="status">{notice}</p>}
        </div>
      )}
    </>
  )
}
