// Only user-selected spellings qualify. These are the first characters of
// adjacent, tone-independent pinyin buckets (ICU Han-Latin, U+4E00–9FFF,
// sorted with Intl zh-u-co-pinyin). No recordings or per-project vocabulary.
import { glossary, termBudget } from './terms.js'

const boundaries =
  '吖哎安肮凹丷挀扳邦勹卑奔伻屄边灬憋汃冫癶峬嚓偲参仓撡冊嵾曽叉芆辿伥抄车抻阷吃充抽出歘揣巛刅吹旾逴呲匆凑粗汆崔邨搓咑呆丹当刀嘚扥灯氐嗲敁刁爹丁丟东吺厾耑垖吨多妸诶奀鞥儿发帆匚飞分丰覅仏紑夫旮侅甘冈皋戈给根刯工勾估瓜乖关光归丨呙哈咍佄夯茠诃黒拫亨噷叿齁乎花怀欢巟灰昏吙丌加戋江艽阶巾坕冂丩凥姢噘军咔开刊忼尻匼剋肎劥空抠扝夸蒯宽匡亏坤扩垃来兰啷捞仂勒崚哩俩奁良撩毟拎伶溜囖龙瞜噜娈掠抡啰呣妈埋嫚牤猫嚒呅椚擝咪宀喵乜民名谬摸哞毪拏腉囡囔孬疒娞恁能嗯妮拈娘鸟捏囜宁妞农羺奴奻疟黁郍喔讴妑拍眅乓抛呸喷匉丕囨剽氕姘乒钋剖仆七掐千呛悄苆亲靑卭丘区奍炔夋呥穣娆惹人扔日戎厹邚挼堧婑瞤捼仨毢三桒掻閪森僧杀筛山伤弰奢谁申升尸収书刷衰闩双脽吮说厶忪凁苏狻夊孙唆他囼坍汤夲忑熥剔天旫帖厅囲偷凸湍推吞乇屲歪弯尢危昷翁挝乌夕呷仙乡灱些心星凶休吁吅削坃丫恹央幺倻一囙应哟佣优込囦曰晕帀災兂匨傮则贼怎増扎夈枬张佋蜇贞凧之中州朱抓跩专妆隹宒拙乲宗邹租钻厜尊嘬'
const compare = new Intl.Collator('zh-u-co-pinyin').compare
const order = [...boundaries].sort(compare)
const readings = new Map()
function sound(char) {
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

// Tone-free ICU Han-Latin readings in the same order as boundaries above.
// These forms are only decoder hints. They never replace a person's name.
const syllables = 'a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da dai dan dang dao de den deng di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen feng fiao fo fou fu ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen heng hm hong hou hu hua huai huan huang hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu luan lue lun luo m ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen neng ng ni nian niang niao nie nin ning niu nong nou nu nuan nue nun nuo o ou pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo sa sai san sang sao se sen seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan sui sun suo ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo'.split(' ')
const soundNames = new Map(Array.from(boundaries, (c, i) => [c, syllables[i]]))
function nearSyllable(a, b) {
  const initial = value => value.replace(/^(?:sh|s|x)/u, 'S')
    .replace(/^(?:zh|z|j)/u, 'Z').replace(/^(?:ch|c|q)/u, 'C')
  const x = initial(a), y = initial(b)
  if (x === y) return true
  if (x[0] !== y[0] || x.at(-1) !== y.at(-1) || Math.abs(x.length - y.length) !== 1) return false
  const [short, long] = x.length < y.length ? [x,y] : [y,x]
  return [...long].some((c,i) => i > 0 && /[iu]/u.test(c) && long.slice(0,i) + long.slice(i+1) === short)
}
export function venueHint(terms, line) {
  const complete = /^([一-龥]{2,5})(区|县|市|镇)(图书馆|博物馆|科技馆|文化馆|体育馆|美术馆|档案馆|少年宫)(?:[跟根和与]|[。！？,.!?])?$/u.exec(line.trim())
  if (!complete) return ''
  const [, heard, area, facility] = complete
  const candidates = new Set()
  for (const word of terms) {
    if (word !== area && !word.includes(area) && !word.endsWith(facility)) continue
    const root = word.endsWith(facility) ? word.slice(0, -facility.length) : word
    if (!root.endsWith(area) || root.length !== heard.length+1) return ''
    candidates.add(root.slice(0,-1))
  }
  if (candidates.size !== 1) return ''
  const [name] = candidates
  if (!/^[一-龥]+$/u.test(name) || name === heard) return ''
  let changed = 0
  for (let i = 0; i < name.length; i++) {
    const a = soundNames.get(order[sound(heard[i])-1])
    const b = soundNames.get(order[sound(name[i])-1])
    if (!a || !b) return ''
    if (a === b) continue
    if (!i || ++changed > 1 || !nearSyllable(a,b)) return ''
  }
  return name + area + facility
}

const person =
  /(?:同学|老师|朋友|队友|组员|同事|家人|哥哥|姐姐|弟弟|妹妹|小孩|孩子|儿子|女儿|人名|姓名|学生|同桌|先生|女士|教授|主任|同伴|我叫|他叫|她叫|名叫|姓)(?:的|叫|是|名字是|名字叫|，)?$/u
const humanAction =
  /^(?:同学|老师|先生|女士|教授|博士|本人|同事|哥哥|姐姐|弟弟|妹妹|在场|上台|发言|负责|说过|觉得|告诉我|提到|回家|请假|来到|来了|今天来)/u
const product =
  /(?:品牌|产品|应用|项目|程序|平台|工具|系统|软件|技术|模型|网站|游戏|设备|作品|服务|小组|团队)/u
const nameCue = /(?:叫做?|名为|取名|比如|例如|譬如|包括|简称|也就是|名称是)[：，:, ]*$/u
// An anchor is not a global alias. Require a grammatical entity slot and
// a compatible action on the current clause, even for an established name.
const subjectStart =
  /(?:^|[，。！？：；]|所以|目前|现在|那么|这次|今天|情况下|第[一二三四五六七八九十\d]+(?:点|项|个问题)?)[、，,：:\s]*$/u
const interfaceLocation =
  /^在(?:我们(?:的)?|这个|大|小|这块|我(?:的)?)?(?:屏幕|界面|窗口|客户端|手机|平板|网页|画布|设备|电脑|浏览器|系统|后台|本机|本地|云端|投影|桌面|软件)/u
const digitalContext =
  /字幕|界面|屏幕|操作|软件|按钮|输入|识别|转写|生成|系统|窗口|导入|上传|文件|页面|算法|功能|反馈|点击|模型|应用|程序|客户端|播放|录音|视频|音频/u
const productAction =
  /^(?:工作|使用|操作|运行|安装|启动|打开|加载|上线|开发|测试|展示|生成|绘制|画出|写出|播放|显示|修改|输出|接收|提供|支持|识别|转写|分析|更新|整理|渲染|同步|处理|接入|记录|响应|部署|漏掉|用起来|实现|提炼|理解|区分|纠正|提示)/u
const objectStart = /(?:做|设计|开发|使用|试用|体验|打开|演示|运行|介绍|用|测试|选择|推出|发布|制作)$/u
function productSlot(left, right, context) {
  if (
    objectStart.test(left) &&
    /^(?:$|[，。！？,.!?；;、\s]|的|项目|产品|这[个款]|来|时|之后|以后|进行|去|帮|起初|当时|最初|最早|最开始|最先|初期|初衷|之前)/u.test(
      right,
    )
  )
    return true
  if (
    /把$/u.test(left) &&
    /^(?:交给|装到|放在|部署|安装|展示|发给|推荐给|分享给|提供给|接入|打开|关掉)/u.test(right)
  )
    return true
  if (!subjectStart.test(left)) return false
  if (right.startsWith('在')) return interfaceLocation.test(right)
  if (/^(?:又是|到底是|是)(?:怎么|如何)/u.test(right)) return true
  const action = right.replace(
    /^(?:已经|又|能(?:够)?|只|会|也|目前|正在|仍然|还|就|已|可以|需要|真正|到底|自动|的|要|开始|继续|重新|成功|有可能|可能){0,5}/u,
    '',
  )
  if (productAction.test(action)) return true
  if (digitalContext.test(context) && /^(?:需要|可以|能|会|还要|应该|正在|必须)/u.test(right)) return true
  // A single ASR particle can precede a compound verb. Do not treat an
  // arbitrary person/action as a product without matching local evidence.
  return (
    /^\p{Script=Han}(?:画出|写出|生成|识别|展示|加载|播放|转写|绘制)/u.test(right) &&
    digitalContext.test(context + right.slice(0, 24))
  )
}
const tidy = (s) => s.toLowerCase().replace(/\s/g, '')
// Short loanwords can lose their final syllable or terminal rhotic on ASR.
// Only consider this in an explicit naming clause and require a unique hit.
const borrowed = (s) =>
  s
    .replace(/^au/u, 'o')
    .replace(/([a-z])\1+/gu, '$1')
    .replace(/(?:er|or|a|o)$/u, '')

// In a compound name ASR may hear the same consonant only once across
// word boundaries, including a silent final e. Require a long exact ending,
// a compatible opening sound and at most one weak vowel substitution.
function compoundSound(s) {
  return s
    .replace(/([b-df-hj-np-tv-z])\1+/gu, '$1')
    .replace(/([b-df-hj-np-tv-z])e\1/gu, '$1')
    .replace(/^(?:tch|ch|dj|zh|[tdj])/u, 'J')
}
function closeCompound(heard, name) {
  const a = compoundSound(heard),
    b = compoundSound(name)
  if (a.length < 10 || a.length !== b.length || a.slice(-6) !== b.slice(-6)) return false
  let differences = 0
  for (let i = 0; i < a.length - 6; i++) {
    if (a[i] === b[i]) continue
    if (!i || ++differences > 1 || !/^[aeiouy]{2}$/u.test(a[i] + b[i])) return false
  }
  return true
}

const namedProduct =
  /(?:品牌|产品|应用|项目|程序|平台|工具|系统|软件|模型|网站|游戏|设备|作品|服务)(?:的?(?:全称|名称|名字))?(?:是)?[，,：:\s]*(?:叫做?|名为|取名|比如|例如|譬如|包括|简称|也就是|名称是)[：，:, ]*$/u
function productNaming(previous, left, right) {
  const split =
    !left || /^(?:叫做?|名为|取名|比如|例如|譬如|包括|简称|也就是|名称是)[，,：:\s]*$/u.test(left.trim())
  const tail = (split ? previous.replace(/[。！？.!?]+$/u, '') + left : left).slice(-52)
  if (!namedProduct.test(tail) || person.test(left) || humanAction.test(right)) return false
  const clause = tail.split(/[。！？!?；;\n]/u).at(-1)
  return (
    !/(?:不叫|不是|并非|不要|不应|更正|误听|说错|假如|如果|假设|可能|据说|转述|[“”「」])/u.test(clause) &&
    !/^(?:[?？]|(?:吗|呢)[?？])/u.test(right)
  )
}
function closeSpelling(heard, name) {
  if (heard.length < 3 || /\d/u.test(heard + name)) return false
  if (name.startsWith(heard) && name.length - heard.length <= 2) return true
  if (heard.length >= 4 && borrowed(heard).length >= 2 && borrowed(heard) === borrowed(name)) return true
  return closeCompound(heard, name)
}

export function sessionSpellings(hints) {
  const names = termBudget(hints).terms
  const aliases = glossary(hints).aliases
  const english = names.filter((word) => /^[A-Za-z0-9 ]+$/u.test(word))
  const han = names.filter((word) => /^[\u4e00-\u9fff]{2,12}$/u.test(word))
  const anchored = new Set()
  let previous = ''
  const index = new Map()
  for (const word of han) {
    const key = Array.from(word, sound).join('/')
    index.set(key, index.has(key) ? null : word)
  }
  const lengths = [...new Set(han.map((s) => s.length))].sort((a, b) => b - a)
  return function resolve(text) {
    if (!text) {
      anchored.clear()
      previous = ''
      return { text }
    }
    if (!names.length) return { text }
    const changes = []
    const apply = (heard, name, reason) => {
      if (name !== heard) changes.push({ heard, name, reason })
      return name
    }
    const words = text.replace(/[A-Za-z][A-Za-z0-9]*(?: +[A-Za-z0-9]+)*/gu, (heard, i) => {
      const key = tidy(heard)
      const left = text.slice(0, i).trimEnd()
      const right = text.slice(i + heard.length).trimStart()
      const cue = left || previous.replace(/[。！？.!?]+$/u, '')
      if (person.test(cue) || humanAction.test(right) ||
          /(?:同音|姓名|人名|叫我|听成|误写|不是|不叫|不要叫|并非|“|「)$/u.test(cue)) return heard
      const exact = english.filter((name) => tidy(name) === key)
      if (exact.length) {
        if (exact.length !== 1 || exact[0] === heard) return heard
        // Matching letters do not make an ordinary word a product name.
        // A speaker who spells out an acronym supplies its own evidence.
        const spelled = /^(?:[A-Za-z] +){2,}[A-Za-z]$/u.test(heard)
        const named = productNaming(previous, left, right) ||
          /(?:软件|系统|应用|工具|品牌|项目|产品|平台)(?:是|的)?$/u.test(left) ||
          /^(?:这款|这个)(?:应用|平台|软件|产品|系统|工具)/u.test(right)
        if (!spelled && !named && !productSlot(left, right, text.slice(Math.max(0, i - 80), i))) return heard
        return apply(heard, exact[0], '英文拼写')
      }
      if (!productNaming(previous, left, right)) return heard
      const near = english.filter((name) => closeSpelling(key, tidy(name)) || aliases.get(heard) === name)
      return near.length === 1 ? apply(heard, near[0], '命名语境与近音') : heard
    })
    let result = ''
    for (let i = 0; i < words.length;) {
      let matched = false
      const left = words.slice(Math.max(0, i - 32), i).trimEnd()
      for (const size of lengths) {
        const heard = words.slice(i, i + size)
        if (heard.length !== size || !/^[\u4e00-\u9fff]+$/u.test(heard)) continue
        const name = index.get(Array.from(heard, sound).join('/'))
        if (!name) continue
        const right = words.slice(i + size).trimStart()
        const nearby = previous.slice(-32) + left
        const cue = left || previous.replace(/[。！？.!?]+$/u, '')
        if (
          person.test(cue) ||
          humanAction.test(right) ||
          /(?:同音|人名|名字是|原话是|听成|误写|不是|不叫|不要叫|指的是|并非|“|「)$/u.test(left)
        )
          continue
        const introduction = (nameCue.test(cue) || /^(?:教|交)$/u.test(left)) && product.test(nearby)
        const role =
          /(?:产品|工具|项目|平台|软件|系统|应用|程序)(?:的|是)?$/u.test(left) ||
          /^(?:是由.{1,18}(?:设计|完成|开发|制作|研发)|这(?:款|个)(?:软件|程序|平台|产品|工具))/u.test(right)
        const returning = anchored.has(name) && productSlot(left, right, words.slice(Math.max(0, i - 80), i))
        if (!introduction && !role && !returning) continue
        if (introduction && /^(?:教|交)$/u.test(left) && !right.replace(/[\s。！？.!?]/gu, '')) {
          result = '叫'
          changes.push({ heard: left, name: '叫', reason: '承接上句命名' })
        }
        result += apply(heard, name, introduction ? '命名语境与读音' : '已确认实体与读音')
        anchored.add(name)
        i += size
        matched = true
        break
      }
      if (!matched) result += words[i++]
    }
    previous = result
    return { text: result, changes }
  }
}
