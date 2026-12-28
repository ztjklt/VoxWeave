import { hiddenSpeech } from '../speechRelations.js'

// These are literal words, not scores inferred from a topic or a speaker's
// tone. Prefer complete idioms over their shorter, sometimes opposite, tails.
const expressions = {
  joy: '笑死我了 乐死我了 高兴坏了 乐开了花 看了个爽 玩了个爽 听了个爽 太棒了 太好了 太爽了 太赞了 笑喷了 乐坏了 开心 高兴 兴奋 激动 欣喜 欢喜 快乐 感动 满足 满意 幸福 痛快 过瘾 乐疯了 哈哈哈 哈哈',
  surprise:
    '万万没想到 没想到 没料到 想不到 意想不到 惊艳到我 惊到我了 震撼到我 吓了我一跳 吓我一跳 大吃一惊 吃了一惊 吓了一跳 吃惊 意外 惊讶 惊喜 惊艳 震惊 惊呆 愣住了 惊奇 震撼 目瞪口呆 傻眼 还真成了 好家伙 我的天哪 我的天 我天 天哪 天呐 天啊 哇塞 哇哦 哇',
  worry:
    '提心吊胆 忐忑不安 心里没底 捏了一把汗 捏了把汗 心惊胆战 急死我了 吓死我了 担心 担忧 紧张 焦虑 害怕 忐忑 不安 恐慌 心慌 着急 发愁 心里打鼓 心里一紧 慌 慌了 慌张 心虚 心里发毛 后怕',
  relief:
    '长舒了一口气 松了一口气 松了口气 松一口气 松口气 舒了一口气 心里有底了 如释重负 谢天谢地 虚惊一场 放下心来 放下心了 安心 放心 踏实了 轻松了 放松了 得救了',
  frustration:
    '气死我了 烦死我了 愁死我了 无可奈何 哭笑不得 欲哭无泪 气炸了 气坏了 受不了了 受不了 忍无可忍 不满意 郁闷 失望 沮丧 懊恼 恼火 生气 愤怒 崩溃 抓狂 无语 心累 心塞 烦躁 烦透了 难受 委屈 挫败 灰心 泄气',
  confused:
    '一头雾水 一脸问号 一脸懵 百思不得其解 没听明白 没弄明白 没搞明白 没想明白 没看明白 没明白 不明白 搞不清楚 搞不懂 看不懂 听不懂 弄不懂 想不通 想不明白 没搞懂 没弄懂 没看懂 没听懂 没懂 糊涂 困惑 疑惑 纳闷 费解 懵了 懵圈 蒙了',
  pride: '引以为傲 引以为荣 扬眉吐气 佩服自己 自豪 骄傲 得意 成就感',
  awkward: '尴尬死了 无地自容 有点丢人 不好意思 难为情 窘迫 尴尬 惭愧 社死 脸红 出糗 糗大了',
}
const moods = new Map(
  Object.entries(expressions).flatMap(([mood, words]) => words.split(' ').map((word) => [word, mood])),
)
const literal = new RegExp([...moods.keys()].sort((a, b) => b.length - a.length).join('|'), 'gu')
const privateOrQuoted =
  /[“”‘’「」『』《》"'<>]|(?:https?|data|javascript|file):|隐私|私密|私下|(?:不|别|禁止|勿)(?:要|能|让)?(?:展示|公开|传播|上屏|录音|记录|转发|投屏|显示|上传|截图|分享|发出去|播)|非公开|验证码|银行卡号|手机号|\d{11}|api[_-]?key/iu
const correction =
  /撤回|撤销|收回|改口|说错|更正|口误|开玩笑的|才怪|不是真的|我是说另一个人|只是举例|说反了|假装|装作|演示一下|打个比方|举个例子|(?:^|[，,。])不对[，,。！!]/u
const hypothetical =
  /[?？]|(?:吗|对吧|是吧|是不是|了吧|才好|的话)$|假如|假设|如果|(?:^|[^主重需])要是|万一|也许|可能|或许|说不定|希望|但愿|听说|据说|据称|据我所知|难道|怎么会|会不会|有没有|是否|就算|即使|要不要|应该|估计|比方说|比如说/u
const reporting =
  /(?:说|问|喊|写|提到|表示|觉得|认为|告诉我|回复|声称|转述|转达|台词|原话|形容|读作|念作|留言|评论)[了过着道呢吗吧呀啊]*[，,：:\s]*$/u
const thirdParty = /[你他她它您]|大家|别人|同学|同事|观众|朋友|家人|孩子|妈妈|爸爸|老师|作者|选手|团队|粉丝/u
const negated =
  /不是|并非|没有|不再|不能|不会|未必|不怎么|不太|不用|不敢|不要|并不|别再|不必|从未|从不|谈不上|算不上|毫无|哪有|哪里|何必|并未|别说|以为|误以为|假装|装得|装出|想让|希望|祝愿|(?<!特)别$|[未不没无]$/u
const notEmotion =
  /^(?:吗|么|不|没|与否|还是|才怪|的(?:人|词|表情|意思|样子|情绪|时候|话|故事|角色)|这[个种两]|这一?句|这段话|程度|两个字|一词|值|度|指数|感是|就好|才行|才好|起来的办法|的定义|的含义|的英文|是(?:句|一[种个句]|台词)|怎么写|怎么说)/u
const exclamation =
  /^(?:哇塞|哇哦|哇|我的天哪|我的天|我天|天哪|天呐|天啊|好家伙|哈哈哈?|太好了|太棒了|太爽了|太赞了|谢天谢地|虚惊一场|糗大了|万万没想到|没想到|没料到|想不到)$/u
const affected = /我(?:了|一跳)?$/u
const particle = /^[呀啊呢呐哇啦了耶哦诶嘛哎哈唉噢]*$/u
const modifier =
  /^(?:哎呀|哎哟|这也|说真的|老实说|说实话|其实|结果|不过|但是|然后|所以|当时|刚才|刚刚|一下子|一瞬间|这一刻|那一刻|这下|到现在|现在|今天|昨天|这次|那次|后来|当下|个人|自己|整个人|心里头?|突然|一下|一度|确实|的确|实在|着实|简直|真的|真是|太过|超级|特别|相当|非常|有那么一点|有一点点?|有点儿?|有些|稍微|多少|有种|有一种|有多|感到|感觉到|感觉|觉得|终于|总算|这才|可算|顿时|当场|瞬间|莫名|格外|尤其|十分|极其|异常|无比|比较|一直|已经|开始|本来|原本|起初|越来越|越[看想听用玩聊做说读走跑吃写学]越|反倒|反而|还真|真|挺|怪|特|太|很|好|可|也|都|就|才|更|最|还|是|又|呢|啊|哎|但|嗯|唉|有)/u

// A first person pronoun alone isn't sufficient ("我朋友很兴奋"). Consume
// only known modifiers and first-person actions, leaving any subject intact.
function modifiersOnly(text) {
  while (text) {
    const token = modifier.exec(text)
    if (!token) return false
    text = text.slice(token[0].length)
  }
  return true
}

function belongsToSpeaker(left, right, word, prior, ending) {
  const self = left.lastIndexOf('我')
  const local = self < 0 ? left : left.slice(Math.max(0, self - 4))
  if (notEmotion.test(right) || negated.test(local) || reporting.test(prior)) return false
  if (word === '开心' && /^果/u.test(right)) return false
  if (['慌', '满足', '意外'].includes(word) && right && !particle.test(right)) return false
  if (/^(?:我|你|他|她|大家|老师|同学|同事|朋友)?.{0,4}(?:说|写|念|喊|问|回复|表示)[道了过着]?$/u.test(left))
    return false
  if (/^(?:们|的(?:朋友|同学|同事|家人|团队|妈妈|爸爸))/u.test(right)) return false
  if (affected.test(word)) return !reporting.test(left)
  if (self >= 0) {
    const before = left.slice(0, self)
    const rest = left.slice(self + 1)
    // A third party can be the cause ("她让我很开心"), but not a
    // witness or the person describing the speaker ("她说我很开心").
    if (thirdParty.test(before) && !/(?:让|令|给|把|得|使)$/u.test(before)) return false
    if (
      reporting.test(before) ||
      /(?:猜|以为|认为|觉得|夸|笑话|劝|听|看|做到|等到|直到|换成|换作|想让|希望|祝|祝愿|替|(?<!因)为|见到|看到|听到)着?$/.test(
        before,
      )
    )
      return false
    if (['骄傲', '自豪', '开心', '高兴'].includes(word) && /^(?:为|替)[^说猜想]{1,8}感到$/u.test(rest))
      return true
    if (thirdParty.test(rest) || /^(?:的(?!确)|们)/u.test(rest)) return false
    if (word === '成就感' && !/有/u.test(rest)) return false
    if (/^(?:没想到|没料到|万万没想到)$/u.test(word) && /^(?:原本|本来|原来|起初|一开始)/u.test(rest))
      return true
    if (/^(?:惊呆|震惊|惊艳|吓了一跳|感动)$/u.test(word) && /^被[^被说]{0,8}$/u.test(rest)) return true
    if (modifiersOnly(rest)) return true
    const action = rest.replace(
      /^(?:当时|刚刚|一度|刚才)?(?:一[听看想试问点]|[看听读用试做玩]完|[看听]到这[里个些]|([\p{Script=Han}])[\p{Script=Han}]{1,6}\1[得的])/u,
      '',
    )
    return action !== rest && modifiersOnly(action)
  }
  if (thirdParty.test(prior) || !modifiersOnly(left)) return false
  if (/^我(?!们)/u.test(right) && (exclamation.test(word) || /^越.越$/u.test(left))) return true
  if (exclamation.test(word)) {
    if (/^(?:哇|我天|我的天|好家伙)$/u.test(word) && !particle.test(right)) return false
    return true
  }
  if (!particle.test(right)) return false
  if (prior.includes('我') && (/了个爽$/u.test(word) || /后来|现在|这下|反而|又开始/u.test(left))) return true
  return (
    /太|真|好|特别|非常|终于|总算|越.+越|简直|超级|有点|实在/u.test(left) ||
    /[!！]/u.test(ending) ||
    /[呀啊啦哇耶]$/u.test(right)
  )
}

export function speakerFeeling(text, preferred) {
  if (typeof text !== 'string' || !text || text.length > 1500 || hiddenSpeech(text)) return null
  const compact = text.normalize('NFKC').replace(/\s+/gu, '')
  if (hiddenSpeech(compact) || privateOrQuoted.test(compact) || correction.test(compact)) return null
  let result = null,
    selected = null
  for (const sentence of text.matchAll(/([^。！？!?；;\n]+)([。！？!?；;\n]*)/gu)) {
    const [, content, ending] = sentence
    if (hypothetical.test(content.trim()) || /[?？]/u.test(ending)) continue
    if (/[，,][^，,]{1,6}(?:说|说道|问|喊|回复|表示)$/u.test(content.trim())) continue
    for (const hit of content.matchAll(literal)) {
      const word = hit[0]
      const prefix = content.slice(0, hit.index)
      const pos =
        Math.max(
          prefix.lastIndexOf('，'),
          prefix.lastIndexOf(','),
          prefix.lastIndexOf('：'),
          prefix.lastIndexOf(':'),
        ) + 1
      const prior = prefix.slice(0, pos).replace(/\s+/gu, '')
      const left = prefix.slice(pos).replace(/\s+/gu, '')
      const right = content
        .slice(hit.index + word.length)
        .split(/[，,：:]/u)[0]
        .replace(/\s+/gu, '')
      if (result?.word === word && negated.test(left)) result = null
      if (selected?.word === word && negated.test(left)) selected = null
      if (!belongsToSpeaker(left, right, word, prior, ending)) continue
      result = { mood: moods.get(word), word, index: sentence.index + hit.index }
      // A model may choose between reactions the speaker actually expressed.
      // Never infer a reaction from another person, tone, or topic alone.
      if (preferred?.emotion === result.mood && (!selected || word === preferred.word)) selected = result
    }
  }
  return selected || result
}

export function stableFeeling(previous, next) {
  const b = speakerFeeling(next)
  if (!b) return null
  const a = speakerFeeling(previous)
  return a?.index === b.index && a.word === b.word && a.mood === b.mood ? b : null
}
