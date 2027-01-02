import { seriousPoint } from '../pen/intent.js'

// A verb with an omitted object cannot name a plate. Keep the original
// phrase on the page. This also covers short suggestions from the director.
const dependent = /^(?:(?:我|我们|大家|你|他|她)?(?:想|要|刚|又|再|已经|正在)?(?:看|听|读|说|讲|做|用)(?:到|见|懂|过|完|完了|了|一下|一遍|起来|下去)?(?:之后|以后|后)?|观众|口碑|感觉|觉得|这个|那个|一些|这里|那里|东西|内容|然后|接着|后来|现在|开始|继续|最后|完成|结束)$/u
export const dependentTitle = word => typeof word === 'string' && dependent.test(word.trim())

// A photographer's job and a proposal to engage one are not evidence
// of a camera. A real object or exposure can still match independently.
const photoRole = /摄影(?:师|家|记者|爱好者)/u
const proposed = new RegExp('(?:打算|计划|准备|希望|想要?)(?:先|再|去)?[请找约叫让](?:一?[名位个])?'+
  photoRole.source+'(?:来|去|帮忙)?$','u')
export function ungroundedCamera(before,word,after) {
  if (word.startsWith('摄影')) {
    const role = photoRole.exec(word+after.slice(0,3))
    if (role?.index===0 && (word==='摄影' || word===role[0])) return true
  }
  return /^(?:拍照|拍张照|摄影|拍摄)$/u.test(word) && proposed.test(before)
}

// A noun may be the object of a refusal, or precede its own negated verb.
// The caller supplies only the current clause, after any positive contrast.
const refusal = /(?:还没|没(?:能|法|有办法)|未能|不会|不曾|无法|不打算|不愿|别给|取消|停止|放弃|禁止|避免|拒绝)[^，。！？,!?；;]{0,10}$/u
const negativeAction = /^(?:(?:我|你|他|她)们?|大家)?(?:也|都|还|并|暂时|其实|已经|一直){0,3}(?:没(?:有|能|法)?|未(?:能|曾)?|不会|不再|别|不想|不打算|无法|停止|取消|放弃|拒绝)(?:继续|[再去给为用要过做拍看听读写说录播放打配剪演发展买采启使完选出上制])/u
export function disownedSubject(prefix, word, suffix) {
  return refusal.test(prefix) || negativeAction.test(suffix.replace(/\s+/gu, '')) ||
    (/(?:没|未|别|不)$/u.test(prefix) && /^(?:拍|看|听|读|写|录|放映|配|剪|演|展|播|制|备份|翻译|收藏|上传|下载)/u.test(word))
}

// The verb and its object must share a clause. Only a bare channel
// setting may carry across a comma. A sentence break or a contrast
// always ends its scope, leaving a later real action available.
const channel = /(?:直播|语音|连麦|聊天|电竞|游戏|社交|网络|虚拟)(?:平台|频道|房间?|大厅|空间|商城|[间室厅群里中内时])|(?:评论|互动|留言|礼物)[区栏]|弹幕|公屏|群聊|在群[里内]|粉丝群|朋友圈|弹窗里|在线|线上|网上|在平台上/u
const settingOnly = new RegExp('^(?:刚[才刚]?|[今昨][天晚]|现在)?(?:在|进入了?|打开了?)?(?:'+channel.source+')[里中内上]?$','u')
const beneficiary = /[给向为](?:这位|那位)?主播|主播.{0,4}(?:收到|观众|网友|粉丝|听众)/u
// Match up to two adjoining list members. 发送, 寄送 and 配送 do not
// mean gifting. A posted or received item needs a physical classifier.
const reward = /(?:打赏|奖励|刷[出上]?|赠送|(?<![发寄配运递传])送[出上]?)[了着过]?的?(?:给?了?(?:主播|主持人|观众|粉丝|朋友|[我你他她]们?))?(?:[零〇一二两三四五六七八九十百千0-9０-９]{0,5}[个只朵棵颗辆束艘架把台支份座])?(?:\p{Script=Han}{1,4}[、和及]){0,2}$/u
const posted = /(?:收到|发出?)[了过]?[一两几][只朵棵颗辆束艘架把台支座]$/u
const physical = /亲手|当面|现场|当场|走进|(?<!平)台[上下]|线下|实物|真的|真正的|真实的|快递|寄送|邮寄|配送|下单|订购|购买|签收/u
const venue = /(?:从|(?<!收)到)\p{Script=Han}{0,5}[场店馆室厅市]|(?:人群|[场厅堂馆室])[里内]|(?:演出|活动|比赛|散场|会)[前后]/u
const token = /(?:(?:虚拟(?:礼物|道具|奖品)|礼物道具)(?:名?[叫为是])?|(?:礼物|道具)名[字称]?[叫为是]|(?:礼物|打赏|赠礼)(?:页|栏|界面|面板)[里中内]?(?:的入口是|[有是的])?)$/u
const tokenUse = /^(?:的)?(?:是(?:直播|虚拟|游戏)?(?:打赏|赠礼)道具|打赏(?:功能|按钮|特效)|(?:设置?[为成]|改[为成])?礼物(?:名|特效)|(?:仅|只)?[能可]?(?:兑换|换取)(?:站内|平台)(?:积分|点券))/u
export function virtualItem(before, word, after) {
  const right = after.slice(0,32).trimStart().split(/[，。！？；：,!?;:]/u,1)[0]
  const clause = before.slice(-40).replace(/[\s\p{Cf}]/gu,'').split(/[。！？；：.!?;:]|但是|而是|其实是/u).at(-1)
  const parts = clause.split(/[，,]/u)
  const left = parts.pop()
  // A sent emoji can name its motif. Photos and physically distributed
  // stickers still use the normal depiction and provenance checks.
  if (/(?:发[送来出]?|转发|回复?|收到|把|将)了?(?:的|一?[张个枚只])?$/u.test(left) &&
      (/^的?(?:表情包|表情(?=$|发给|给|转发|发送))/u.test(right) ||
       /^的?贴[纸图]/u.test(right) && /发送|转发|回复|聊天|群聊|评论|弹幕/u.test(left))) return true
  if (token.test(left) || (!channel.test(word) && tokenUse.test(right)) ||
      (left.endsWith('虚拟') && seriousPoint(left+word+right.slice(0,16)))) return true
  if (/^(?:的)?(?:图标|徽章|表情|特效)/u.test(right) && /点[击选了开]?|礼物|游戏|直播|配置|打赏/u.test(left)) return true
  if (/^(?:的)?(?:按钮|接口|功能)/u.test(right) && reward.test(left) && /点[击选了开]?|配置|测试|开发/u.test(left)) return true
  if (generalSubject(word) || medium.test(word) ||
      /^(?:交易|账单|金额|费用|价格|退款|收入|支付|记录|明细)$/u.test(word)) return false
  if (!/打赏|刷/u.test(left) && physical.test(left)) return false
  const frame = parts.at(-1)
  const setting = frame && (/^(?:给|为|向|刷|送|赠|打赏)/u.test(left) ? frame.replace(/^[我你他她]们?/u,'') : frame)
  const online = channel.test(left) || /打赏|[用拿花](?:积分|点券)|(?:粉丝|网友).{0,4}刷/u.test(left) ||
    setting && settingOnly.test(setting)
  const toHost = beneficiary.test(left) || /^(?:给|送给)主播/u.test(right)
  if (!online && (!toHost || venue.test(left))) return false
  return reward.test(left) || /[把将]$/u.test(left) && /^(?:赠送|送给|打赏)/u.test(right) ||
    posted.test(left) || posted.test(left+word.slice(0,2))
}

// Do not infer an entire theatre, library or timeline from an evaluation.
// A subject named outside the local lexicon can still justify a direction.
export function supportsStockCue(picture, word) {
  if (picture === 'verse' || picture === 'none' || picture === 'scroll') return true
  if (dependentTitle(word)) return false
  if (picture === 'cinema')
    return /电影|影[院厅片评视像]|放映|观影|银幕|胶片|片名|导演|剧集|剧场|\p{L}剧$|纪录片|短片|动画|视频|镜头语言|剧情|情节|台词|剧本|故事|(?:film|cinema|movie|video)s?\b/iu.test(word)
  return true
}

// Prefer a literal craft, object or action over the surrounding medium.
// No new illustration is inferred here. Inputs have passed the source checks.
export const specificWord = word =>
  /^(?:相机|照片|拍摄|摄影|拍照|拍张照|拍了张照|配乐|原声|配音|音轨|音效|旁白|录音|麦克风|字幕|翻译字幕|分镜|剪辑|剪映|时间轴|片单|影视库|影库|硬盘|备份|网盘|服务器|录音笔)$/u.test(word)

export const generalSubject = word =>
  /^(?:电影|影视|影片|视频|影像|动画|故事|情节|台词|剧情|剧本|方向|时间|计划|进度|安排|周期|时代|未来|历史|节奏|速度|报告|消息|数据|功能|规则|概念|想法|原理|方案|技能|收藏)$/u.test(word)

// An explicit depiction has a carrier and an object. Link adjacent local
// hits only, never across punctuation or through a guessed missing noun.
const medium = /^(?:影片|电影|短片|纪录片|视频|动画片?|照片|影像|小说|书本|书页|文章|课本|教材|画册|明信片|录音|音频|播客)$/u
const depicts = /^(?:(?:里|中|上)(?:的|有|是)|(?:里|中|上|片头|片尾)?(?:出现|展示|呈现|描写|描绘|记录|拍下|传来|画出)(?:了|着|的)?)(?:[一两几数这那]?[艘片座只束棵朵幅张本台辆个群段组条颗种])?$/u
export function depictedSubject(hits, text) {
  for (let i = 1; i < hits.length; i++) {
    const prev = hits[i - 1], hit = hits[i]
    if (!medium.test(prev.word) || generalSubject(hit.word) || dependentTitle(hit.word)) continue
    if (depicts.test(text.slice(prev.index + prev.word.length, hit.index))) return hit
  }
}

// Computed in public presentation order. A gap in illustration is not a
// reset. Nothing is saved on the graph, in the renderer, or between talks.
export function plateHistory() {
  const shown = new Map()
  const turns = new Set()
  let previous = ''
  let literal = false
  let beat = 0
  return {
    advance(signature, bare) {
      if (signature === previous || (!bare && turns.has(signature))) return false
      if (!bare) turns.add(signature)
      previous = signature
      literal = bare
      beat++
      return true
    },
    allows(key, word) {
      if (key === 'verse') return true
      const last = shown.get(key)
      if (!last || beat - last.beat >= 4) return true
      if (beat - last.beat === 1) return false
      // Lists of standalone, concrete nouns can revisit the same family
      // after a pause. Synonyms inside successive claims still share a plate.
      return literal && last.bare && !generalSubject(word) && !generalSubject(last.word)
    },
    show(key, word, bare) {
      if (key !== 'verse') shown.set(key, { beat, word, bare })
    },
  }
}
