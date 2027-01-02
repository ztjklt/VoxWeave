import { displayContext } from './displayAdverb.js'
export { displayContext }

// Display and pointing share these vetoes. They never create a name, change
// an approval, or affect the checks that decide which materials to propose.
const withheld =
  /(?:请|切|万|务必)?勿|禁止|严禁|暂缓|暂时别|先别|先不|无需|无须|不必|免于|避免|避开|跳过|略过|别再|(?:停止|暂停|取消|不用|不要|不得|不可|别)(?:继续|再|向大家|给大家)?(?:展[示出]|出示|打[开出]|播放|放大|放出|投[影屏]|调出|显示|看|放|讲)/u
const future =
  /预告|稍(?:后|晚)|晚些(?:时候)?|待会|等会|过会|等下|到时候|回头再|留到|(?:今[晚夜]|明[早晚天日]|后[天日]|下(?:周|月|午|半场|次)|(?:下[一1]?|第[一二三四五六七八九十\d]+)(?:个)?(?:轮|场|节|章|部分|阶段|环节)|(?:等|待)[^,。;!?]{1,16}|[^,。;!?]{1,12}(?:之|以)?后)(?:我们|我|大家|给大家)?(?:再|才|会|将)/u
const reported =
  /(?:口令|指令|命令|例句|示例句?|范例|原话|引文|台词)(?:是|为|如下|内容|[：:])|(?:引述|引用|转述|复述|照读|朗读|照念|念一遍|摘录|转引|转达|写道|写着|提到|表示)(?=.{0,40}(?:请|看|展示|打开|调出|出示|放|留意|注意|观察|聚焦|[:“「『"‘']))|(?:只是|仅是|仅仅是)(?:在|一[句个段条])?(?:引文|引语|举例|引用|例句|示例|转述)/u

const attributed =
  /(?:主讲人|发言人|主持人|讲者|对方|有人|老师|他们?|她们?)(?:刚才|之前|曾经)?(?:说|讲过|要求|嘱咐)(?=$|[,:。!;]|.{0,32}(?:请|看|展示|放|打开|调出|出示))/u

const laterYear = /(?:明年|后年|下(?:一|1)?年)(?:我们|大家|我)?(?:再|才|会|将){1,2}(?:给大家|向大家)?(?:展示|出示|显示|看|讲|打开|播放|放映|介绍)/u

export function withheldIntent(text) {
  const raw = text.normalize('NFKC')
  const line = raw.replace(/\s+/gu, '')
  const scope = raw.includes('别展示') ? displayContext(raw).replace(/\s+/gu, '') : line
  return withheld.test(scope) || future.test(line) || laterYear.test(line) || reported.test(line) || attributed.test(line)
}

// A finalizer may supply punctuation on a short, syntactically incomplete
// lead-in. Only retain the veto, never a name across a sentence boundary.
export function pendingIntent(text) {
  if (!text) return false
  const tail = text.normalize('NFKC').replace(/[。!?;\s]+$/u, '').split(/[。!?;\n]/u).at(-1).trim()
  if (!tail) return false
  return /(?:假如|如果|假设|要是)(?:得到|获得|条件)?(?:允许|许可|可以|同意|批准|确认|通过)?[,:]*$/u.test(tail) ||
    /(?:请勿|切勿|禁止|先别|不要|暂缓|不必|无需|预告|口令|指令|例句|引用|引述|转述|复述|照读|朗读|照念|原话|写道|写着|提到|表示|说道|举例|例如|比如)(?:是|为|如下|一遍|这句)?[,:]*$/u.test(tail)
}
