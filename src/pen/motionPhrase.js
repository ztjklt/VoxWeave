// These are grammar fragments, never replacements in a transcript. Keep
// the full span, including the classifier, modifier and destination, so
// stale choices can be checked against exactly the words on the canvas.
const place = '(?:家|教室|仓库|客厅|大厅|会场|办公室|门厅|房间|院子?|屋子?|楼|房|门|阳台|厨房|走廊|车间|室)(?:口|内|里|外|前|后|上|下|面|头)?'
const destination = '(?:' + place + '|[墙屋]角|[墙窗门桌路床]边|门旁|角落|中间|旁边|外面|里面)'
const direction = '(?:(?:[进出回到]|走[进出到])了?' + destination + '|了?(?:[进出过回][来去]|起来)|走)'
const surface = '(?:[小木矮书餐]桌|桌子?|茶几|地毯|地板|地|垫子|台子)(?:边上?|旁边?|前面?|周围|上面?|附近)'
const approach = '(?:进到?|走进|走出|出|走到|跑到|赶到|回到?|到)'
const posture = '(?:蹲下(?:身[子来]?|[去来])?|弯下?腰|俯下?身|转[过回]?身|站起来|起身)'
const when = '(?:的?时候|时|之?后|以后|那会儿?)'

const arrival = new RegExp('^(?:刚刚?|刚一|一)?' + approach + destination + '(?:' + when + ')?(?:就|便)?','u')
const location = new RegExp('^(?:(?:正?在|坐在|站在|蹲在|围坐在|围在)?' + surface +
  '|(?:在|坐在|站在|蹲在)?(?:[里外]面|[里外]头|[屋室门][内外]|阳台上?|院子里)|(?:围|绕|围坐)着(?:[小木矮书餐]桌|桌子?|茶几))','u')
const movement = new RegExp('^'+posture+'(?:'+when+')?(?:就|便)?','u')

// A frame only describes time, position or posture. It may not provide
// the following clause with an actor. No open-ended skip over a phrase.
export const motionFrame = lead => arrival.exec(lead) || location.exec(lead) || movement.exec(lead)

// Only explicit human roles. Never infer another actor from a product,
// the name of a place, a possessor, or an anonymous number of workers.
const localRole = /^(?:(?:[有这那]?(?:一?[名位个]))?(?:[大小][哥姐嫂]|[男女]生|球员|快递员|送货员|搬运工|工友|路人|行人|客人|阿婆|阿公)|有人)/u
export const motionRole = lead => localRole.exec(lead)?.[0]

// Each composable noun has a physical head and compatible classifiers.
// In particular, material between 推 and 车 can only be an actual load.
const noun = (unit,body) => '(?:(?:[一这那]|[这那]一)['+unit+'])?(?:'+body+')'
const table = noun('张','(?:[小大木书方餐]桌子?|桌子)')
const load = '(?:(?:装[着有满]|放[着满]|堆满|盛满|满载|载[着有满])了?(?:[几一两][个件箱包本摞]|一摞摞)?' +
  '(?:纸?箱子?|纸盒|木箱|货物|包裹|快递|工具|行李|杂物|物资|书[本籍]?|器材|货品|货|零件)的)'
const cart = noun('辆',load+'?(?:手推车|小推车|平板车|小板车|推车)')
const umbrella = noun('把','雨?伞')
const ball = '(?:(?:一|[这那]一?)?[颗只个])?(?:皮球|球)'
const hands = '(?:用?(?:双手|两只?手)|稳稳地?)?'
const screw = '(?:地(?:面|板)?上(?:的)?)?' + noun('颗枚个','(?:小|细小的?|小小的)?(?:螺丝钉?|螺钉)')
const plane = noun('架','(?:(?:刚|自己)?折好?的|手里的)?纸飞机')
const clothes = '(?:[这那]?[一两三四五六七八九几]?件)?(?:洗[过好完]的|湿的?)?(?:衣服|衬衫|上衣)'
const tower = '(?:(?:[这那一]座)?积木塔|积木)'
const forms = [
  ['tableLift','(?:[把将]'+table+'抬(?:了?起|'+direction+')|抬(?:起了?|了|着)?'+table+'(?:'+direction+')?)'],
  ['handcartLean','推(?:着|起了?|了)?'+cart+'(?:'+direction+')?'],
  ['umbrellaFold','(?:[把将](?:自己的)?'+umbrella+'(?:收(?:好|拢|起|了?起来)|合[上起])|(?:收[起拢好]?|合[上起])了?'+umbrella+')'],
  ['catchBall',hands+'(?:[把将]'+ball+'接[住稳]|接[住稳]了?'+ball+')'],
  ['tinyScrew','(?:[把将]'+screw+'[捡拾]了?起来|[捡拾]起了?'+screw+')'],
  ['planeLaunch','(?:[把将]'+plane+'[扔投飞抛掷]了?出去|(?:放飞|[扔投抛掷]出)了?'+plane+')'],
  ['clothesline','(?:[把将]'+clothes+'(?:[晾晒]了?起来|[晾挂晒](?:在|到)了?[晾晒]衣绳上)|(?:晾晒|[晾晒](?:着|起)?)了?'+clothes+')'],
  ['blockBalance','(?:搭|摆|叠)(?:起了?|着|了)?'+tower],
].map(([id,body])=>[id,new RegExp(body+'(?=(?:了|啦|呀|啊)?[。！.!]?$)','u')])

export function motionPhrase(label) {
  if (typeof label!=='string' || label.length>48 || !/[抬推收合接捡拾飞晾晒搭摆叠]/u.test(label)) return
  for (const [id,re] of forms) {
    const match = re.exec(label)
    if (match) return {id,word:match[0]}
  }
}
