import { exchangeForms } from './gestureSpeech.js'

// A spoken object retains its catalog key. The unit belongs to that
// object, not to a neighboring recipient. The key alone is never a pose.
const props = [
  ['camera','handCamera','台部','相机|照相机|camera'],
  ['book','handBook','本','书|图书|书本|书籍'],
  ['map','handAtlas','张','地图'],
  ['microphone','handMic','支个只','话筒|麦克风|mic|microphone'],
  ['headphones','handHeadphones','副','耳机'],
  ['keyboard','handKeyboard','把个','键盘|keyboard'],
  ['phone','handPhone','部台个','手机'],
  ['fieldRecorder','handRecorder','支','录音笔'],
  ['parcel','handParcel','个件','包裹|快递箱'],
  ['laptop','handLaptop','台','笔记本电脑|手提电脑|laptop'],
]
const nouns = new Map(props.flatMap(([id,pose,units,terms]) =>
  terms.split('|').map(term=>[term,{id,pose,units}])))
const poses = new Set(props.map(([,pose])=>pose))
export const isPassedProp = id => poses.has(id)
export const carriedProp = word => nouns.get(word.normalize('NFKC').toLowerCase())
const person = '(?<to>\\p{Script=Han}{1,7}?)'
const item = '(?:(?:[这那]一?|一)?(?<unit>[台部张本副支把个只件]))?[ 　]{0,2}(?<noun>'+[...nouns.keys()].join('|')+')[ 　]{0,2}'
const counted = new RegExp('^(?=[这那一])'+item+'[。！.!]?$','iu')

// A whole, counted noun can stand on its own. Never infer the hands of
// a giver or a receiver, or promote a bare one-character shelf word.
export function countedProp(label) {
  const match=counted.exec(label)
  if (!match?.groups.unit) return
  const {noun,unit}=match.groups
  const prop=carriedProp(noun)
  if (prop?.units.includes(unit)) return {id:prop.id,word:noun}
}

const forms = exchangeForms(item,'(?:转交|递|交)',person,'还').map(s=>new RegExp(s+'了?[。！.!]?$','iu'))

// Parse only the public span. The caller separately verifies both people,
// tense, ownership, and the same predicate in any longer source.
export function propExchange(label) {
  if (typeof label!=='string' || label.length>39 || !/[递交还接拿]/u.test(label)) return
  // Folding these letters keeps one UTF-16 unit per glyph. The cue
  // and its highlight must still use the speaker's original letters.
  const probe = label.replace(/[Ａ-Ｚａ-ｚ]/gu,c=>c.normalize('NFKC'))
  for (const pattern of forms) {
    const m=pattern.exec(probe)
    if (!m) continue
    const {unit,to}=m.groups
    const start=probe.indexOf(m.groups.noun,m.index)
    const noun=label.slice(start,start+m.groups.noun.length)
    const prop=carriedProp(noun)
    if (!prop || (unit && !prop.units.includes(unit)) || label.indexOf(noun)!==label.lastIndexOf(noun)) continue
    const word=label.slice(m.index,m.index+m[0].length).replace(/[。！.!]$/u,'')
    return {id:prop.pose,subject:prop.id,word,to,noun}
  }
}

// Already illustrated exchanges use their own scene key and the entire
// predicate. A completed catch must not start a new offer on the next card.
const scenes = new Map([
  ['waterHandoff','(?:[这那]一?|一)?杯水','递'],
  ['petalOffer','(?:[这那]一?|一)?束鲜?花','递'],
  ['wrenchHandover','(?:(?:[这那]一?|一)?把)?扳手','[递交]'],
  ['keyLoopPass','(?:(?:[这那]一?|一)?[把串])?(?:房门|门|车)?钥匙','[递交]'],
].map(([id,object,verb])=>[id,exchangeForms(object,verb).map(s=>new RegExp(s+'(?=了?[。！.!]?$)','u'))]))
export const exchangeScene = id => scenes.has(id)
export function sceneExchange(text) {
  if (typeof text!=='string' || text.length>40 || !/杯水|束鲜?花|扳手|钥匙/u.test(text) || !/[接拿递交]/u.test(text)) return
  for (const [id,patterns] of scenes) {
    for (const pattern of patterns) {
      const m=pattern.exec(text)
      if (m) return {id,word:m[0],to:m[1]}
    }
  }
}
