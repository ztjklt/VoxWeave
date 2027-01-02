import { accessoryFollow, splitAccessory } from './accessory.js'
import { placeInBackground } from './placeUse.js'
import { actionForms, isSingleScene, literalAction, occupationSuffix, onePerson, singleVariant } from './actionScope.js'
import { ungroundedCamera, virtualItem } from '../motion/stockSubject.js'

// The four-field drawing tuples remain the source for the shelf and manual PNGs.
// A word shared by different subjects needs an explicit reading, never pack order.
const primary = {
  customerQueue:'排队等候', bike:'自行车 单车 骑行', ai:'智能助手', team:'团队合作 团队协作 齐心协力',
  creativity:'创意 灵感 奇思妙想', inspiration:'灵光一现 灵感迸发',
  privacy:'密码锁', study:'阅读 读书', music:'留声机', film:'胶卷',
  clock:'时钟 钟表', deadline:'倒计时', factory:'车间',
  lab:'实验室 化学实验', microscope:'显微镜', doctor:'听诊器',
  vital:'心跳 心脏', seed:'幼苗 萌芽', planting:'园艺', travel:'旅途 远行',
  space:'太空', podcast:'播客 录音棚', coding:'写代码', parcel:'快递',
  food:'面条 拉面', wifi:'无线网络', monitor:'电脑屏幕', cloudDisk:'云存储',
  speaker:'音响 扬声器', telescopeSearch:'望远镜 观星',
  telescope:'天文望远镜 天文观测', scales:'天平 权衡 权衡利弊', weights:'砝码',
  planet:'行星', satellite:'卫星', compass:'指南针', scroll:'画卷', badminton:'羽毛球',
  // A dedicated object can be more specific than a former scene or accessory.
  keychain:'钥匙扣 钥匙串', bookShelf:'书架', robotArm:'机械臂', piston:'活塞',
  router:'无线路由器',
}

// Literal colloquial nouns only. Recognition keeps the actual matched spelling.
const spoken = {
  harbor:'码头 船埠 栈桥码头', meeting:'例会 周会 晨会 早会',
  bedlock:'赖床 起不来床 被窝不放人 起床失败',
  puzzled:'满脑子问号 一脑袋问号 满脑子都是问号 满眼问号',
  stumped:'给难住了 把我难住了 被难住了 难住我了 难住了',
  flatOut:'想躺平 只想躺平 决定躺平 躺平一会儿',
  paddle:'看着淡定 看起来淡定 看起来很淡定 一脸淡定',
  heldIt:'笑到绷不住 笑得绷不住 笑到没绷住 笑得没绷住 绷不住了',
  melonSeat:'吃个瓜 吃个小瓜 等着吃瓜 旁边吃瓜',
  toast:'敬自己 致敬自己 敬努力的自己 敬辛苦的自己 敬今天的自己',
  customerQueue:'排队等候 排队买东西 柜台排队 收银台排队',
  auto:'小汽车 小轿车', phone:'手提电话', laptop:'电脑 笔记型电脑',
  desktop:'桌上电脑 桌面电脑', monitor:'电脑显示器', headphones:'头戴式耳机',
  microphone:'传声器', wifi:'无线网', camera:'数码相机',
  clock:'闹表', book:'书籍 故事绘本', lightbulb:'电灯泡',
  bus:'巴士', taxi:'的士 计程车', ferry:'摆渡船', train:'火车头',
  panda:'熊猫', rabbit:'小兔 小兔子', coralReef:'珊瑚',
  guitar:'吉它 木吉它', picnic:'野炊垫', glassWater:'水杯 玻璃杯',
  thermometer:'体温表', warehouse:'仓库 库房', receiptRoll:'小票',
  labelPrice:'价签', shopSign:'店招 招牌', piggyBank:'钱罐',
  solarPanel:'太阳能电板', powerGrid:'输电铁塔 高压线塔 供电塔',
  waterDam:'拦水坝', earthDigger:'挖土车', robotArm:'机械手',
  conveyor:'输送皮带', sorting:'垃圾分类箱',
  saplingPartners:'栽树 种树 植树', shoreCleanup:'捡垃圾 捡起垃圾 捡塑料瓶',
}

// Manual lookup can include a single character, an acronym, a prop or a broad term.
const browse = {
  calendarSnail:'周一 星期一 礼拜一', chip:'CPU 处理芯片', keyboard:'Keyboard',
  mouse:'Mouse', monitor:'Monitor', guitar:'Guitar', violin:'Violin', piano:'Piano',
  appWindow:'App', browser:'Browser',
  cat:'猫', petDog:'狗 犬 宠物', whale:'鲸', umbrella:'伞 雨伞', book:'书 绘本',
  clock:'钟', shoeRack:'雨靴 鞋子', writing:'笔', microphone:'麦 录音 MIC Microphone',
  laptop:'笔记本 计算机 PC Laptop', notebook:'笔记本 本子 笔记', desktop:'电脑 计算机 PC',
  electricCar:'电动车 新能源车', bicycleHelmet:'头盔', vr:'VR', phone:'电话',
  ai:'AI 人工智慧', dna:'DNA 基因', presentation:'PPT 演示', wifi:'WiFi Wi-Fi',
  router:'WiFi Wi-Fi', network:'网络 联网', cloudSync:'同步',
  photoAlbum:'照片 相片 图片', camera:'照相 照片 相片 图片 Camera', easel:'海报', mailApp:'电子邮件 邮箱', mail:'信 手写信',
  store:'小店 店面', meeting:'会议 例会', inventory:'库存', shopSign:'招牌',
  shopper:'购物 买东西', warehouse:'仓储', receiptRoll:'票据', bus:'公交',
  subway:'轨道交通', station:'车站', telescopeSearch:'观测', wateringCan:'水壶',
  marble:'弹珠', constructionCrane:'吊车 起重机', options:'选项', strategy:'策略',
  plan:'计划', idea:'想法', decision:'决策', keyPoint:'重点 要点', confidence:'自信',
  equity:'公平', hypothesis:'假设', exception:'例外', coordination:'协调', reconcile:'和解',
  puzzleSolved:'解谜', questionEvidence:'证据', relax:'休息', fishBreak:'摸鱼',
  pieMaker:'画饼', heldIt:'偷笑 憋笑', photoFinish:'踩点', moreTabs:'多窗口',
}

// Preserve old shelf tags without letting these words alone supply a live picture.
const quiet = new Set([
  '投资组合','大理石台面','大理石板','扑满','音频','声音','手机端','字幕组',
  '搬好小板凳','一直在加载','加载转圈','卡在加载',
  // Legacy map aliases must not turn a request for an image into a camera.
  '图片','海报','照片',
])

// An abstract reading and a personal aside have independent existing gates.
// A new unassigned collision stays searchable until somebody chooses its reading.
const readings = new Map([
  // The literal object retains its normal reading. The alternate needs
  // two observed participants before it can draw a shared action.
  ['搭帐篷', ['tentPitch']],
  ['包饺子', ['dumplingPartners']],
  // Keep the kite's original search and spoken terms. The runner also
  // requires an explicit person and an entire observed predicate.
  ['放风筝',['kite','kiteRun']],
  ['一团乱麻',['complicated','tangled']],
  ['豁然开朗',['puzzleSolved','eureka']],
])
const words = text => text ? text.split(/\s+/u).filter(Boolean) : []
const fold = text => text.normalize('NFKC').toLowerCase().replace(/[‐‑‒–]/gu,'-')
const unique = list => [...new Set(list)]

// Only inspect the immediate noun boundary. Do not borrow a second occurrence,
// an artist's title or the shelf query as positive evidence.
const segmenter = typeof Intl.Segmenter === 'function' &&
  new Intl.Segmenter('zh-CN', { granularity:'word' })

// A glyph on either side may belong to its neighbour. Reject double
// crossings and split compound nouns, but allow a partial overlap with
// quantifiers / modifiers (e.g. 一把吉他 or 这一束向日葵).
function splitNoun(left, word, right) {
  if (!segmenter || !right || !/^[\u3400-\u9fff]+$/u.test(word)) return false
  const at = left.length, end = at + word.length
  const phrase = left + word + right
  const text = segmenter.segment(phrase)
  const a = text.containing(at), b = text.containing(end-1)
  if (a.index < at && b.index + b.segment.length > end && a.index !== b.index) return true
  // Some engines split a technical suffix into single glyphs. Trust it
  // only when the other edge also belongs to a neighbouring word.
  return b.index > at && (b.index + b.segment.length > end || a.index < at && b.index === end-1) &&
    /^(?:动物|植物|机器|技术|产品|人为|业务|数据|系统|象形|零件|器件|票务(?!必)|价格|服务|模型|学校|大学|研究)/u.test(phrase.slice(b.index))
}
const material = /^(?:绒|毛线|材质|面料|纱|皮革|仿生|贴纸|色号|色系|周边|玩偶|钥匙扣|贴画|纹样|印花|挂饰|标签|标志|徽章|商标|头像|吉祥物|公仔|模型|图标|字体|造型|赛车队|队(?:员|伍|长|在|的|夺|赢|输|打|进|出|来|上|下|今|明|昨)|俱乐部|步(?:伐|法|态|[。，！]))/u
// Inspect only the immediate spelling and its role. A participant using
// software can still be holding a device or standing in a real building.
const digitalContext = /(?:软件|程序|应用|系统|网页|网站|浏览器|版本[里中]|首页|通知栏|工具栏|菜单|设置(?:页面?|[里中])|界面|屏幕上|客户端|在线|\bapp\b)(?:[中里上]的?|的)?(?:有[一个]?|新增了?|增加了?|支持了?|打开|选择|进入)?$/iu
const navigation = /(?:点[击选开进按]|点一下|单击|双击|滑动|切换到?|勾选|跳转到)[^，。！？；,;!?]{0,6}$/u
const physicalOwner = /(?:机身|实体|实物|手[中里]|硬件|拿[着起出]|握[紧着]|[这那一两][台部支只副架座把个])的?$/u
// A callable action can follow an engineering verb. Repairing a physical
// port on a device is still a literal use of that device.
const callable = /^(?:拍照|录音|打印|扫描|支付|查询|翻译|搜索|识别)$/u
const integration = /(?:调用|接入|开发|配置|部署|联调|调试|重写|修复|修好)(?:[了完过]|这个)?$|(?:文档|代码|\bapi\b)[^，。！？；,;!?]{0,6}$/iu
function controlMention(left,word,right) {
  if (right.startsWith('接口') && callable.test(word) && integration.test(left)) return true
  if (/^(?:的?(?:访问|使用)?权限|页签|标签页|选项卡|下拉菜单|菜单项|复选框|单选框|对话框)/u.test(right)) return true
  if (!/^(?:按钮|入口|页面|选项|菜单|控件|开关|功能|模式|设置|接口)/u.test(right) ||
      physicalOwner.test(left)) return false
  return digitalContext.test(left) || navigation.test(left) ||
    /(?:新版|版本|升级后)(?:新增|增加|加入|提供|支持|启用)了?$/u.test(left)
}

// A label can be spoken without quotes. Require an assignment, or an
// explicit metalinguistic suffix. Merely noting a model is not an assignment.
const assignedName = /(?:[行列表]标题|表头|字段|名称|型号|代号|绰号|外号|昵称|名字|(?:变量|常量|用户|字段|版本|分组|文件|品牌|产品|服务|程序|应用|软件|工具|插件|模块|项目|系列|频道|标签|别|网|表|列|行)名)(?:是|叫[作做]?|为|(?:修改|改|设置?|更改|更新)(?:[为成]|叫[作做]?)了?|[:：])[“「『‘"]?$/u
const alias = /(?:(?:起名|取名|定名|命名|改名)(?:为|叫[作做]?)?|(?:文件夹|表格|工作表|按钮|控件|插件|项目|产品|版本|模块|栏目|目录|功能|选项卡|项)(?:名为|叫[作做]?))[“「『‘"]?$/u
const nameAfter = /^(?:仅仅?|只|不过)?是(?:[这那一]?个)?(?:\p{Script=Han}{1,5}的)?(?:一个)?(?:临时|内部)?(?:代号|别名|名称|名字|字段名|列名|标签名|型号|网名|昵称|用户名)(?=$|[。！？,，；.!?]|而已|之一)/u
function wording(left,right) {
  if (assignedName.test(left) || alias.test(left) || nameAfter.test(right)) return true
  if (/(?:名为|叫[作做]?)$/u.test(left) && /^的(?:数据表|工作表|表|列|字段|文档|文件|程序|软件|应用|功能|选项|按钮|插件|模块)/u.test(right)) return true
  if (/(?:字段|变量|列名)$/u.test(left) && /^(?:允许|必填|为空|可空|默认|取值|表示|记录)/u.test(right)) return true
  if (/^(?:[这那][一个]?)?(?:字段|列名|表名)/u.test(right) ||
      /^[这那]一?[行列]/u.test(right) && /(?:表格|数据表|删除|插入|合并|排序|筛选)[^，。！？；,;!?]{0,8}$/u.test(left)) return true
  return /^(?:[这那]个(?:单词|名词|词语?|字|称呼|名称)|一词|二字|[这那]?[两二三四五六七八九十]个字|的(?:读音|发音|拼写|拼音|字形|词义))/u.test(right)
}
const comparison = /(?:比[作做成]|比喻[为作成]|比拟[为作成]|好比|如同|仿佛|犹如)了?(?:[这那一][座个支架部台盏辆块本只头匹把张朵面列])?$/u
const figurative = /^(?:(?:来|用来)?[作做]为?|(?:[仅只]|不过)?是(?:一[个种])?|来)(?:比喻|比方|类比|比拟)/u
function figurativeTarget(left,right) {
  return comparison.test(left) || figurative.test(right) ||
    /[他她你我](?:简直|活脱脱)就?是(?:[一这那][台座部把盏架个本只头匹])?(?:\p{Script=Han}{1,5}的)?$/u.test(left) ||
    /[他她你我]是(?:\p{Script=Han}{1,8}的)?活$/u.test(left)
}

// A simulated or merely intended handoff is not a physical action.
// Keep the scope immediately before this object. A separate action in
// the same sentence can still refer to a real piece of equipment.
const unrealHandling = /(?:打算|计划|想要?|准备|假装|模拟|在(?:游戏|虚拟世界|模拟器|动画)[里中])(?:拿[起出着]|举起|接过|握着|戴上|打开|把)(?:\p{Script=Han}{1,4}的)?(?:[一这那][台把架只支副部个本])?$/u
// Shared by the pen and the legacy small illustrations. Negative evidence
// only, evaluated at the exact position selected by each renderer.
export function nonObjectUse(left,word,right,claims) {
  if (accessoryFollow(word, right) || splitAccessory(left, word, right)) return true
  // Keep a folded plane out of civil aviation, even when no action
  // qualifies. A different noun in the same passage can still qualify.
  if (word.startsWith('飞机') && left.endsWith('纸')) return true
  // The person is still a literal reference in their own right. Reject
  // a clipped job title here and the equipment reading below.
  if (occupationSuffix(word,right) || (ungroundedCamera(left,word,right) && !onePerson(word))) return true
  return controlMention(left,word,right) || wording(left,right) || figurativeTarget(left,right) ||
    virtualItem(left,word,right) ||
    unrealHandling.test(left) || /(?:游戏|虚拟世界|模拟器|动画)[里中]的$/u.test(left) ||
    delegatedWork(left,word,right,claims)
}

// A repeated label is normally ambiguous. Skip the first mention only
// when it is unambiguously a label or control and a second, independent
// clause contains a concrete action. Never move an existing shot's owner.
const handling = /^(?:拿[起出着]|举起|握[住紧]|捧起|提起|搬[来出走]|戴上|敲(?:了敲|击))(?:了)?(?:[一这那][台个把支部副座])?(?:真正的|实物|实体)?$/u
const onSite = /^在\p{Script=Han}{0,3}[校园院楼厅岸场馆站街室门][子里上下外边旁口]{0,2}/u
const withPerson = /^(?:[跟和](?:同学|同事|朋友|家人|搭档|伙伴)们?|给(?:同学|朋友|家人))$/u
export function literalWordOffset(label,word,at=label.indexOf(word)) {
  if (at<0 || !word || !label.startsWith(word,at)) return -1
  const after = at+word.length
  if (!nonObjectUse(label.slice(0,at),word,label.slice(after))) return at
  const next = label.indexOf(word,after)
  if (next<0 || next!==label.lastIndexOf(word)) return -1
  const middle = label.slice(after,next)
  if (!/[，,后]/u.test(middle) || /[不未没别勿说想问]|准备|打算|计划|如果|取消|撤回|假装|模拟|预约/u.test(middle)) return -1
  const action = middle.slice(Math.max(middle.lastIndexOf('，'),middle.lastIndexOf(','),middle.lastIndexOf('后'))+1)
    .replace(/^(?:现在|接着|随后|再|刚才)?(?:[我你他她]们?)?/u,'')
  const rest = action.replace(onSite,'')
  if (!handling.test(rest) && !(callable.test(word) && action && (!rest || withPerson.test(rest)))) return -1
  const right = label.slice(next+word.length)
  return nonObjectUse(label.slice(0,next),word,right) || material.test(right) ? -1 : next
}

// In 把…交给…, work can be assigned just like a tool can be handed
// over. Check the whole object (including a shorter matching noun).
// An extra verb must apply to the same physical noun that the catalog
// recognises. That keeps tools whose own names start with a verb.
function delegatedWork(left,word,right,claims) {
  const from = left.lastIndexOf('把')
  if (from<0 || left.length-from>9) return false
  const end = right.indexOf('交给')
  if (end<0 || end>8) return false
  const task = left.slice(from+1)+word+right.slice(0,end)
  if (!/^\p{Script=Han}{2,12}$/u.test(task)) return false
  if (callable.test(task) || /^(?:摄影|录像|写作|打字|剪辑|翻书)$/u.test(task) ||
      /(?:职责|任务|工作|权限|[演独合]奏|弹唱|训练|教学|操作|输入)$/u.test(task) ||
      /^(?:扫描|翻译|录入|打印|拍摄).*(?:文件|文档|资料|视频)$/u.test(task)) return true
  const object = /^(?:打|踢|拉|弹|吹|操作|驾驶|演奏|弹奏|练习)(.+)$/u.exec(task)?.[1]
  return !!(object && claims?.get(object) && (word===object || claims.get(task)===claims.get(object)))
}
// Keep the noun boundary local to the proposed subject. A raincoat factory,
// a rider and a cup lid each have a different silhouette.
const ordinaryParts = new Map([
  ['paperCup', /^(?:蛋糕|电话|工厂|厂|生产线|机|杯?(?:盖|垫|托|架|套(?!在|到|住|着|进|了|上[去来])))/u],
  ['carKey', /^(?:扣|挂绳|挂件|电池|套|包|外壳|保护壳|芯片)/u],
  ['phoneCase', /^(?:厂|生产线|模具|挂绳|贴纸|定制店|包装盒)/u],
  ['guitarBag', /^(?:拉链|背带|厂|提手)/u],
  ['laptopBag', /^(?:拉链|背带|厂|提手)/u],
  ['cameraSatchel', /^(?:拉链|背带|厂|提手)/u],
  ['glassesCase', /^(?:厂|铰链|内衬)/u],
  ['watchBand', /^(?:扣|卡扣|零件|厂|配件)/u],
  ['lensCap', /^(?:卡扣|挂绳|防丢绳|厂)/u],
  ['earbudCase', /^(?:套|挂绳|壳|保护套|保护壳|充电线)/u],
  ['shippingBag', /^(?:封口机|厂|模具)/u],
  ['wallCharger', /^(?:插脚|厂|生产线)/u],
  ['motorcycle', /^(?:头盔|手|教练|骑手|骑士|选手|车主|钥匙|车?牌|驾驶[员证]|驾照|轮胎|车轮|发动机|维修店|专用道|车道)/u],
  ['raincoat', /^(?:厂|布|扣子|拉链|帽子)/u],
  ['walkieTalkie', /^(?:天线|频道|频率|耳机|电池|充电器)/u],
  ['thermosCup', /^(?:杯?(?:盖(?!好|紧|上)|套|垫|刷|塞)|内胆|密封圈|吸管)/u],
  ['deskLamp', /^(?:灯?[罩泡管座芯]|支架|电源线)/u],
  ['deskFan', /^(?:扇叶|叶片|风叶|网罩|罩|电机|底座)/u],
  ['pocketCalculator', /^(?:按键|键盘|电池|保护套)/u],
  ['documentPouch', /^(?:封面|封条|模板)/u],
])
function otherSense(id, left, right, word, claims) {
  if (placeInBackground(left,word,right)) return true
  if (material.test(right)) return true
  // 日期 + 食物 must not become an eclipse. A phenomenon mentioned as
  // a comparison or an idiom is not the subject of this clause.
  if ((id==='solarEclipse' || id==='lunarEclipse') && /^[日月]食$/u.test(word) &&
      (/^(?:品|堂|谱|材|量|物|用|欲|宿|费|疗|安|盐|糖|油|粮|指|客|府|三餐)/u.test(right) ||
       /(?:每|逐|本|上个|下个|今|昨|明|节假|工作|周末两|[一二三四五六七八九十〇零\d])$/u.test(left))) return true
  if (id==='seaWhirlpool' && (/舆论|争议|争论|风波|权力|权利|政治|情绪|感情|债务|金融|纠纷|危机|麻烦/u.test(
    left.split(/[，,。；;！？]/u).at(-1)) || /^(?:中心的舆论|状图标|星系|图案)/u.test(right))) return true
  if (id==='forkedLightning' && (/^(?:般|战|侠|贷|支付|网络|接口|标志|标识|符号|图标|图案|发货|出击|行动|速度)/u.test(right) ||
      /(?:好像|就像|像|犹如|宛如|仿佛|好比|快过|快如|比|形似)(?:一道|一道道)?$/u.test(left))) return true
  if (id==='enamelPin' && word==='徽章' &&
      (!/(?:枚|胸前|衣领|衣襟|戴|别上|金属|校服|胸口|衣[服裳]|帽子)/u.test(left + right) ||
       /(?:解锁|会员|成就|等级|称号|积分|签到|游戏|平台|账户|账号|在线|虚拟|电子|数字|个人主页|软件|网页|勋章墙)/u.test(left + right))) return true
  if (nonObjectUse(left,word,right,claims) || id==='camera' && onePerson(word)) return true
  const part = ordinaryParts.get(id)
  if (part) {
    const tail = right.replace(/^的/u,'')
    if (part.test(tail) || material.test(tail) || /^(?:软件|应用|小程序|插件|程序|功能|界面|APP)/iu.test(tail)) return true
    if (/(?:虚拟|云端|在线|网页|手机|平板|电脑|软件|系统|浏览器)(?:版|端|[上中里内])?(?:自带|内置|默认|预装)?的?$/u.test(left)) return true
    // 台 can close a place name or count a different light.
    if (id==='deskLamp' && /[舞展平讲柜阳露吧站窗一两三四五六七八九十几\d]$/u.test(left)) return true
    if (id==='deskFan' && /(?:落地|壁挂|吊顶|手持|无叶|塔)式?的?$/u.test(left)) return true
    if (id==='documentPouch' && /(?:电子|数字|线上|网络)(?:版|化)?的?$/u.test(left)) return true
    if (id==='walkieTalkie' && /(?:楼宇|可视|门禁|车载|网络)的?$/u.test(left)) return true
    if (id==='pocketCalculator' && (navigation.test(left) || digitalContext.test(left) ||
        /(?:房贷|贷款|利息|税率|汇率|内置|下载|安装|启动|调用|(?:手机|电脑|平板)[上里中]?打开)(?:了|的)?$/u.test(left))) return true
  }
  // A sector, a visual motif or a software control can take a physical
  // noun as an attributive. Check the adjacent phrase, not the whole topic.
  if (/^(?:(?:制品|相关)?(?:行业|产业链|板块|概念股|指数)|色(?:的|调|号|系)|图案|纹理|\p{Script=Han}{0,2}状(?:的|图|纹|结构)|形状的)/u.test(right)) return true
  if (/^(?:小?组件|控件|插件|模块)/u.test(right) && /代码|程序|网页|软件|界面|渲染|接口|开发|源码/u.test(left+right)) return true
  if (/(?:概念|抽象|精神|逻辑|象征)(?:上的|意义上的|层面的)$/u.test(left) || /(?:隐喻|明喻|暗喻|借喻|借代)/u.test(left+right)) return true
  if (/(?:网名|昵称|外号|代号|名字|色号|别名|绰号|品牌名|文件名)(?:是|叫|为)?[“「『‘"]?$/u.test(left)) return true
  if (/(?:电子|虚拟|在线|系统|数字|软件|云端|手机|网页|浏览器|账号)(?:上的|中的|的)?$/u.test(left) &&
      /^(?:keychain|bookShelf|warehouse|shopSign|sofa|receiptRoll|piggyBank|books|notebook)$/u.test(id)) return true
  switch (id) {
    case 'fox': return /(?:老|小心眼的|狡猾的老)$/u.test(left) && /(?:叫|人|职场|同事|像|真是|称|商|生意|谈判|说他|是个)/u.test(left)
    case 'sparrow': return /^虽小|^变凤凰/u.test(right)
    case 'seaTurtle': return /^(?:绘图|画图|库|交易)/u.test(right) || /(?:编程|算法|程序)/u.test(left)
    case 'coralReef': return /^(?:红|橘|粉|色|蓝|白色|调)/u.test(right)
    case 'pineTree': return /(?:疏|放|轻|宽|松|稀)$/u.test(left) && /^(?:木|苗|根|叶|干|冠|皮|枝)/u.test(right)
    case 'sofa': return /(?:抢|占|坐|蹲)(?:个|了|到|到了|上|一下)?$/u.test(left) && /(?:回帖|帖子|评论|留言|论坛|楼主|抢|占楼)/u.test(left)
    case 'fridge': return right.startsWith('贴')
    case 'conveyor': return /(?:风|水汽|湿气|气流|大气|海洋|环流|洋流|人才|知识)(?:的)?$/u.test(left)
    case 'shopSign': return word === '招牌' && !/(?:店铺|门[面头]|店|商户|商场|挂|招徕|设计|制作|安装|外墙|广告|木质|门脸|餐馆|灯箱|拆掉|霓虹|街边|墙上)/u.test(left+right) || /^(?:聘|募|人|租|标|生|商|菜|面|产品|美食|动作|笑容|项目|口味|套餐|汉堡)/u.test(right) || /(?:打着|金字|砸了)$/u.test(left)
    case 'panda': return left.endsWith('小') || /^(?:眼|血)/u.test(right)
    case 'taxi': return /^(?:兵|气|官|卒|绅|大夫|人)/u.test(right)
    case 'speaker': return /(?:提示|铃|声|录|播|回|噪|杂|语|脚步|发|配)$/u.test(left) && /^(?:起|个|了|过|亮|彻|声|得|成|动|不|起来)/u.test(right)
    case 'warehouse': return /(?:代码|开源|软件|数据|镜像|远程|本地|版本|依赖|源码|git)(?:的)?$/iu.test(left)
    case 'robotArm': return /^(?:表|册|写|工)/u.test(right)
    case 'laptop':
    case 'desktop': return /^(?:包|桌|椅|病毒|游戏|程序|软件|配件|维修店|背包|保护套)/u.test(right)
    case 'meeting':
      if (/^(?:计|展|馆|员|费|所|客|友|议|务|长|场|话|审|诊|商|考)/u.test(right)) return true
      // 例会, 早会 and 周会 are also common accidental joins across
      // words (案例会, 明早会, 下周会). A verb after 会 is not a meeting.
      if (word === '例会' && /[事条例惯法按举反为案用病实图先常示比]$/u.test(left)) return true
      if (word === '周会' && /[上下每本这那一末]$/u.test(left)) return true
      if (word === '早会' && /[明今迟很及趁从清]$/u.test(left)) return true
      if (word === '晨会' && /(?:清|早|凌)$/u.test(left)) return true
      return /^(?:不|有|让|把|被|在|再|变|经常|导致|造成|影响|引起|出现|产生|成为|用|发[生现]|给|改[变善]|怎么样|如何)/u.test(right)
    case 'harbor': return /(?:拜|拜了|地头蛇|占地盘|条形|编码|扫码)$/u.test(left) || /^(?:工人|帮|社区|村|路|街|店铺|文化|经济)/u.test(right)
    case 'heldIt': return word==='绷不住了' && !/(?:笑|哈哈|嘿嘿|滑稽|搞笑|好笑)/u.test(left+right)
    case 'melonSeat': return /(?:切|买|夏天|西瓜|水果|种植|瓜田|甜瓜|冰镇|解暑|好吃|一口|一块|瓜农|菜市场|饭后)/u.test(left+right)
    case 'paddle': return /(?:看着|看起来|一脸)/u.test(word) && !/(?:其实|实际|内心|心里|私下|忙|偷偷|背地|拼命|用力|使劲)/u.test(right)
    case 'stumped': return word==='难住了' && !/(?:我|自己)/u.test(left) || /(?:机器|线缆|门|拉链|卡槽|抽屉|零件|轮子|喉咙|车里|狭缝)/u.test(left+right)
    case 'guitar': return /(?:空气|徒手弹|假装弹)$/u.test(left)
    case 'wifi': return /^(?:卡|桥|关|络卡)/u.test(right)
    case 'sport': return /(?:网|乒乓|壁|棒|垒)$/u.test(left)
    case 'keyboard': return right.startsWith('侠')
    case 'direction': return /^(?:盘|键|标)/u.test(right)
    case 'connection': return right.startsWith('词')
    case 'choice': return /^(?:题|框|器)/u.test(right)
    case 'phone': return /^(?:支架|号码|号|卡|壳|膜|套|端)/u.test(right)
    case 'glassWater': return /^(?:架|套|垫|盖)/u.test(right)
    default: return false
  }
}

// Build once, from the registered lexicon. A short span inside a different noun
// is not an independent subject, even if the longer picture is withheld.
function compounds(claims) {
  const nested = new Map()
  for (const [phrase,owner] of claims) {
    for (let i=0; i+1<phrase.length; i++) for (let j=i+2; j<=phrase.length; j++) {
      const part = phrase.slice(i,j)
      if (!claims.has(part) || claims.get(part) === owner) continue
      if (!nested.has(part)) nested.set(part,[])
      nested.get(part).push([phrase,i])
    }
  }
  return nested
}

export function createPenCatalog(collections, sceneOnly = new Set()) {
  const owners = new Map(Object.entries(primary).flatMap(([id,list])=>words(list).map(w=>[w,id])))
  const claims = new Map()
  const rows = collections.flatMap(([name,pack]) => pack.map(entry => {
    const [id,title,tags] = entry
    // A variant can be selected manually or by a published scene. Listing it
    // on the shelf must not claim a new phrase or mute an older recognition.
    const base = sceneOnly.has(id) ? [] : unique([...words(tags),...words(primary[id]),...words(spoken[id])])
    const forms = actionForms(id,base)
    const possible = forms.length ? unique([...base,...forms]) : base
    for (const word of possible) {
      if (word.length < 2 || quiet.has(word)) continue
      if (owners.has(word) && owners.get(word) !== id) continue
      if (!claims.has(word)) claims.set(word,id)
      else if (claims.get(word) !== id) claims.set(word,null)
    }
    const all = unique([...words(tags),...base,...words(browse[id])])
    return {name,entry,possible,all,title:fold(title),tags:all.map(fold),
      text:fold([name,title,...all].join(' '))}
  }))
  for (const word of quiet) claims.set(word,null)
  const nested = compounds(claims)
  // Shelf labels keep a single owner. A second reading is available only
  // when the same observable action can be drawn with one pair of hands.
  const alternate = new Map()
  for (const [word,owner] of claims) {
    const variant = singleVariant(owner,word)
    if (variant) alternate.set(word,variant)
  }
  const spokenById = new Map()
  for (const row of rows) {
    const id = row.entry[0]
    row.live = row.possible.filter(w=>claims.get(w)===id || readings.get(w)?.includes(id))
    if (isSingleScene(id))
      for (const [word,variant] of alternate) if (id===variant) row.live.push(word)
    spokenById.set(id,row.live)
    const head = row.live[0] || row.all[0]
    row.caption = head && !row.entry[1].includes(head) ? head+' · '+row.entry[1] : row.entry[1]
  }

  function permits(id,text,word,at=text.indexOf(word)) {
    if (claims.has(word) && claims.get(word)!==id && alternate.get(word)!==id && !readings.get(word)?.includes(id)) return false
    if (at < 0 || !text.startsWith(word,at) || !literalAction(id,text,word,at)) return false
    // A rejected activity leaves its actual props available. A gesture
    // in a game's name is not a physical prop, even if the game is planned.
    if (nested.get(word)?.some(([phrase,i])=>{
      if (at<i || !text.startsWith(phrase,at-i)) return false
      if (splitAccessory(text.slice(0,at-i),phrase,text.slice(at-i+phrase.length))) return false
      const owner = claims.get(phrase)
      return owner==='fingerDraw' || literalAction(owner,text,phrase,at-i) ||
        alternate.has(phrase) && literalAction(alternate.get(phrase),text,phrase,at-i)
    })) return false
    const left = text.slice(0,at), right = text.slice(at+word.length)
    return !otherSense(id,left,right,word,claims) && !splitNoun(left,word,right)
  }

  // All old category/title/tag substring matches survive. Sort only the results.
  function search(query,category='') {
    const needle = fold(query).trim()
    const terms = unique(words(needle))
    const found = []
    for (const row of rows) {
      if (category && row.name!==category || !terms.every(q=>row.text.includes(q))) continue
      let score = 0
      for (const q of terms) {
        score += row.live.includes(q) ? 10 : row.tags.includes(q) ? 8 : row.title===q ? 7 :
          row.tags.some(t=>t.startsWith(q)) ? 4 : row.tags.some(t=>t.includes(q)) ? 3 :
          row.title.includes(q) ? 2 : 1
      }
      // A complete title wins over a different card's tag. A matching
      // acronym only breaks ties among already published search tags.
      const exact = row.title === needle
      const acronym = row.tags.includes(needle) && /^[a-z-]+$/u.test(needle) &&
        row.entry[0].toLowerCase() === needle.replace(/-/gu,'')
      found.push({row,score,exact,acronym})
    }
    if (terms.length) found.sort((a,b)=>Number(b.exact)-Number(a.exact) ||
      b.score-a.score || Number(b.acronym)-Number(a.acronym))
    return found.map(item=>item.row)
  }
  // Legacy performances use topic names (sound) where the pen catalog
  // uses a physical subject (microphone). Validate the spoken noun with
  // its own reading. The caller keeps the original performance and ID.
  function topicReading(id, word) {
    return claims.get(word) ?? id
  }
  return {search,permits,topicReading,spokenFor:id=>spokenById.get(id) || []}
}
