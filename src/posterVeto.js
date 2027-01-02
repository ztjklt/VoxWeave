// A veto, never a source of display permission. An error *in* the picture,
// a quotation, a hypothetical or a question is not a command to take it down.
const ban = '(?:别|不要|不用|不许|不准|不允许|禁止|不得|请勿)'
const modifier = '(?:再|继续|直接)'
const prohibit = ban + modifier + '?(?:对外)?'
const display = '(?:展示|显示|播放|放映|公开|投屏|上屏|投|放出来|放上去|投上去|(?:投|放)(?:到|在)(?:大屏幕?|屏幕|画布|投影幕?)上?)'
const direct = new RegExp('^(?:请|麻烦)?(?:现在|马上|暂时|先)?(?:' +
  prohibit + '(?:[把将]#' + display + '|' + display + '#)|' +
  '(?:把|将)?#(?:先|现在|马上|暂时)?' + prohibit + display + ')(?:了|吧)?$', 'u')

// A replaceable prefix can be public before its verb is recognizable.
// These forms only delay the caption of a turn beside an actual poster.
// They never supply an object, grant, clock edge or completed restriction.
const preface = '(?:请|麻烦)?(?:先|现在|马上|暂时)?'
const subject = '(?:刚才的?|刚刚的?)?[这那]一?[张幅页]?(?:原图?|图片?|照片?|截图?|图表?)?'
const pointing = '(?:[把将]?' + subject + ',?' + preface + ')?'
const firstWords = /^(?:请|麻烦?)?(?:先|暂时?|马上?|现在?)?$/u
const stopStart = new RegExp('^' + preface + pointing +
  '(?:不(?:要|用|许|准|允许?|得)?|别|禁止?|请勿)(?:再|继续?|直接?)?(?:对外?)?$', 'u')
const stopObject = new RegExp('^' + preface + '(?:' + prohibit + ')?' +
  '(?:[把将]|[把将]?(?:刚[刚才]?的?|' + subject + ',?(?:请|麻烦?)?))$', 'u')
const bannedPicture = ban + '[把将](?:刚才的?|刚刚的?)?[这那]一?[张幅](?:原图|图片|照片|截图|图表|图)'
const modifiedPicture = bannedPicture + '(?:' + modifier + '(?:对外)?|对外)'
const modifierStart = new RegExp('^' + preface + bannedPicture + '(?:再|继续?|直接?)?(?:对外?)?$', 'u')
const displayStart = new RegExp('^' + preface + '(?:' + pointing + prohibit +
  '|' + prohibit + '[把将]' + subject + '|' + modifiedPicture +
  ')(?:[展显播公上]|[投放](?:出|上|[到在](?:大屏幕?|大|屏幕?|画布?|投影幕?)?)?|' + display + ')$', 'u')
const removeStart = new RegExp('^' + preface + pointing +
  '(?:撤[下回掉除]?|收起?|关[闭掉]?|拿掉?|移除?|隐藏?)$', 'u')
const unfinishedDisplay = new RegExp('^' + preface + prohibit + display +
  '(?:[这那]一?[张幅页]?(?:原|图|照|截)?)?$', 'u')

export function posterCaptionPrefix(text) {
  if (typeof text !== 'string' || !text || text.length > 64) return false
  const line = compact(text)
  return !!line && (firstWords.test(line) || stopStart.test(line) || stopObject.test(line) ||
    modifierStart.test(line) || displayStart.test(line) || removeStart.test(line) || unfinishedDisplay.test(line))
}

export function pendingPosterBan(packet, preceding) {
  if (packet?.private !== true || !packet.id || packet.replace !== true || packet.screenPending ||
      packet.replayed || packet.checking || packet.imported || packet.review || packet.screenNext !== undefined ||
      packet.warning || packet.heard || packet.speakerReview || 'final' in packet ||
      typeof packet.partial !== 'string' || packet.partial.length > 64) return false
  return !posterContext(preceding) && (unfinishedDisplay.test(compact(packet.partial)) ||
    withdrawLastPoster(packet.partial))
}

// A 把/将 object can precede the display modifier. Protect the complete
// prohibition even before a card is known. This is a prompt only, never
// a new reading of withdrawLastPoster or a source of display authority.
const modifiedDisplay = new RegExp('^' + preface + modifiedPicture + display + '(?:了|吧)?$', 'u')

// Presenter prompt only. A pronoun or a pause immediately before the
// object may refer to the visible original, but never authorizes a veto.
export function askAboutPoster(text) {
  if (typeof text !== 'string' || text.length > 64) return false
  const line = text.normalize('NFKC').replace(/[ \t]/gu, '').replace(/[。!]$/u, '')
  if (modifiedDisplay.test(line)) return true
  if (line.includes('#') || !/(?:展示|显示|投屏|上屏|放映|[投放](?:到|在)(?:大屏幕?|屏幕|画布|投影幕?))/u.test(line))
    return false
  const ref = /(?:(?:大屏幕?|屏幕|画布|投影幕?)上的?)?(?:[这那]一?[张幅](?:原图|图片|照片|截图|图表|图)?|它)/u
  const request = line.replace(ref, '#').replace(/^#(?:,(?:请|麻烦)?|请|麻烦)/u, '#')
    .replace(/,#(?=(?:了|吧)?$)/u, '#')
  return direct.test(request) && !withdrawLastPoster(text)
}

export function withdrawLastPoster(text) {
  if (typeof text !== 'string' || text.length > 64 || !/[图照页]/u.test(text)) return false
  const line = text.normalize('NFKC').replace(/[ \t]/gu, '').replace(/[。!]$/u, '')
    .replace(/^(?:刚才|刚刚|前面)?(?:我|我们)?(?:说|讲|放|选)(?:错|反)了?[,。]/u, '')
  const ref = /(?:刚才的?|刚刚的?)?[这那]一?(?:[张幅](?:原图|图片|照片|截图|图表|图)|页(?:原图|图片|图)?)/u.exec(line)
  if (!ref) return false
  // In a prohibition, 了 is often the end of a spoken request. Never
  // strip it from a report of an already completed removal (撤下了).
  const request = line.replace(ref[0], '#').replace(/((?:不要|别|不用)(?:再|继续)?(?:(?:把|将)#)?(?:展示|显示|播放|放|放出来|放上去|投上去|投屏|上屏|公开)#?)了$/u, '$1')
  // A pause or a courtesy word can follow the object when it opens the
  // entire sentence. Do not remove punctuation inside any other clause.
  const order = request.replace(/^#(?:,(?:请|麻烦)?|请|麻烦)/u, '#')
  // Require a literal picture reference for this broader set of display
  // verbs. In particular a page, a vote and a reported inability to display
  // are not permission to retire another utterance's evidence.
  if (/[图照]/u.test(ref[0]) && direct.test(order)) return true
  return /^(?:请|麻烦)?(?:先|现在|马上)?(?:撤[下回掉除]|拿掉|移除|隐藏|收起|关掉|关闭)#吧?$/u.test(request) ||
    /^(?:请|麻烦)?(?:先|现在|暂时)?(?:别|不要|不再|不用|不)(?:再|继续)?(?:(?:展示|显示|播放|放|投屏|公开)#|(?:把|将)#(?:展示|显示|播放|放出来|放上去|投上去|投屏|上屏|公开))吧?$/u.test(request) ||
    /^(?:请|麻烦)?(?:先|现在|马上)?(?:把|将)?#(?:先|现在|马上)?(?:放错了|选错了)吧?$/u.test(request) ||
    /^(?:请|麻烦)?(?:先|现在|马上)?(?:把|将)?#(?:先|现在|马上|暂时)?(?:撤[下回掉除]|拿掉|移除|隐藏|收起(?:来)?|关掉|关闭|(?:不要|别|不用|不再|不)(?:再|继续)?(?:展示|显示|播放|放|投屏|上屏|公开))吧?$/u.test(order)
}

// Read only the unfinished direction at the end of the preceding turn.
// Quoting an example and moving to another subject both break a deictic
// withdrawal. Only a quote can qualify an incoming display imperative.
const leading = /^(?:接下来|接着|下面|以下|现在|下一句|马上|我们?|请|先|再|来|给大家|要|会|将|就){0,6}/u
const readAloud = /^(?:引用|引述|朗读|照读|照念|念|读|听|复述|转述)(?:一下|一遍)?(?:接下来|下面|以下)?(?:对方|同事|老师|讲者)?[这那一]?[段句条个]?(?:话|引文|引语|原文|原句|原话|原声|台词|例句|例子|要求|口令|指令|逐字稿)$/u
const example = /^(?:举(?:一?个)?例子?(?:来说|说明)?|比如(?:说)?|例如)$/u
// Strip possessors only inside the speech lead-in, never from a page
// name or the command itself. A report about a finished quote is not a lead-in.
const possessor = /(?:[他她我]们?|别人|有人|同事|对方|老师|主持人|主讲人|讲者|[这那][句段]话?)(?:刚才|当时|之前|曾经)?的/gu
const readingMode = /^(?:[他她]们?|讲者|对方|主持人)?(?:按照?|照着?|根据)(?:原文|原话|原句|台词|文本|剧本|稿子?|逐字稿)(?:来)?(?:读|念|朗读|复述|转述)(?:道|一下|一遍)?$/u
const readForOthers = /^(?:[他她]们?|有人|讲者|对方|同事|主持人)(?:要求|请|让|叫)我们?(?:来)?/u
const roleplay = /^(?:(?:模拟|演练|假想)(?:一下|一遍)|(?:做|作|打|设|提出)(?:一?个)?(?:假设|假想|比方)|(?:假设|假如|比如)(?:一下|说)?|(?:模仿|学)(?:一下)?(?:[他她我]们?|别人|老师|讲者|主持人)(?:的)?(?:话|语气|口气|说法|声音|说话))$/u
const description = /^(?:这[句段]话?)?(?:只?是|为)(?:一?[个段句条])?(?:引文|引语|台词|原话|原文|原句|原声|逐字稿|例句|例子|口令|指令|假设)$/u
const attributed = /^(?:[他她我]们?的|这[句段条])?(?:原文|原句|原话|例句|口令|台词|指令|意思)(?:如下|是(?:这样的)?|为)$/u
const reported = /^(?:主持人|主讲人|讲者|老师|对方|有人|同事|朋友|同学|观众|旁人|[他她]们?)(?:刚才|当时|之前|曾经)?(?:就|是)?(?:这么|这样)?(?:(?:轻声|小声|低声|悄悄|随口)地?)?(?:说过?|说道|问(?:道|过|我(?:们)?)?|讲|要求|提醒)的?$/u
// A denial or question can end exactly at the verb introducing the
// words. It can withhold the next request, never grant the current one.
const disputedSpeech = /^(?:(?:[你您我他她]们?|对方|有人)?(?:刚才|刚刚)?(?:并?没(?:有)?|并未|并非|不是|是不是|有没有)|谁|(?:假如|假设|如果)我们?)(?:说过?|要求|让|叫)(?:[你您我他她]们?)?$/u
const redirect = /^(?:接下来|现在|下面|然后)(?:我们?)?(?:先|再|来)?(?:换(?:一?[个张页幅]|到)(?:话题|主题|图|照片|图片)?|转到另一个话题|说点别的)$/u
const unfinishedBan = /^(?:请|麻烦)?(?:先|现在|暂时)?(?:别|不要|不许|不得|禁止|不用|请勿)(?:再|继续)?(?:对外)?(?:显示|展示|放映|公开|出示|投屏|播放)(?:[这那]一?(?:[张幅](?:原|照|截)?)?)?$/u

function reportedLead(end, act) {
  return disputedSpeech.test(end) || reported.test(end) ||
    reported.test(act.replace(/^(?:假设|假如|如果|比如|例如)/u, ''))
}

// Test one complete clause. Looking at the last subclause is useful for
// withholding the next utterance, never for permitting the current image.
function quoteLead(end, aside = false) {
  const speech = end.replace(possessor, '')
  const act = speech.replace(leading, '')
  // Ongoing narration is a lead-in only with a forward object.
  const reading = act.replace(readForOthers, '').replace(/^在(?=.{1,6}(?:下面|以下|接下来))/u, '')
  return readAloud.test(reading) || readingMode.test(act) || roleplay.test(end.replace(leading, '')) ||
    example.test(act) || description.test(act) || attributed.test(speech) ||
    (!aside && reportedLead(end, act))
}

export function posterContext(text, preceding) {
  if (typeof text !== 'string' || !text) return
  const line = text.slice(-160).normalize('NFKC').replace(/[ \t]/gu, '').replace(/[,。.!?;:…“「『"‘']+$/u, '')
  // ASR sometimes drops the pause between a picture name and the lead-in.
  const end = line.split(/[,。.!?;:\r\n]|(?<=[图照表页片])(?=接下来|下面|下一句|现在|我来)/u).at(-1)
  if (quoteLead(end)) return 'quote'
  // A cited command can arrive as “原话如下 / 请看 / …图”. Keep
  // only the unfinished prohibition for its object, never the words.
  if (unfinishedBan.test(end) || (preceding === 'quote' && quotedFragment(text))) return 'withheld'
  if (redirect.test(end)) return 'redirect'
}

// Distinguish an independent speech topic from a qualification of the
// preceding request. These clauses never supply a name or permission.
const discourseStart = /^(?:我们?|大家|今天|现在|下面|接下来|请|正在|要|来|已经|并|暂时|先){0,5}/u
const discourseAction = /^(?:没有|没|不是|并非|不宜|不再|暂停|停止)?(?:引用|引述|转述|复述|讨论|讲解|核对|朗读|读完|补充|说)(?:任何|一段|一句|这段|这句|一?个)?(?:引语|引文|原文|原话|原句|台词|举例|例句|例子)$/u
const discourseComment = /^(?:引用|引述|转述|朗读)?(?:引语|引文|原文|原话|台词|举例|例句)(?:已经结束|结束了?|不合适|讲完了?|读完了?)$/u
const negativeTopic = /^(?:不是|并非|不算)(?:一?[句段条个])?(?:引语|引文|原话|原句|台词|例句|例子)$/u
const deniedSaying = /^(?:没有|没|并未)(?:说|要求|提议)(?:要|请|来)?/u
const haltedSpeech = /^(?:暂停|停止|不再)(?:引用|引述|转述|朗读|复述|照读)$/u
const questionTopic = /^(?:下一?[句段]话?|[这那]段引文|[这那]句台词)(?:的内容)?(?:是|说的?是?|讲的?是?)什么$/u
export function posterAside(tail) {
  const line = compact(tail).replace(/[。.!?:]$/u, '')
  if (/[,。.!?:;"'“”‘’「」『』\r\n]/u.test(line)) return false
  if (/[?？]$/u.test(tail)) return questionTopic.test(line)
  // A report may protect the next turn, but never isolate a request
  // from its surrounding context to authorize the current picture.
  if (quoteLead(line, true))
    return !/^(?:这|那|刚|上|前|只|是|为|如果|假如|假设|只要)/u.test(line)
  const topic = line.replace(discourseStart, '')
  if (deniedSaying.test(topic)) {
    const object = topic.replace(deniedSaying, '')
    return example.test(object) || readAloud.test(object)
  }
  return discourseAction.test(topic) || discourseComment.test(topic) || haltedSpeech.test(topic) ||
    (/^(?:下面|下一?[句段]|接下来)/u.test(line) && negativeTopic.test(topic))
}

// A later clause may disown an apparent command. Keep this test
// separate from forward quotation: pointing back to the previous words
// can veto that image, but can never authorize a different one.
const noConsent = /(?:除非|否则不|没(?:有)?(?:让|要|叫)|(?:尚未|还未|未|没(?:有)?)(?:获(?:得)?|经|拿到|得到|取得)?(?:授权|许可|批准|同意)|(?:等|待)(?:我|我们|讲者|主持人)?的?(?:批准|同意|确认|通知)|私密|不外传|不展示)/u
const deniedDisplay = /(?:没(?:有)?|并未|不是)(?:说|要求|叫|让)(?:你们?|大家|我|现在|要|去|先|再){0,3}(?:看|展[示出]|显示|打开|投屏|放)/u
const backReference = /^(?:这[句段条]?(?:话|指令|口令)?|上(?:一)?[句段条]话?|前一句|刚才|刚刚|现在|我|是)/u
const reportedAfter = /^是?(?:[他她]们?|别人|讲者|老师|同事|对方|主持人)(?:刚才|当时|之前)?(?:说|要求|读|念|写)的$/u
const readingBack = /^(?:只|仅|刚才|刚刚|仅仅|不过|刚|这句话|是|在|我|他|她|的|一[句个段条]){0,8}(?:读|念|引用|朗读|转述|复述|引述|模仿|台词|指令|口令|原文|原话|例句|反例|假设)(?:的|了|示例|原话|台词|原文|稿子?|逐字稿){0,4}$/u

function disowns(part) {
  if (reportedAfter.test(part)) return true
  if (!backReference.test(part)) return false
  const rest = part.replace(backReference, '')
  return readingBack.test(rest) ||
    (/^(?:这|上|前)/u.test(part) && /^(?:仅仅?|只|不过)?是(?:一个?|个|一句|一段)?(?:例子|示例|引文|引语|演示|引用)$/u.test(rest))
}

export function disavowedRequest(text) {
  if (!text || !/(?:看|展示|播放|打开|调出|出示|放出)/u.test(text)) return false
  const line = compact(text)
  const parts = line.split(pause)
  if (parts.some((part, i) => i && displayLead.test(part) && posterContext(parts[i - 1]) === 'quote')) return true
  return noConsent.test(line) || deniedDisplay.test(line) || parts.slice(1).some(disowns)
}

// The relay has no document or card names. Keep the distinction between
// an explicit command, its incomplete lead and a bare object.
const displayLead = /^(?:请|麻烦|现在|接下来|先|再|大家|我们|来|一起){0,5}(?:看看?|看一看|展示|打开|调出|出示|显示|放大|播放)(?:一下)?/u
const compact = text => text.normalize('NFKC').replace(/[ \t]/gu, '')
function quotedDisplay(text) {
  const line = compact(text)
  return displayLead.test(line) && /^(?:[^,。.!?;:\n]{1,54})(?:图|表|单|照片|图片|原件|幻灯片|页面|海报)/u.test(line)
}
function quotedFragment(text) {
  const line = compact(text)
  if (!displayLead.test(line) || quotedDisplay(line)) return false
  return !/[,。.!?;:\n]/u.test(line) || /^[。.!]$/u.test(line.replace(displayLead, ''))
}

const pictureName = /^[\p{L}\p{N} ]{1,40}(?:图表?|照片|图片|原件|幻灯片|表|海报)[。！!.]?$/u
const pause = /[，,。.!！;；:：\n]+/u
// The first few syllables after “不要显示” or “原文如下” can already name
// a picture. A pending caption waits for the final without blocking an
// unrelated final, or carrying a new veto across a speaker change.
export function posterPreviewPending(text, context) {
  if (context === 'quote' || context === 'withheld') return true
  if (!text) return false
  // A half-spoken local action is not a caption. Wait for its complete
  // object, but do not make this provisional check a grant or a veto.
  if (withdrawLastPoster(text)) return true
  if (text.length <= 64 && /[撤收关移拿隐]/u.test(text) &&
      /^(?:请|麻烦)?(?:先|暂时|现在|马上)?(?:[把将]?[这那]一?[张幅页](?:原图|照片|图片|截图|图表?|图)?[，,]?(?:请|麻烦)?(?:先|现在)?(?:撤|拿掉|移除|隐藏|收起|关)|(?:撤[下回掉除]|关掉|关闭|移除|收起|拿掉|隐藏)[这那]一?[张幅页])/u.test(compact(text))) return true
  if (!pause.test(text)) return false
  const parts = text.split(pause)
  const lead = parts.at(-1) && posterContext(parts.at(-2))
  return lead === 'quote' || lead === 'withheld' || protectedPosterRequest(text)
}

// A provider can finalize the instruction and the object separately.
// Do not apply this to arbitrary speech after a restriction.
export function protectedPosterRequest(text, context) {
  if (typeof text !== 'string') return false
  const restricted = (part, lead) => {
    if (lead === 'quote') return quotedDisplay(part) || quotedFragment(part) || pictureName.test(part.trim())
    return lead === 'withheld' && !quotedDisplay(part) && pictureName.test(part.trim())
  }
  if (restricted(text, context) || disavowedRequest(text)) return true
  if (!pause.test(text)) return false
  const parts = text.split(pause)
  return parts.some((part, i) => part && i && restricted(part, posterContext(parts[i - 1])))
}

// A report of playback/display failure is not an instruction. Preserve
// older archives' original exclusions; do not mint a new one from a report.
export function posterStatusReport(text) {
  return typeof text === 'string' &&
    /^(?:刚才的?)?[这那]一?(?:[张幅](?:原图|图片|截图|照片|图表|图)|页)不(?:显示|播放|投屏|上屏)[。!.]?$/u
      .test(text.normalize('NFKC').replace(/[ \t]/gu, ''))
}
