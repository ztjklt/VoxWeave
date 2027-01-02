import { Converter } from 'opencc-js/t2cn'
import { commonsAccess } from './photoAvailability.js'
import { api } from './ai.js'
import { accountScope, accountChanged } from './accountScope.js'
import { canCheckPhotosHere, photoPixels } from './photoReview.js'
import { fileEvidenceURL, fileChecks, identifiedAuthor } from './photoFilePolicy.js'
import {
  clean, contains, matchesTitle, viewHeading, pointsAway, contextRisk,
  sortSubjects, chooseSubject, compareSubjects,
} from './photoSubject.js'
import { searchPublicImages } from './publicPhotoSearch.js'
import { publicImageCredit } from './publicMap.js'
import { hiddenSpeech } from './speechRelations.js'
import { privatePhotoTerm } from './terms.js'
import { hasConditionalContext } from './captionScope.js'

// Caller owns revocable, per-session permission and the final publication
// check. Never derive permission from the text of a talk or from a prior hit.
const unsafe =
  /[?？@#<>“”「」『』"\/\\\d]|[A-Za-z]+:|别|不|勿|禁止|未必|没有|跳过|以后|稍后|待会|下次|将要|预告|打算|准备|计划|假如|举例|比如|引用|转述|他说|她说|图片证据|截图|原图|画布|软件|图表|界面|产品|版本|渲染|想象|手绘|仿真|效果图|旧版|新版|概念版|纪念版|设计稿|预览版|示意|还原图|第[一二三四五六七八九十]+代|[一二三四五六七八九十]号|改型|复刻|仿制|模型|同名|重名|别名|类似|名字|人名|姓名|地址|门牌|街道|小区|公寓|住宅|公司|集团|中心|大学|学校|学院|机构|医院|协会|政府|私人|隐私|内部|个人|账户|账号|电话|邮箱|口令|同学|老师|先生|女士|住在|我家|我司|客户|翻拍|样品|样机|代号|绰号|叫做|指令|标牌|指示牌|告示|剖面|展板|假想|原作|真迹|图纸|参数表|测试版|私有|私下|文件|原片|请勿|暂缓|联系我们|\b(?:no|not|don't|never|next|later|private|internal|person|name|address|street|road|school|university|company|hospital|version|model|rendered|render|rendering|replica|mockup|reproduction|diagram|app|screenshot|secret|token|named|namesake|identical|same name|original|proof|claim|picture of|attributed|he said|she said|sign|signpost|label|poster|blueprint|design|map|edition|prototype|drawing|illustration|mock|rev|mark|ii|iii|iv|vi|vii|viii|ix)\b/iu
// Check the *whole* turn before consuming a polite introduction or a
// physical description. A control instruction is never part of a name.
const controls =
  /锁(?:定|住|屏)|固定(?:画面|镜头|当前)|暂停|冻结|停止(?:切换|跟随|显示|展示)|保留(?:画面|当前)|撤[下除回销掉]|移除|隐藏|删[掉除]|收起|下架|取下|收回|屏蔽|取消|去掉|关闭(?:配图|实景|搜图|检索)|只留文字|保留文字|维持原状|继续锁|拒绝/u
const held =
  /稍(?:晚|等|后)|晚些|待会|等会|一会儿?|过会|回头再|下(?:节|段|回|章|一页)|之后|以后|后面再|将来|将要|预先|预计|随后|二选一|哪[个座处]|疑似|曾用名|近似名|旧址|还是|待核|未确认|复述|引述|照读|朗读|示例|命令|台词|原话|私藏|私密|仅(?:供|限|本地|本机|自己)|自家|住家|家中|居民区|本人|\b(?:hide|skip|remove|cancel|withdraw|withdrawn|lock|locked|hold|freeze|pause|stop|wait|quote|quoted|repeat|example|choose|either|ambiguous|unsure|soon|tomorrow|eventually|will|would|my|your|our|their|his|her|home|backyard|personal|confidential)\b/iu
const lead =
  /^(?:好(?=[，,\s])|现在|这里是|这里|请|我们在|我们|给大家|大家|各位|一起|可以看到|看到的是|看到|看一看|看看|看一下|看|展示的是|展示|欣赏|观赏|介绍一下|介绍|参观了|参观|来到了|来到|眼前是|眼前的|前面是|画面中是|画面里是|这是|这座|这张是|这幅是|这张照片中是|今天|要讲的是|讲的是|照片中是|图片中是|[，,\s])+/u
const english =
  /^(?:(?:[A-Z][a-zA-Z'-]+ ){1,5}(?:National Park|Nature Reserve|Falls|Glacier|Canyon|Reef|Volcano|Mountain|Range|Mountains|Peak|Desert|Caverns|Caves|River|Lake|Island|Islands|Archipelago|Valley|Cliffs|Fjord|Gorge|Crater|Lagoon|Waterfall|Bridge|Tower|Lighthouse|Aqueduct|Pyramid|Palace|Castle|Cathedral|Monument|Memorial|Statue|Arch|Temple|Ruins|Wall|Amphitheatre|Theatre|Basilica|Telescope|Spacecraft|Satellite|Rover|Space Station|Space Shuttle|Probe|Lander|Rocket|Orbiter|Observatory|Viaduct|Dam|Opera House|National Monument|Head Light)|(?:Mount|Lake) [A-Z][a-zA-Z'-]{2,}|(?:[A-Z][a-zA-Z'-]+ )?(?:Tower|Palace|Bridge|Statue|Pyramid|Temple|Mountains|Cliffs|Valley) of [A-Z][a-zA-Z'-]{2,})$/u
const chinese =
  /^[\p{Script=Han}]{2,10}(?:国家公园|森林公园|地质公园|峡谷|大瀑布|瀑布|珊瑚礁|大堡礁|冰川|火山|山脉|山峰|雪山|沙漠|半岛|群岛|海峡|海湾|盆地|高原|平原|雨林|湿地|盐湖|湖泊|山谷|国家保护区|自然保护区|大桥|塔桥|高架桥|跨海桥|歌剧院|大厦|天文台|长城|铁塔|高塔|灯塔|金字塔|大坝|城堡|宫殿|古城|遗址|神庙|大教堂|纪念碑|雕像|石窟|拱门|望远镜|探测器|航天器|航天飞机|空间站|火星车|月球车|人造卫星|运载火箭|着陆器|飞船)$/u
const generic =
  /^(?:这|那|一|某|另|有|最|很|先|再|还|去|想|请|快|有|要|带|会|从|到|让|向|从前|第一|第二|新建|全新|普通|著名|美丽|高大|当地|本地|现代|世界|中国的|大型|小型|蓝色|红色|自然|城市|示例|试验|测试|原来|类似|同样|相同|传说|假设|昨天|明天|前面|周边|前往|到达|想看|好像|那里|我|你|他|她|它|咱们)|[与和及或的了是把在到将说叫看]|^(?:The|A|An|Some|New|Old|Large|Blue|Red|Small|Beautiful|Famous|Local|Example|Test|Public|Historic|National|Modern|Space) |\b(?:and|or|for|near|at|from|by)\b/iu

// A geographic noun at the end of an ordinary sentence is not a
// landmark. Infer no proper name from a movement or a drawing instruction.
const ordinaryPhrase =
  /一[座片条处个艘台架幅张]|(?:飞|走|跨|穿|越|路|游|跑|驶|飘|吹|爬|坐|见|听|绕|去|看|读|讲|提|拍)过|穿越|流过|掠过|靠近|沿着|经过|落进|散步|游览|参观|探访|拜访|带领|进入|指向|画出|画个|画一|描绘|想象|举个|给我|向着|出现|搭建|摆放|吹拂|拍摄|喜欢|记得|属于|出发|离开|遇见|住进|住址|地址|位置|代替|搭乘|骑行|就叫|称为|上次|此前|下一|暂时|隐去|请先|有人|走向|看向|\b(?:somebody|someone|my|our|your|his|her|their|visit|visiting|seen|picture|real|another|future|nearby|newer|older|replica|unnamed|unknown|draw|show)\b|['’]s /iu

// Only a complete, short public subject in a limited frame. In particular,
// do not send arbitrary named-entity substrings or the surrounding sentence.
export function photoTerm(text) {
  if (typeof text !== 'string' || text.length > 150) return ''
  const line = text.normalize('NFKC').trim()
  if (
    !line ||
    privatePhotoTerm(line) ||
    hiddenSpeech(line) ||
    unsafe.test(line) ||
    controls.test(line.replace(/\s+/gu, '')) ||
    held.test(line) ||
    hasConditionalContext(line)
  )
    return ''
  const term = line
    .replace(/[。!.]+$/u, '')
    .replace(lead, '')
    .replace(/^(?:This is|Here is|Look at|We can see) /u, '')
    // Only an initial subject in a plain, affirmative physical description.
    // No named-entity mining of later clauses or a quoted comparison.
    .replace(/[，,]?\s*(?:横跨|位于|坐落在|矗立在|覆盖着|耸立在|连接着|建于|始建于|流经)[\p{Script=Han}]{2,24}$/u, '')
    .replace(/ (?:spans|stands in|is located in|rises above|flows through) [A-Za-z ]{3,38}$/u, '')
    .replace(/的(?:外观|结构|形状|风景|历史|全景|夜景|建造过程|实景|照片)$/u, '')
    .trim()
  if (term.length < 4 || term.length > 40 || privatePhotoTerm(term) || generic.test(term) || ordinaryPhrase.test(term)) return ''
  return english.test(term) || chinese.test(term) ? term : ''
}

const unsuitable =
  /\b(?:replica|reproduction|copy|miniature|disaster|firefighters?|work crews?|construction workers?|damaged?|debris|accident|mugshot|tourist group|group photo|road closure|traffic sign|model|version|proposed|former|historical|archive|historical photo|exhibition|reconstruction|render|painting|poster|sketch|drawing|logo|map|diagram|cutaway|cross section|schematic|blueprint|infographic|graph|chart|stamp|postcard|signs?|signage|signpost|notice board|display board|label|billboard|illustrated|surrogate|screenshot|portrait|selfie|collage|panorama of|ai generated|generated by|under construction|demolished|before|after|view from|near|named after|disambiguation|other|fictional|fake|unrelated|not)\b|复刻|仿制|同名|模型|示意|游戏|截图|艺术想象|合成|施工|旧版|新版|复制品|效果图|附近|地图|歧义|想象图|告示|指示牌|说明牌|标志牌|剖面|截面|图解|展板|游客照|人物肖像/iu
// The subject of a file can be a souvenir, a label or a person even if its
// media record also depicts the named place. Apply this to file metadata,
// not to the name of the site in the presentation.
const secondarySubject =
  /\b(?:plaques?|commemorative tablets?|inscriptions?|display panels?|placards?|billboards?|souvenirs?|leaflets?|tourists?|visitors?|spectators?|posing|poses? (?:for|in|at|by)|tour group|group of people|crowd|headshot|artist(?:'s|s)? (?:impression|concept|illustration)|concept art|during (?:assembly|construction|testing)|under repair|assembly of|close up of (?:a|an|the)|construction site|launch preparations?|ground controllers?|workers? (?:inspect|repair|assemble))\b|铭牌|揭牌|告示牌|招牌|展板|合照|合影|摆拍|游客|制作过程|产品局部|部件特写|宣传页/iu

function validIntent(term, intent) {
  const q = intent?.query
  return (
    !intent?.skip && !intent?.ambiguous && !intent?.uncertain &&
    (intent?.confidence === undefined || intent.confidence === 'high') &&
    intent?.subject === term &&
    ['place', 'object'].includes(intent.kind) &&
    typeof q === 'string' &&
    q.length <= 64 &&
    !privatePhotoTerm(q) &&
    /^[A-Za-z][A-Za-z'-]+(?: [A-Za-z][A-Za-z'-]+){1,6}$/u.test(q) &&
    !unsafe.test(q) && !held.test(q) &&
    !generic.test(q) &&
    !unsuitable.test(q) &&
    (!english.test(term) || (q === term && (intent.literal === undefined || intent.literal === true) &&
      (intent.gallery === undefined || intent.gallery === term))) &&
    (intent.gallery === undefined || (typeof intent.gallery === 'string' &&
      !privatePhotoTerm(intent.gallery) &&
      /^[A-Za-z][A-Za-z'-]+(?: [A-Za-z][A-Za-z'-]+){0,6}$/u.test(intent.gallery) &&
      (' ' + q.toLowerCase() + ' ').includes(' ' + intent.gallery.toLowerCase() + ' '))) &&
    Array.isArray(intent.exclude) &&
    intent.exclude.length <= 5 &&
    intent.exclude.every((x) => typeof x === 'string' && x.trim().length >= 2 &&
      x.length <= 24 && !privatePhotoTerm(x))
  )
}

// This checks metadata, not the pixels' meaning. A translated query alone
// cannot corroborate a Chinese name. Ambiguous results stay in manual search.
let simplified
function chineseName(value) {
  simplified ||= Converter({ from: 't', to: 'cn' })
  return simplified(value.normalize('NFKC')).replace(/[ ·]/gu, '')
    .replace(/大瀑布$/u, '瀑布')
}
function sameName(name, labels) {
  return labels.some(x => chineseName(x) === chineseName(name))
}

// For multilingual filenames require two independent signals. The full
// English name must introduce the caption, and the actual Commons gallery
// must include that file or its filename must repeat a distinctive word.
const genericWord = /^(?:lake|canyon|river|valley|desert|island|islands|castle|temple|station|shuttle|probe|rocket|national|park|state|mount|tower|bridge|harbour|opera|house|light|head|falls|glacier|space|telescope|rover|satellite|lighthouse|aqueduct|palace|canyon|observatory|dam|mountain|pyramid|monument|great|grand|waterfall|viaduct)$/u
function captionNamesSubject(description, name, stem, album) {
  const label = clean(name)
  const caption = viewHeading(description)
  if (caption !== label && !caption.startsWith(label + ' ')) return false
  const rest = caption.slice(label.length).trim()
  if (rest && !/^(?:in|on|at|from|over|by|during|seen from|across|spans|stands|rises)\b/u.test(rest) &&
      viewHeading(description.split(/[.,(]/u)[0]) !== label) return false
  const heading = viewHeading(stem)
  if (heading.startsWith(label + ' ') && !matchesTitle(stem, name)) {
    const after = heading.slice(label.length + 1)
    if (!/^(?:from |at |in |view |on |by |over |during |seen from )/u.test(after)) return false
  }
  if (album) return true
  const distinct = label.split(' ').filter(x => x.length >= 4 && !genericWord.test(x))
  return distinct.length > 0 && distinct.every(x => contains(stem, x))
}

// P180 supplies another independent match, not an exemption from name,
// license, attribution, origin or geographic checks. A named viewpoint in a
// national park may be the subject. A place merely visible from the named
// landmark and a suffix that changes the object's identity are not.
function depictedName(stem, description, name) {
  const label = clean(name)
  const title = clean(stem)
  if (!contains(description, name) && !matchesTitle(stem, name)) return false
  const collection = /^ +[-–—] +[a-zA-Z]{2,6} +[-–—] +(?:[a-zA-Z]+ )?\d{1,4}\b/u
  const setPhoto = clean(stem).startsWith(label + ' ') &&
    collection.test(stem.slice(name.length)) && contains(description, name)
  if (title.startsWith(label + ' ') && !matchesTitle(stem, name) && !setPhoto &&
      !/^(?:from|at|in|view|on|by|over|during|looking|seen|aerial|sunrise|sunset|night|panorama|north|south|east|west|upper|lower)\b/u
        .test(title.slice(label.length + 1))) return false
  return contains(title, name) || matchesTitle(stem, name) ||
    captionNamesSubject(description, name, stem, true) ||
    /\b(?:national park|canyon|mountain range|glacier|valley|reserve)$/u.test(label)
}

function photoCredit({ source, title, author, license }) {
  return { source, title, author, license, credit: 'Wikimedia Commons · ' + author + ' · ' + license }
}

function localGalleryMatch(stem, description, term, intent, labels, title) {
  if (!title || unsafe.test(title) || unsuitable.test(title) || secondarySubject.test(title)) return false
  const source = intent.gallery || intent.query
  if (clean(intent.query) !== clean(source)) return false
  if (chinese.test(term) ? !sameName(term, labels) : clean(term) !== clean(source)) return false
  // A shared distinctive name anchors the redirect. A landmark's category,
  // author, or caption alone is insufficient, even with a Wikibase ID.
  const words = clean(source).split(' ').filter(w => w.length >= 4 && !genericWord.test(w))
  if (!words.length || !words.every(w => contains(title, w))) return false
  if (!chinese.test(term)) {
    const category = clean(source).split(' ').at(-1)
    if (!clean(title).split(' ').some(w =>
      w === category || (w.length >= 6 && category.length >= 6 &&
        Math.abs(w.length - category.length) === 1 && (w.startsWith(category) || category.startsWith(w))),
    )) return false
  }
  return matchesTitle(stem, title) && contains(description, title)
}

function verified(item, term, intent, labels, album, depicts, localTitle, exactName) {
  const { source, preview, title, author, license } = item
  const description = item.description.slice(0, 250)
  if (
    !/^(?:CC0(?: 1\.0)?|Public domain)$/iu.test(license) ||
    !identifiedAuthor(author) ||
    !/^[\p{L}\p{N} _’'(),.–—-]{3,150}\.(?:jpe?g|png)$/iu.test(title) ||
    unsuitable.test(clean(title + ' ' + item.description)) ||
    secondarySubject.test(clean(title + ' ' + item.description)) ||
    description.length < 8 ||
    !description.trim() ||
    // An unusable licence line must not displace another eligible file
    // when the three previews are chosen. Recheck it on publication too.
    !publicImageCredit(photoCredit(item))
  )
    return false
  const stem = title.replace(/\.[^.]+$/u, '')
  const subject = [intent.query, intent.gallery].find(
    (x) => x && x.trim().split(/ +/u).length >= 2 &&
      ((contains(description, x) && (matchesTitle(stem, x) ||
       captionNamesSubject(description, x, stem, album))) ||
       (depicts && depictedName(stem, description, x))),
  )
  const local = !subject && (depicts || album) &&
    localGalleryMatch(stem, description, term, intent, labels, localTitle)
  if (!subject && !local) return false
  const name = local ? localTitle : subject
  if (pointsAway(stem, name) || pointsAway(item.description, name)) return false
  const qualifier = local ? '' : clean(intent.query).replace(clean(subject), '').trim()
  // A translated query can add descriptive words. They cannot override
  // an independently attested full name on the exact Commons object.
  const exactEntity = local || depicts && (clean(term) === clean(subject) ||
    (chinese.test(term) && sameName(term, labels)))
  const fullName = exactName && subject === intent.gallery &&
    matchesTitle(stem, subject) && contains(description, subject) &&
    chinese.test(term) && sameName(term, labels)
  if (qualifier && !exactEntity && !fullName && !contains(description, qualifier)) return false
  if (chinese.test(term) && !description.includes(term) && !sameName(term, labels)) {
    if (labels.length && !labels.some(label => chineseName(label).length >= 2 && chineseName(term).endsWith(chineseName(label)))) return false
    // Require an independently stated geographic qualifier AND the same
    // physical category, in addition to the named Commons title and caption.
    const classes = [
      [/桥$/u, /\bbridge$/iu],
      [/塔$/u, /\b(?:tower|lighthouse)$/iu],
      [/公园$/u, /\bpark$/iu],
      [/大厦$/u, /\bbuilding$/iu],
      [/峡谷$/u, /\bcanyon$/iu],
      [/大坝$/u, /\bdam$/iu],
      [/歌剧院$/u, /\bopera house$/iu],
      [/瀑布$/u, /\bfalls$/iu],
      [/冰川$/u, /\bglacier$/iu],
      [/望远镜$/u, /\btelescope$/iu],
    ]
    if (!qualifier || qualifier.length < 3 || !classes.some(([cn, en]) => cn.test(term) && en.test(subject)))
      return false
  }
  try {
    const page = new URL(source),
      file = new URL(preview)
    // Commons adds analytics to thumbnail URLs. Accept only those fields
    // and never send them on the image request.
    for (const key of file.searchParams.keys())
      if (!/^utm_(?:source|campaign|content)$/u.test(key)) return false
    file.search = ''
    if (
      [page, file].some(
        (u) => u.username || u.password || u.search || u.hash || u.protocol !== 'https:' || u.port,
      )
    )
      return false
    if (
      page.hostname !== 'commons.wikimedia.org' ||
      !['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(file.hostname)
    )
      return false
    const filename = title.replaceAll(' ', '_')
    const path = decodeURIComponent(file.pathname).match(
      /^\/wikipedia\/commons\/thumb\/([a-f0-9])\/\1[a-f0-9]\/([^/]+)\/(\d{3,4})px-([^/]+)$/u,
    )
    if (decodeURIComponent(page.pathname) !== '/wiki/File:' + filename ||
        !path || path[2] !== filename || path[4] !== filename ||
        +path[3] < 540 || +path[3] > 1280) return false
    const direct = matchesTitle(stem, name)
    const leading = captionNamesSubject(description, name, stem, true)
    const confirmed = contains(description, name) || (chinese.test(term) && description.includes(term))
    const namedFile = direct || contains(stem, name) || captionNamesSubject(description, name, stem, false)
    const tier = !confirmed || !namedFile || contextRisk(item, name) ? 0 : direct && leading ? 2 : 1
    const rank = (direct ? 4 : 0) + (leading ? 3 : 0) +
      (contains(stem, name) ? 2 : 0) + (item.width >= item.height ? 1 : 0)
    // In a browser without the optional local pixel check we require
    // the exact gallery's structured depicts statement, a verbatim name
    // and two independently leading file labels. No translated guess.
    const primary = depicts && tier === 2 && exactEntity && !qualifier &&
      clean(intent.gallery || intent.query) === clean(name)
    return { tier, rank, primary }
  } catch {
    return false
  }
}

const maxBytes = 4 * 1024 * 1024
function validHeader(bytes, type) {
  if (bytes.length < 64) return false
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const fits = (w, h) => w >= 540 && h >= 320 && w <= 1280 && h <= 1920
  if (type === 'image/png')
    return (
      v.getUint32(0) === 0x89504e47 &&
      v.getUint32(4) === 0x0d0a1a0a &&
      v.getUint32(12) === 0x49484452 &&
      v.getUint32(bytes.length - 8) === 0x49454e44 &&
      fits(v.getUint32(16), v.getUint32(20))
    )
  if (v.getUint16(0) !== 0xffd8 || v.getUint16(bytes.length - 2) !== 0xffd9) return false
  for (let i = 2; i + 9 < bytes.length;) {
    if (bytes[i++] !== 255) return false
    const marker = bytes[i++],
      len = v.getUint16(i)
    if (len < 2 || i + len > bytes.length) return false
    if ([0xc0, 0xc1, 0xc2].includes(marker)) return len >= 8 && fits(v.getUint16(i + 5), v.getUint16(i + 3))
    i += len
  }
  return false
}
async function download(item, signal, fetcher, decode, sample) {
  const preview = item.preview.split('?')[0]
  const res = await fetcher(preview, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
  const type = res.headers.get('content-type')?.split(';')[0]
  if (
    !res.ok ||
    res.redirected ||
    (res.url && res.url !== preview) ||
    type !== (/\.png$/iu.test(item.title) ? 'image/png' : 'image/jpeg') ||
    +res.headers.get('content-length') > maxBytes
  ) {
    await res.body?.cancel()
    return null
  }
  const reader = res.body.getReader(),
    parts = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((n += value.byteLength) > maxBytes || signal.aborted) {
      await reader.cancel()
      return null
    }
    parts.push(value)
  }
  const blob = new Blob(parts, { type }),
    bytes = new Uint8Array(await blob.arrayBuffer())
  if (!validHeader(bytes, type) || signal.aborted) return null
  const image = await decode(blob)
  try {
    if (
      signal.aborted ||
      image.width < 540 ||
      image.height < 320 ||
      image.width > 1280 ||
      image.height > 1920
    )
      return null
    let binary = ''
    for (let i = 0; i < bytes.length; i += 16384)
      binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
    let pixels
    if (sample && !signal.aborted) {
      try { pixels = sample(image) } catch {}
    }
    return { src: 'data:' + type + ';base64,' + btoa(binary), pixels }
  } finally {
    image.close?.()
  }
}

export async function findAutomaticPhoto(
  { term, sessionId, signal, photoLimit, photoMode },
  {
    request = api, fetcher = fetch, decode = globalThis.createImageBitmap,
    sample = canCheckPhotosHere() ? photoPixels : null,
  } = {},
) {
  if (
    commonsAccess.remaining() > 0 ||
    !term ||
    term !== photoTerm(term) ||
    typeof sessionId !== 'string' ||
    !/^[A-Za-z0-9_:-]{1,100}$/u.test(sessionId) ||
    signal?.aborted ||
    !decode
  )
    return null
  try {
    const scope = accountScope.capture(['deepseek'])
    // Only loopback in production. Test adapters can supply isolated pixels
    // with a stub request. Hosted sessions never send images to the host.
    const local = !!sample && (request !== api || canCheckPhotosHere())
    const deadline = AbortSignal.timeout(local ? 55000 : 32000)
    const stop = signal ? AbortSignal.any([signal, deadline]) : deadline
    const intent = await request('photo-intent', {
      term, sessionId, approved: true, ...(photoLimit !== undefined && { photoLimit }), ...(local && { localReview: true }),
    }, stop)
    if (stop.aborted || !validIntent(term, intent)) return null
    const automatic = photoMode === 'auto'
    const files = fileChecks()
    let lastLookup = 0
    const get = async (url, options) => {
      const combined = AbortSignal.any([stop, options.signal])
      if (commonsAccess.remaining()) throw Error('图库暂时繁忙')
      if (fetcher === globalThis.fetch && url.startsWith('https://commons.wikimedia.org/')) {
        const delay = lastLookup + 2100 - Date.now()
        if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay))
        lastLookup = Date.now()
      }
      combined.throwIfAborted()
      if (!scope.valid()) throw Error(accountChanged)
      const metadata = fileEvidenceURL(url)
      const target = metadata || url
      const res = await fetcher(target, { ...options, signal: combined, ...(automatic && { cache: 'no-store' }) })
      commonsAccess.observe(res)
      if (res.redirected || (res.url && res.url !== target)) throw Error('unexpected redirect')
      return metadata ? files.response(res) : res
    }
    const token = local && typeof intent.localReview === 'string' &&
      /^[a-f0-9-]{36}$/iu.test(intent.localReview) && intent.localReview
    if (automatic && Object.hasOwn(intent, 'localReview') && !token) return null
    const profiles = new Map()
    const matches = await searchPublicImages(intent.query, get, intent, {
      automatic,
      translated: chinese.test(term),
      withPixels: !!token,
      primaryOnly: automatic && !token,
      confirmsName: labels => sameName(term, labels),
      accept: (photo, labels, album, depicts, localTitle, exactName) => {
        const profile = verified(photo, term, intent, labels, album, depicts, localTitle, exactName)
        if (automatic && !(token ? profile?.tier > 0 : profile?.primary)) return false
        if (profile) profiles.set(photo, profile)
        return !!profile
      },
    })
    if (stop.aborted) return null
    const list = matches.filter(files.eligible)
    sortSubjects(list, profiles)
    const options = []
    const seen = new Set()
    for (const item of list) {
      if (stop.aborted || commonsAccess.remaining() || options.length >= (token ? 3 : 1)) break
      if (seen.has(item.source)) continue
      if (seen.size >= (token ? 3 : 1)) break
      seen.add(item.source)
      try {
        const picture = await download(item, stop, get, decode, token ? sample : null)
        if (picture) options.push({ item, profile: profiles.get(item), ...picture })
      } catch {
        if (stop.aborted) return null
      }
    }
    if (!options.length || stop.aborted || !scope.valid()) return null
    let scores
    if (token && options.every(o => o.pixels)) {
      try {
        const review = await request('photo-review', {
          sessionId, token, pixels: options.map(o => o.pixels),
        }, stop)
        scores = review?.scores
      } catch {}
    }
    const choice = chooseSubject(options, scores)
    if (!choice || stop.aborted || !scope.valid()) return null
    const { src, item, profile } = options[choice.index]
    // A failed, timed out or inconclusive visual check cannot fall
    // through to the metadata-only path. A miss needs no presenter action.
    if (automatic && !(token ? choice.clear && profile.tier > 0 : profile.primary)) return null
    const selected = {
      src, ...photoCredit(item),
      ...(token && { visuallyChecked: choice.clear }),
    }
    if (automatic) {
      const hit = Object.freeze(selected)
      approvedViews.set(hit, { term, sessionId, signal, valid: scope.valid })
      return hit
    }
    return token ? compareSubjects(selected, options, scores, choice) : selected
  } catch {
    return null
  }
}

// A result is usable exactly once, by its own live request. A copied
// job, a late reply from another run and a caller-supplied flag cannot
// turn a presenter's preview into an automatically publishable image.
const approvedViews = new WeakMap()
export function takeLivePhoto(result, term, sessionId, signal) {
  const evidence = approvedViews.get(result)
  approvedViews.delete(result)
  return !!evidence && evidence.sessionId === sessionId && evidence.term === term &&
    signal === evidence.signal && !signal?.aborted && evidence.valid() && !!publicImageCredit(result)?.author
}
export async function proposedPhoto(input, adapters) {
  const result = await findAutomaticPhoto(input, adapters)
  if (!result) return null
  if (input.photoMode !== 'auto') result.candidate = true
  return result
}
