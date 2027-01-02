// The caller has already selected a public map word. Only narrow that
// reading to a physically compatible drawing, never search for a new one.
const breakAt = /[，,。.!！?？；;\n]/u
const compact = part => part.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'')
const withdrawn = /排除|撤回|收回|作废|笔误|口误|[说写听读记讲]错|误[写说记读]|取消|跳过|略过|去掉|删[掉除]|[先请]别|别[画放提]|不(?:是|要|再|涉及|讨论|包括|介绍|考虑|需要|展示)|没(?:有|带|买|去|见)/u
const derivative = /^(?:消毒|清洗|烘干|清洁|收纳|包装|生产|制造|加工)(?:设备|装置|机|柜|架|盒|袋|箱|器|厂|线|剂)/u
const computer = /(?:电脑|工作站|台式机?|机箱|\bPC)(?:[中内上]?的)?$/iu
const components = /主板|显卡|内存条|组装电脑|装机|攒机|拆机/u
const otherMachine = /游戏|掌机|家用机|虚拟|云|服务器|托管|网站|远程|租用|网络|手机|平板|笔记本|穿戴|嵌入式|监控|报警|消防|空调|船舶|轮船|船用|汽车|车载|发动机/u
const recordedSpeech = /音频|录音|语音|音轨|听写|口述|口语|口播|播客|发言|讲座|演讲|采访|访谈|对话|对白|会议|视频|字幕|声轨|语料/u
const filmWork = /影片|电影|话剧|电视剧|舞台剧|戏剧|歌剧|音乐剧|剧集|短片|纪录片|广告片|动画|剧组|剧本|拍摄|拍片|执导/u

export function sceneObject(picture,word,text) {
  if (typeof picture !== 'string' || typeof word !== 'string' || !word || typeof text !== 'string') return
  const at = text.indexOf(word)
  // With no selected offset, a repeated word could refer to two things.
  if (at < 0 || at !== text.lastIndexOf(word)) return
  const before = text.slice(0,at), after = text.slice(at + word.length)
  if (before.lastIndexOf('《') > before.lastIndexOf('》') && after.includes('》')) return
  const left = compact(before.split(breakAt).at(-1))
  const right = compact(after.split(breakAt,1)[0])
  const clause = left + word + right
  if (withdrawn.test(clause)) return

  switch (picture) {
    case 'cloud':
      if (word === '硬盘' && !/固态|SSD|NVMe|闪存|虚拟|网[络盘]|云|硬盘[盒架位柜线]/iu.test(clause))
        return 'platterDrive'
      return
    case 'meal':
      if (derivative.test(right)) return
      if (word === '餐具' && !/(?:中式|日式|儿童|宠物)餐具|餐具[架厂店筒箱柜]/u.test(clause))
        return 'flatware'
      if (word === '饭盒') return 'lunchTray'
      if (word === '便当' && /演员|角色|剧情|剧本|剧集|主角|配角/u.test(clause) && /领[了到]?$/u.test(left)) return
      if (word === '便当' && !/(?:顺|随|方|以|即|哪|怎么|多么|十分|很|更|最|太|起来)$/u.test(left) &&
          !/^(?:作|成|做|起|场)/u.test(right)) return 'lunchTray'
      return
    case 'mail':
      if (word === '邮票' && !/电子邮票|数字邮票|邮票(?:大小|般|那么|册|簿|夹)/u.test(clause))
        return 'postMark'
      return
    case 'sport':
      if (word === '运动鞋' && !/^(?:带(?!来)|[底柜架盒套店厂])/u.test(right)) return 'trackShoe'
      // A preceding noun can end in 体 while the following verb starts with 重.
      if (word === '体重' && !right.startsWith('量') &&
          !(/[主整具集媒物群个全机实载字液固气流合总团客导联本单受生共]$/u.test(left) &&
            /^[复新启构装温申要点视建组生置合算编审做返叠排演定]/u.test(right))) return 'bathScale'
      if (word === '俯卧撑' && !/(?:单手|单臂|倒立|跪姿|斜板|击掌|墙壁|墙面|靠墙)$/u.test(left) &&
          !/^(?:支架|架|板|器|手柄|垫)/u.test(right)) return 'pushUp'
      return
    case 'engine':
      if ((word !== '主机' && word !== '硬件') || otherMachine.test(clause)) return
      if (computer.test(left) || components.test(clause) || (word === '主机' && /组装|拆[开卸]/u.test(clause)))
        return 'chipTower'
      return
    case 'book':
      if (word === '翻译' && !/机器指令|转码|编译|汇编|二进制|基因|核糖体|蛋白质|翻译机(?!器)|翻译笔(?!记)|翻译耳机/u.test(clause))
        return 'languagePair'
      return
    case 'cinema':
      if (word !== '导演' || /[指误教辅引带领]导演[员出讲奏戏唱示绎练]/u.test(clause)) return
      if (!filmWork.test(clause) && (/^(?:[了着]|过(?!去))/u.test(right) ||
          /闹剧|骗局|阴谋|丑闻|炒作|假象|欺诈/u.test(clause))) return
      return 'directorSeat'
    case 'vital':
      if (word === '医院' && !/(?:宠物|动物|植物|兽医|猫|狗|玩具|玩偶|手机|电脑|汽车|互联网|网上|线上|网络)(?:专科|专用|中心|综合)?$/u.test(left))
        return 'clinicHall'
      return
    case 'sound':
      if (word === '听写' && !/^作(?!业|品)/u.test(right)) return 'dictationPad'
      if (word === '转录' && recordedSpeech.test(clause) && !/基因|细胞|核酸|逆转录|DNA|RNA/iu.test(clause))
        return 'dictationPad'
      return
    case 'neural':
      if (word === '算法' && !/^(?:[律治院官务]|语(?!义)|定(?!义))/u.test(right)) return 'branchLogic'
      return
    case 'garden':
      if (word === '山茶花' && !/^(?:油|茶|精油|香水|香皂|洗发|护肤|面霜|纹|图案)/u.test(right))
        return 'camellia'
      return
    case 'river':
      if (word === '山村' && !/^(?:小学|学校|中学|诊所|医院|支教)/u.test(right))
        return 'mistVillage'
  }
}
