// Only user-selected spellings qualify. These are the first characters of
// adjacent, tone-independent pinyin buckets (ICU Han-Latin, U+4E00–9FFF,
// sorted with Intl zh-u-co-pinyin). No recordings or per-project vocabulary.
export const boundaries =
  '吖哎安肮凹丷挀扳邦勹卑奔伻屄边灬憋汃冫癶峬嚓偲参仓撡冊嵾曽叉芆辿伥抄车抻阷吃充抽出歘揣巛刅吹旾逴呲匆凑粗汆崔邨搓咑呆丹当刀嘚扥灯氐嗲敁刁爹丁丟东吺厾耑垖吨多妸诶奀鞥儿发帆匚飞分丰覅仏紑夫旮侅甘冈皋戈给根刯工勾估瓜乖关光归丨呙哈咍佄夯茠诃黒拫亨噷叿齁乎花怀欢巟灰昏吙丌加戋江艽阶巾坕冂丩凥姢噘军咔开刊忼尻匼剋肎劥空抠扝夸蒯宽匡亏坤扩垃来兰啷捞仂勒崚哩俩奁良撩毟拎伶溜囖龙瞜噜娈掠抡啰呣妈埋嫚牤猫嚒呅椚擝咪宀喵乜民名谬摸哞毪拏腉囡囔孬疒娞恁能嗯妮拈娘鸟捏囜宁妞农羺奴奻疟黁郍喔讴妑拍眅乓抛呸喷匉丕囨剽氕姘乒钋剖仆七掐千呛悄苆亲靑卭丘区奍炔夋呥穣娆惹人扔日戎厹邚挼堧婑瞤捼仨毢三桒掻閪森僧杀筛山伤弰奢谁申升尸収书刷衰闩双脽吮说厶忪凁苏狻夊孙唆他囼坍汤夲忑熥剔天旫帖厅囲偷凸湍推吞乇屲歪弯尢危昷翁挝乌夕呷仙乡灱些心星凶休吁吅削坃丫恹央幺倻一囙应哟佣优込囦曰晕帀災兂匨傮则贼怎増扎夈枬张佋蜇贞凧之中州朱抓跩专妆隹宒拙乲宗邹租钻厜尊嘬'
const compare = new Intl.Collator('zh-u-co-pinyin').compare
export const order = [...boundaries].sort(compare)
const readings = new Map()
export function sound(char) {
  if (readings.has(char)) return readings.get(char)
  if (!/^[\u4e00-\u9fff]$/u.test(char)) return char
  let lo = 0,
    hi = order.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (compare(char, order[mid]) < 0) hi = mid
    else lo = mid + 1
  }
  readings.set(char, lo)
  return lo
}

const digits = '零一二三四五六七八九'

// Grouping can veto a spelling, never create one. A short serial can
// arrive as digits or spoken digits. Compare their sounds for collisions
// only. The actual spelling, punctuation and leading zeros stay untouched.
export function readingKey(word) {
  const compact = word.replace(/\s+/gu, '').toLowerCase()
  if (!/^(?=.*[一-龥])[一-龥〇0-9]+$/u.test(compact)) return 'id:' + compact
  const spoken = compact.replace(/[0-9〇]/gu, c => c === '〇' ? '零' : digits[c])
  return 'han:' + Array.from(spoken, sound).join('/')
}

// A serial can be read digit by digit or as a cardinal. Extra keys can
// only veto an ambiguous name. Never use them to change a written number.
function collisionKeys(word) {
  const keys = [readingKey(word)]
  const serial = /^([一-龥]+)([-_]?)(\d{1,3})([号型代版]?)$/u.exec(word.replace(/\s+/gu, ''))
  if (!serial) return keys
  const [, stem, join, value, suffix] = serial
  if (join) keys.push(readingKey(stem + value + suffix))
  if (value.length > 1 && value[0] !== '0') {
    const [hundreds, tens, units] = value.padStart(3, '0').split('').map(Number)
    const spoken = (hundreds ? digits[hundreds] + '百' : '') +
      (tens ? (tens === 1 && !hundreds ? '' : digits[tens]) + '十' : units ? '零' : '') +
      (units ? digits[units] : '')
    keys.push(readingKey(stem + spoken + suffix))
  }
  return keys
}

export function readingOwners() {
  const owners = new Map()
  return {
    claim(word, owner = word) {
      if (!word) return
      for (const key of collisionKeys(word))
        owners.set(key, owners.has(key) && owners.get(key) !== owner ? null : owner)
    },
    unique(word, owner = word) {
      return collisionKeys(word).every(key => owners.get(key) === owner)
    },
  }
}

// Ambiguous, quoted or retracted references are not a positive naming cue.
const disputed = /撤回|撤销|收回|删掉|删除|更正|改口|改成|替换|改为|作废|取消|别把|别叫|并非|尚未|未确认|未确定|还没(?:有)?确定|暂定|待定|待核|同音|误听|误写|听成|写错|拼错|念错|说错|口误|否认|不要(?:把|将|叫|用|读|说|念|改)|不(?:是|叫|用|对|再|应|该|能|确定|采用|使用|考虑|叫做|命名|名为)|假如|假设|如果|据说|转述|引述|是否|[?？]|\b(?:not|never|withdrawn|retracted|misspelled|instead of|do not|don['’]t)\b/iu
const digression = /题外话|跑题|扯远|顺便一提|话说回来|抛开.{1,32}不谈|说的(?:是)?另|这里说的|同名|重名|另一个意思|无关|举个?反?例|打个比方|假定|别再|别用|勿用|暂不|没(?:有)?叫/u
const undecided = /还没(?:有)?(?:想好|定|选|决定)|不一定|不算了|未敲定|或者|二选一|待确认|暂时叫|尚不|\b(?:either|or|maybe|possibly|tentative)\b/iu
export function disputedName(text) {
  const normal = text.normalize('NFKC').replace(/\p{Cf}/gu, '')
    .replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, '')
  return disputed.test(normal) || digression.test(normal) || undecided.test(normal)
}

// A correction can arrive in a separate ASR final or slide line. A bare
// negative about something else must not revoke an unrelated introduction.
export function retractsName(text) {
  const line = text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '')
  return /^(?:请)?(?:撤回|撤销|取消|收回|作废|更正)(?:上述|以上|上一|前一|刚才|该)|^(?:刚才|前面|上面)?(?:这个|该|那个|上一个)?(?:名字|名称|代号|全称|简称)(?:还没|尚未|未|暂|有误|作废|不用|不对|取消|撤回|说错|读错|写错)|^(?:并)?不(?:叫|名为|是.{1,32}[,、]而?是)/u.test(line)
}

const personBefore = /(?:申请人|收件人|联系人|受访者|委托人|同学|同事|朋友|老师|同桌|组员|队员|队友|嘉宾|主持人|发言人|讲者|讲师|主讲人|组长|队长|校长|主任|经理|医生|记者|先生|女士|教授|姓名|人名|员工|同伴|同仁|同胞|同乡|学生|家人|小朋友|孩子|哥哥|姐姐|弟弟|妹妹|[我他她]叫|姓)(?:的)?(?:名字|姓名)?(?:叫[作做]?|名叫|是|为)?[\s，,：:「“"]*$/u
const personAfter = /^[\s，,」”"]*(?:同学|同事|先生|女士|老师|教授|博士|主任|同伴|经理|同桌|上台|发言|请假|出差|迟到|回家|在场|刚才说|告诉我)/u
export function personalName(left, right) {
  const lead = left.slice(-40).replace(/\s+/gu, '')
  return personBefore.test(lead) || personAfter.test(right.slice(0, 32).replace(/\s+/gu, '')) ||
    /(?:[我你他她]|这(?:个|位)人|那(?:个|位)人|本人|其本人)(?:的)?(?:名字|姓名)?(?:叫|名叫|名字叫|名为|是|为)[，,：:「“"]*$/u.test(lead)
}
