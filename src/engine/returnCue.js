import { evidenceScope } from './evidence.js'

// One complete spoken direction, shared by the presenter preview and the
// evidence-backed view. Opening directions such as "下面讲" require an
// explicit boundary. An ordinary mention never asks the camera to travel.
const exit =
  /^(?:(?:我们)?先(?:放下|不谈)[\p{Script=Han}A-Za-z0-9]{2,16}|(?:关于)?[\p{Script=Han}A-Za-z0-9]{2,16}?(?:先|就)?(?:说到这里|讲到这里|告一段落|讲完了|说完了))[，,。;；]\s*/u
const instruction =
  /^((?:(?:好的?|那么|那|接下来|下面|接着|现在|我们|大家|让我们|请|重新|然后)[，,]?\s*){0,4})(再?回到|回顾一下|回过?头(?:看|说说)|说回|再说说|再谈谈|再聊聊|接着(?:谈|说|讲|聊|讨论)|继续(?:说|讲|谈|聊)|先看|再来看看|再看|再讲|再拿|拿|转到|转向|换到|下一项是|讲讲|谈谈|看看|来看|来说说|讨论|讲|谈)\s*(?:刚才提到的|前面提到的|刚才的|之前的|前面的|原来的)?\s*([\p{Script=Han}A-Za-z0-9][\p{Script=Han}A-Za-z0-9 -]{1,23})[。.!！]?$/u
const vague = /^(?:今天|这里|那里|原来|之前|现在|刚才|正题|主题|问题|现场|(?:这个|那个|前面|刚才|上个)(?:话题|部分|问题|例子|方向|项目|地方)?)$/u
const doubtful =
  /[？?“”"'「」『』]|请勿|保密|撤回|收回|取消|纠正|更正|改口|说错|不对|否认|先别|不必|等会|待会|稍后|再决定|不回|不要|有人说|他说|她说|转述|引用|假设|如果|假如|要是|建议|例如|比如|可能/u

export function returnCue(text) {
  if (typeof text !== 'string' || text.length > 72 || doubtful.test(text) || evidenceScope(text)) return
  const trimmed = text.trim()
  const lead = exit.exec(trimmed)?.[0] || ''
  const command = trimmed.slice(lead.length)
  const result = instruction.exec(command)
  if (!result) return
  const [, prefix, verb, raw] = result
  if (/^(?:讲讲|谈谈|看看|来看|来说说|讨论|讲|谈)$/u.test(verb) &&
      !lead && !/接下来|下面|现在|接着/u.test(prefix)) return
  const name = raw.trim()
  const subject = name.replace(/(?:这个|这一|那个)(?:个案|案例|案|话题|问题|例子|部分)(?:继续说一下|继续讲|来说|再说一下)?$/u, '')
  if (verb === '拿' && name === subject) return
  if (subject.length < 2 || subject.length > 16 || vague.test(subject) ||
      /^(?:不|别|没|再说)|(?:吗|呢|吧|的话|是吗|以后|之前|之后)$/u.test(subject)) return
  // Keep letter/number combinations intact. A single digit or a generic
  // "look again" with an unfinished number is not a named destination.
  if (/[A-Za-z0-9]/u.test(subject) &&
      (!/[A-Za-z]/u.test(subject) || /^(?:先看|再看|再来看看)$/u.test(verb) ||
        !/[。.!！]$/u.test(trimmed))) return
  const start = text.indexOf(trimmed) + lead.length + prefix.length
  const end = text.indexOf(trimmed) + trimmed.replace(/[。.!！]$/u, '').length
  return { subject, start, end }
}
