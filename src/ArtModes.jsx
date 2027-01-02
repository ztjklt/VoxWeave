import React, { useState } from 'react'
import { BookOpen, Images, ChevronRight } from 'lucide-react'
import { routeDefaults, serverAvailable } from './ai.js'
import { accountScope, requestAccounts } from './accountScope.js'
import {
  drawingAllowed, drawingOffer, imageProviderName, initialIllustration, photoChoice, photoModeLabel,
} from './artProvider.js'
import { imageLimitLabel } from './imageLimits.js'
import { Illustrate } from './Illustrate.jsx'
import { presentationHintList } from './presentationMaterials.js'
import { termBudget } from './terms.js'
import { releaseRecommendations } from './presentationGrant.js'
import { launchArt } from './presentation.js'
import './artModes.css'

// The choice belongs to this form. Sample and archive launchers bypass it.
export function useArtChoice(status, visuals, manualHints = '', speech, preferredWriter, exploreChoice) {
  const [tab, select] = useState('')
  const [choice, setLibrary] = useState()
  const [doc, setDoc] = useState()
  const [docFill, setDocFill] = useState()
  const [prepared, activate] = useState(false)
  const writer = preferredWriter || routeDefaults(status || {}).writer
  const [notice, inform] = useState('')
  const previous = React.useRef()
  const changedAccount = React.useRef(false)
  const services =
    !serverAvailable || routeDefaults(status || {}).art === 'local'
      ? []
      : ['openai', 'gemini', 'deepseek'].filter((id) => status?.[id])
  const offer = drawingOffer(services, routeDefaults)
  const library = choice ?? initialIllustration(services, offer)
  const paused = !prepared && exploreChoice === false
  // Applying a document resumes the canvas. It must not resume paid defaults.
  // Respect an explicit choice made in the library during this same pause.
  const [chosenWhilePaused, markChoice] = useState(false)
  React.useLayoutEffect(() => { if (!paused) markChoice(false) }, [paused])
  const pauseFill = paused && !chosenWhilePaused
  const name = offer ? imageProviderName(offer.provider) : '云端'
  const canDraw =
    !!offer && library?.artGrant?.provider === offer.provider && drawingAllowed(library, routeDefaults)
  const options = launchArt(prepared ? { presentation: doc } : library, canDraw && !paused)
  const fill = prepared ? docFill : library
  const search = photoChoice(services.includes('deepseek') && fill)
  const { photos } = search
  const grant = prepared ? docFill?.grant : canDraw && library?.artGrant
  const approved = grant && grant.provider === offer?.provider
  function release() {
    if (!doc && !choice && !changedAccount.current) return
    setDoc((old) => releaseRecommendations(old))
    setDocFill(undefined)
    setLibrary((old) => ({ ...old, artLimit: 0, artGrant: null, photos: false, photoMode: undefined }))
    inform('服务已切换，手选项保留。一键授权和云端补图需重新确认。')
  }
  React.useLayoutEffect(() => {
    const now = { speech, writer, art: offer?.provider }
    const last = previous.current
    previous.current = now
    if (last && last.art !== now.art) release()
    else if (last && doc && (last.speech !== speech || last.writer !== writer)) {
      setDoc((old) => releaseRecommendations(old))
      inform('听写或观点服务已切换，资料的一键授权需重新确认。配图设置已保留。')
    }
    return accountScope.listen((changed) => {
      const uses = [
        speech,
        ...requestAccounts('outline', { provider: writer }),
        grant?.provider,
        photos && 'deepseek',
      ]
      if (changed.some((p) => uses.includes(p))) {
        changedAccount.current = true
        release()
      }
    })
  })
  if (!paused && (photos || approved)) {
    options.startFill = {
      ...search,
      photoLimit: fill.photoLimit,
      grant: approved ? offer : null,
      limit: prepared ? docFill.limit : library?.artLimit,
    }
    options.startExploring = true
  }
  const summary =
    options.startFill &&
    [
      approved && name + ' 生图' + imageLimitLabel(options.startFill.limit),
      photos && 'DeepSeek 搜实景' + imageLimitLabel(fill.photoLimit) + ' · ' + photoModeLabel(search.photoMode),
      '按量计费',
    ]
      .filter(Boolean)
      .join(' · ')
  const automatic = prepared && doc.cards.filter((c) => !c.visibility || c.visibility === 'auto').length
  const list = prepared ? presentationHintList(doc, manualHints) : null
  const skipped = prepared
    ? (list.withheld || 0) + list.exceeded.length + termBudget(list.hints).excluded.length
    : 0
  const buttons = (
    <div className="art-modes" role="group" aria-label="配图方式">
      <button type="button" aria-pressed={!prepared} onClick={() => select('library')}>
        <Images size={16} /> 即兴配图 <ChevronRight size={13} />
      </button>
      <button type="button" aria-pressed={prepared} onClick={() => select('presentation')}>
        <BookOpen size={16} /> 备用文档 <ChevronRight size={13} />
      </button>
      <small>
        {prepared
          ? [
              doc.sections?.length && doc.sections.length + ' 节',
              doc.terms?.filter((t) => t.selected).length &&
                doc.terms.filter((t) => t.selected).length + ' 个专名',
              automatic ? automatic + ' 张自动展示' : doc.cards.length + ' 张原图',
              summary,
              skipped && skipped + ' 项未作即时热词',
            ]
              .filter(Boolean)
              .join(' · ')
          : summary ||
            (options.autoArt === false
              ? '自动配图已关闭'
              : paused && (photos || approved)
                ? '开启无限画布后可按设置补图'
                : '素材库 · 云端补图未开启')}
      </small>
      {notice && <small role="status">{notice}</small>}
    </div>
  )
  const dialog = tab && (
    <Illustrate
      preparing
      initialTab={tab}
      prepared={prepared}
      resumeCanvas={paused}
      visuals={visuals}
      session={{
        ...library,
        ...(prepared && { artGrant: docFill?.grant, artLimit: docFill?.grant ? docFill.limit : 0 }),
        ...(pauseFill && { artGrant: null }),
        canvasFill: { ...(pauseFill ? { photos: false } : search), photoLimit: fill?.photoLimit },
        manualHints,
        speech,
        writer,
        outline: [],
        records: [],
        title: '',
      }}
      services={services}
      presentation={doc}
      rehearsalServices={status}
      saveDoc={(value, access) => {
        inform('')
        setDocFill(access)
        setDoc(value)
        activate(!!value)
        setLibrary((old) => ({ ...old, artLimit: 0, artGrant: null, photos: false, photoMode: undefined }))
        select('')
      }}
      setLibrary={(library, autoArt, access) => {
        inform('')
        markChoice(paused)
        setDocFill(undefined)
        setDoc((old) => releaseRecommendations(old))
        setLibrary({
          library,
          autoArt,
          artLimit: access?.grant ? access.limit : 0,
          artGrant: access?.grant,
          ...photoChoice(access),
          photoLimit: access?.photoLimit,
        })
        activate(false)
        select('')
      }}
      close={() => select('')}
    />
  )
  return {
    options,
    confirmAccount(limit) {
      if (!changedAccount.current) return true
      const cost =
        limit === undefined
          ? ''
          : limit
            ? '本场实时观点上限 ' + limit + ' 次。'
            : '本场实时观点不设次数上限。'
      if (!window.confirm('服务账号已变更。确认使用当前账号按本场设置发送？' + cost + '云端调用可能计费。'))
        return false
      changedAccount.current = false
      return true
    },
    prepared,
    automatic: automatic || 0,
    withheld: list?.withheld || 0,
    exceeded: list?.exceeded || [],
    buttons,
    dialog,
    hints: prepared ? list.hints : manualHints.trim(),
  }
}
