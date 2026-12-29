import { disputed, isQuestion, unreliable } from './statementChecks.js'

const compact = (s) => s.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '')
const hypothetical =
  /如果|假如|假设|假使|假定|倘若|倘使|若(?!干)|(?<![主需重紧简概次])要是|万一|一旦|除非|否则|只要|仅当|唯有|前提(?:是|为|下|条件)|在.{1,24}条件下|无论|即使|即便|哪怕|尽管|虽然|如(?:遇|需|有必要|能|获准|允许)|等到.{1,20}(?:再|才)|以.{1,20}为前提/u
const unconfirmed =
  /猜(?:测|想|是)|推测|推断|传言|传闻|据传|据称|据说|听(?:人|别人|同事)?说|转述|转引|引用|原话是|难以(?:确认|确定|判断)|有待|待(?:定|审批|批准|核实|核对|确认|商议|讨论)|暂缓|暂且|暂停公布|未必|或许|暂不|仅供参考|说反|有误|纠正|撤回|作废|否认|[“”「」『』"‘’]/u
const related =
  /(?:^|[,.。!;:])(?:但(?:是)?|不过|然而|只是|前提|仅限|只限|只在|才(?:能|会|可|是|有)|方能)|(?:不|没|未|别)(?:是|确定|对|能|会|同意|准备|可以|确认|公开|展示|允许|通过|批准|公布|显示|可|在|要|想|有|给|算|去|说|到|打算|提供)|并非|而非|仅供|禁止|收回/u

// “这里只有两张桌子” states a quantity. Only recognize that narrow
// reading inside a complete clause, never a later condition such as “才…”.
const inventory =
  /^(?:目前|现在|这里|此处|现场|总共|一共|[\p{Script=Han}]{1,6}[里内中口旁边上外下])只有[零〇一二三四五六七八九十百千万两\d]{1,6}[个张条只块座间台辆组套扇处把名位][^才可会能要让有需在的\s]{1,5}$/u

export function conditionalClause(text) {
  if (typeof text !== 'string' || !text.trim()) return true
  const s = compact(text)
  if (!s || hypothetical.test(s) || unconfirmed.test(s) || related.test(s)) return true
  if (!s.includes('只有')) return false
  return /才(?:能|会|可|是|有)|方能|前提/u.test(s) ||
    s.split(/[,。!;:]/u).some((part) => part.includes('只有') && !inventory.test(part))
}

// Supply the entire original turn, before reducing to a label or place.
// This is a veto, never permission to share material with an outside service.
export function hasConditionalContext(text) {
  if (conditionalClause(text)) return true
  const s = compact(text)
  return unreliable.test(s) || disputed.test(s) || isQuestion(s) ||
    /\b(?:if|unless|when|assuming|suppose|maybe|might|not|never|without|whether|possibly|pending|unconfirmed|hypothetical)\b/iu.test(text.normalize('NFKC')) ||
    /[?]|例如|比如|是否|能否|可否|以为|尚未|尚无|本来|原本|应该|建议|也许|假想|大约|计划|准备|预计|可能|或者|希望|不|没|勿|禁止|更正|说错|改成|改为|(?:^|[,.。!;:])如(?:今后|条件|天气|情况)/u.test(s) ||
    s.split(/[,。!;:]/u).some(isQuestion)
}
