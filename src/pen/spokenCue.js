// Mixed speech needs two pieces of evidence: the noun as the speaker
// actually said it, and a neighbouring operation. Shelf aliases are never
// blanket permission to draw a short acronym, a filename or an identifier.
const object = {
  // An assistant has to be doing something. An acronym inside a product
  // name, an extension or a discussion of a word cannot assign an actor.
  ai: ['ai', /(?:请|让|交给|使用|用|借助|通过|交由)(?:了|一下)?$/u,
    /^(?:来|去|先|再|直接|自动|帮忙|帮我(?:们)?|给我(?:们)?|代我|协助){0,3}(?:做笔记|画图|记笔记|写(?:了一?)?(?:稿|提纲|方案|文案|代码|邮件)|起草|总结|分析|整理|归纳|提炼|润色|改写|梳理|校对|配图|生成|识别|检索|搜索|查找|记录|编写|对比|协助|处理|分类|核对|排版|制作|计算|提取)/u],
  wifi: ['wifi', /(?:连上?|连通|连回|接入|切换到|打开|断开|恢复|重连|装好|搜到|新装)(?:了|到|这个|家里的|校园的)?$/u,
    /^(?:的)?(?:(?:网络)?信号|网络|热点|连接|网速|覆盖|路由器|频段|(?:现在|又|重新|已经|终于){0,2}(?:接通|连上|连通|恢复|断开|连回|断了))/u],
  cpu: ['chip', /(?:组装|更换|换上|替换|拆下|拆开|装好|安装|接上|掀开|取出|取下|拿起|观察|焊接|测试)了?(?:的|这[块颗]|一[块颗])?$/u,
    /^(?:的)?(?:位置|插槽|针脚|架构|核心|温度|主频|功耗|频率|散热|(?:放|装|安|焊|插)在)/u],
  keyboard: ['keyboard', /(?:敲|敲打|清理|换上|连上|新买|安装|接上|插上|拆开|拿起|擦拭|使用)了?(?:的|这[个把]|一[个把])?$/u,
    /^(?:的)?(?:按键|键帽|敲起来|手感|空格键|键程|灯光|轴体|输入法|打字)/u],
  mouse: ['mouse', /(?:滑动|双击|挪动|单击|插上|换上|移动|点击)(?:了|的|这个)?$/u,
    /^(?:的)?(?:滚轮|按键|左键|右键|灵敏度)/u],
  laptop: ['laptop', /(?:换上|打开|合上|关上|收起|新买|背着|带上|用)了?(?:这台|一台|的)?$/u,
    /^(?:的)?(?:屏幕|电源|键盘|触摸板|续航|接口|插头|收起来|拿出来|背起来)/u],
  monitor: ['monitor', /(?:切换到|接上|连接到|调亮|换上|架起|竖起|转动)(?:了|这台|一台)?$/u,
    /^(?:的)?(?:亮度|分辨率|刷新率|背光|边框)/u],
  vr: ['vr', /(?:戴|戴上|试戴|摘下|拿起|举起|调整|戴好)(?:了|这[台副套]|一[台副套])?$/u,
    /^(?:的)?(?:眼镜|头盔|头显|设备|头戴|镜片)/u],
  microphone: ['microphone', /(?:打开|关掉|接上|接好|握着|拿好|举起|调试|交接|试试|传递|拿到|递过|拿起|对着)了?(?:这[个支]|一[个支])?$/u,
    /^(?:的)?(?:录音|试音|收音|音量|音质|声音|灵敏度|支架|底座|传给|递给)/u],
  guitar: ['guitar', /(?:弹|弹奏|试弹|拨动|抱着|抱起|背着|练习|练|调试|拿起|举起)了?(?:这把|一把)?$/u,
    /^(?:的)?(?:琴弦|琴身|弹唱|伴奏|独奏|和弦|琴颈|音色|拨片|调音)/u],
  piano: ['piano', /(?:练习|试弹|弹|弹奏|坐在)了?(?:这台|一台)?$/u,
    /^(?:的)?(?:琴键|键盘|独奏|伴奏|音色|踏板)/u],
  violin: ['violin', /(?:拉|拉着|拉起|试拉|拿起|演奏|练习)了?(?:这把|一把)?$/u,
    /^(?:的)?(?:琴弓|弓弦|琴弦|独奏|伴奏|音色)/u],
  camera: ['camera', /(?:打开|装上|背上|举起|拿起|对准|架好|扛起)了?(?:这台|一台)?$/u,
    /^(?:的)?(?:镜头|快门|焦距|拍摄|感光度|光圈)/u],
  app: ['appWindow', /(?:最小化|放大|缩小|全屏|拖动|展开|收起)(?:了|这个|一个)?$/u,
    /^(?:的)?(?:窗口|界面|主界面|首页|面板|工具栏|菜单栏)/u],
  browser: ['browser', /(?:打开|启动|刷新|切回|重开|关闭|重启|拉开)(?:了|这个|一个)?$/u,
    /^(?:的)?(?:地址栏|标签页|页面|缓存|浏览历史)/u],
}

const words = /[a-zA-Zａ-ｚＡ-Ｚ]+(?:[‐‑‒–-][a-zA-Zａ-ｚＡ-Ｚ]+)?/gu
const speech = /[A-Za-zＡ-Ｚａ-ｚ]/u
const guard = /(?:外包|代工|工厂|代理商|进口商|起名|编号|网名|热搜|网红|电影|标题|称作|软件名|型号名)|[“”"'‘’《》「」#@~:=<>（）(){}]|(?:名称|简称|名字|命名|名词|翻译|字样|输入法|讲义|歌词|人名|电影|字符串|示例|拼写|英文|单词|变量|代号|叫做|不再|尚未|没能|还没|未曾|暂不|拒绝|不喜欢|未必|否则|并非|没有|教程|演示稿|标志|商标|图标|头像|比喻|参考图|引用|照片|模型|图案|游戏角色)/u
// A bare 不 / 没 next to a mixed-script operation can look like a
// successful action once the word is segmented. Keep the whole clause as
// the veto context, even when its shorter on-screen label lost that prefix.
const disputed = /[未没否勿禁]|不(?!错|小心|断|久|仅|停|时|得不)|取消|放弃|假设|假如|如果|将来|打算|计划|可能|虚拟|假装|[?？]/u
const tokenEdge = /[\w０-９$＄％%\/\\-]/u
const noObject = /^(?:的)?(?:应用|风扇|散热器|转接头|替换件|壳|保护膜|专卖|手感测试|单词|拼法|名称|标签|函数|型号名称|案例|玩具|图标|照片|图案|模型|表情|软件包|模拟|仿真|程序库|教程|插件|文件|字母|代码|接口名|俱乐部|课堂|课本|比赛|教室|演唱会|专用)/u
const music = /(?:acoustic|electric|bass|classical)\s+$/iu
const controls = /^(?:的)?(?:设置|功能|权限|选项|开关|按钮|页面|界面|参数|菜单|通道|输入源|设备名|接口|转接|说明书|外壳|数据线|线材|测试页)/u
const placedMic = /(?:把|将)(?:这[个支]|那[个支]|一[个支])?$/u
const relocation = /^(?:轻轻地?)?(?:放(?:在|到|回|进|下)|装(?:在|到|好)|架(?:在|到|好)|拿(?:到|走|起)|接(?:到|好|上)|举(?:起|到)|插(?:到|上|进))/u
export function spokenTool(label, detail) {
  if (typeof label !== 'string' || !speech.test(label) || guard.test(label) || disputed.test(label) ||
      (detail && (typeof detail !== 'string' || guard.test(detail) || disputed.test(detail)))) return
  let seen
  for (const m of label.matchAll(words)) {
    let word = m[0], start = m.index
    const name = word.normalize('NFKC').toLowerCase().replace(/^wi[‐‑‒–-]fi$/u, 'wifi')
    const key = name === 'mic' ? 'microphone' : name
    if (!Object.hasOwn(object, key)) continue
    const [id, before, after] = object[key]
    if (key === 'guitar') {
      const adjective = label.slice(0,start).match(music)
      if (adjective) {
        start -= adjective[0].length
        word = adjective[0] + word
      }
    }
    const left = label.slice(0, start), right = label.slice(start + word.length)
    if (left.endsWith('.') || tokenEdge.test(left.slice(-1)) || tokenEdge.test(right[0] || '') || /^(?:\s*\.[a-z]|\s*[/:=])/iu.test(right)) continue
    const l = left.trimEnd(), r = right.trimStart()
    if (noObject.test(r) || /(?:空气|虚拟|假装|模仿|像是|所谓|词汇|术语|简称|别名|网名|产品名|账号|游戏|扮演)$/u.test(l)) continue
    if (controls.test(r)) continue
    const moved = key === 'microphone' && placedMic.test(l) && relocation.test(r)
    if (key === 'ai') {
      if (!before.test(l) || !after.test(r) || /(?:例子|据说|称为|意思是|叫做|名叫|因而得名)/u.test(l)) continue
    } else if (!moved && !before.test(l) && !after.test(r)) continue
    if (label.indexOf(word) !== start || label.lastIndexOf(word) !== start || seen) return
    seen = { id, word, operated: moved || before.test(l) }
  }
  return seen
}
