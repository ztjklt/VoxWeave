// “要不要” can be a debate motion. Explicit privacy requests are checked separately.
export const unreliable =
  /保密|待核|口误|改口|更正|说错|取消|我收回|撤销|撤回|先别|还没定|刚才.{0,10}不对|不确定|未定|尚未|暂定|假如|假设|估计|可能|也许|大概|据说|如果|(?:^|[^要])不要|预计|建议|或许|尚无结论/u
// A second clause can invalidate a complete numeric comparison in the
// first. Block the whole turn, including uses as context for a later card.
export const disputed =
  /(?:^|[，,。！!：:；;])(?:[啊哦噢呃]不|不对|说反了)(?:[，,。！!\s]|$)|(?:算错|记错|听错|报错|填错)了|(?:还没|没有|未|正在|还在|无法|未经)(?:核对|核实|确认|确定)|(?:数据|数字|数值|人数|结果|统计|说法|时间).{0,6}(?:作废|有误|不准确|不算数|不对(?:[，,。！!\s]|$))|不是最终(?:数字|数据|结果)|错误示范/u
// Speech recognition can use a full stop where a question mark belongs.
// Keep the original sentence; do not infer a fact from its inner clauses.
export function isQuestion(text) {
  const line = text.trim().replace(/[。！!.]+$/u, '')
  if (/[?？]/u.test(line)) return /[?？]$/u.test(line)
  return (
    /(?:吗|对吧|是吧|对不对|是不是|选哪个|选哪一个|你确定|您确定)$/u.test(line) ||
    (/呢$/u.test(line) &&
      /(?:怎么|如何|多少|多久|哪里|哪[个天种位边]|谁|什么|几[点时次天人]|^(?:那|还有)?(?:你们?|您|[他她我]们?|大家)呢$)/u.test(
        line,
      )) ||
    (!/[。！!]/u.test(line) &&
      /^(?:请问|为什么|怎么会|能否|是否|是不是|可不可以|能不能|会不会|要不要)/u.test(line))
  )
}

// These predicates only recognise the complete denial at a speech edge.
// They never attribute speech, authorise a source or join different finals.
const indirect =
  /[“”「」『』"'‘’？?。；;！!\n]|如果|假如|假设|要是|可能|难道|何尝|为何|怎么|为什么|是否|能否|有无|是不是|有没有|会不会|该不该|可不可以|要不要|需不需要|谁(?:会|能|敢)?|据说|听说|有人说|[他她]们?说|转述|引述|引用|举例|比如|例如|原话是|不是没|不(?:是|会|能)?不|没(?:有)?不|(?:不(?:是|能|会|曾)?|没(?:有)?|未曾?|无法|难以|并非|无不)(?:表示|公开|直接)?(?:否认|反对|反驳)/u
function edge(text) {
  if (typeof text !== 'string') return ''
  const s = text.trim().replace(/[，,。！!；;：:\s]+$/u, '')
  return indirect.test(s) ? '' : s
}

const lead =
  /(?:否认|反驳|反对|(?:没(?:有)?(?:人|能)?|未曾?|不(?:曾|能|敢|会|愿)?|无法|难以)(?:说|讲|宣(?:布|称)|声称|表示|要求|承诺|允许|同意|承认|赞成|接受|认为|觉得|断言|认定|证明|证实|保证|主张|批准|建议|决定))(?:过|了)?$/u
export function denialLead(text) {
  return lead.test(edge(text))
}

// A demonstrative explicitly points back to the statement. Match the
// whole predicate so a question or the start of another word cannot pass.
const reference =
  /这(?:句话|一点|一说法|件事|(?:个|种|条|些|份)?(?:说法|结论|推断|判断|消息|通知|声明|观点|传闻|信息|推论))?|上(?:一|面那)句(?:话)?|刚才那句话/u
const verdict =
  /^(?:并)?(?:不(?:成立|对|正确|属实|准确|可靠|是事实)|有误|是(?:错(?:误)?的|假的|假消息|谣言|误传|错误))$/u
const disagreement = /^我(?:们)?(?:并)?不(?:同意|接受|认可|赞成|相信|认同)$/u
export function denialReply(text, { attached = false } = {}) {
  const s = edge(text).replace(/^(?:但(?:是)?|不过|其实|然而)[，,\s]*/u, '')
  // Only at a comma inside the same sentence may "I disagree" stand alone.
  if (attached && disagreement.test(s)) return true
  const target = reference.exec(s)
  if (!target) return false
  const end = target.index + target[0].length
  if (target.index) return end === s.length && target[0] !== '这' && disagreement.test(s.slice(0, target.index))
  return verdict.test(s.slice(end)) || (target[0] !== '这' && disagreement.test(s.slice(end)))
}
