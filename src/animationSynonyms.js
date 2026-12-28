import { catalogue } from './inkArt.js'

// Animation-only spoken synonyms. The shared inkArt catalogue also drives
// mind-map layout and editorial ranking, so extra colloquial cues are merged
// only for the animation planner to avoid changing those scores.
export const synonymTags = Object.freeze({
  // From src/art.js
  river: '江面 江水 江畔 跨江 城市景观 滨江路 河堤 堤岸 水岸 沿河 江风 河景 桥下 江边散步',
  bike: '骑行道 共享单车 上下班 上班路 低碳出行 骑行者 踩踏板 骑车上班 两轮 单车赛 骑行路线 出门骑车 骑行服 车铃',
  ai: '算力 训练 参数 数据集 对话机器人 自动化 智能助手 语音识别 转写 生成内容 语义理解 多模态 预测 辅助创作',
  team: '组队 一起做 集体 小组 成员 分工 合力 互相支持 并肩 团队建设 团建 并肩作战 达成一致',
  creativity: '美术 插画 手绘 画一幅画 艺术作品 脑洞 点子 想法 草拟 打草稿 视觉设计 创作过程 艺术 审美',
  privacy: '个人信息 匿名 脱敏 授权 访问控制 防火墙 数据合规 账户 私密 防泄露 权限管理',
  study: '书本 翻书 自学 上课 听讲 笔记 复习 备考 考试 讲义 书页 图书馆 培训 教学 课件 研读',
  environment: '新能源 光伏 太阳能 节能 绿水青山 空气 污染治理 生态保护 循环利用 碳排放 绿色能源 风电场',
  // From src/inkArt.js
  market: '早市 摊位费 市集经济 逛集市 卖货 摊主 小商品 批发 零售 摆地摊 商业街 商铺 买菜 摊贩 市井',
  music: '乐队 歌唱 唱歌 吉他 交响乐 作曲 谱子 节拍 合唱 录音棚 配乐 听歌 歌单 琴键',
  coffee: '拿铁 手冲 浓缩 喝咖啡 提神 咖啡机 咖啡师 下午茶 杯咖啡 磨豆 咖啡香气 冰美式 咖啡店 早咖',
  film: '镜头 剧本 演员 票房 观影 预告片 剪辑 摄影机 大银幕 看电影 首映 制片',
  time: '日程 截止时间 期限 按时 拖延 守时 日程表 钟点 计时 时间表 年度 月度 周计划 时间线 争分夺秒 赶时间',
  factory: '车间 制造 装配 加工 产能 产线 供货 出厂 工业 生产 质检 工人 设备 机床 智能制造',
  running: '健身 慢跑 冲刺 配速 跑者 步频 运动 体能 伸展 热身 竞速',
  lab: '烧杯 试剂 样本 检测 对照组 实验组 数据记录 研究员 科研团队 试验 验证 观测',
  train: '高铁 动车组 站台 轨道 乘车 车次 铁路网 火车站 通勤列车 高铁站 提速',
  money: '收入 支出 预算 账户 转账 收款 付款 本金 利息 收益 钱包 钞票 资金 回款 成本 账本',
  health: '体检 药品 处方 护理 康复 挂号 就诊 门诊 病房 健康 检查 治疗 疫苗',
  planting: '浇水 培育 生长 绿化 花园 盆栽 土壤 种子 根系 开花 结果 养护',
  home: '归家 回家 家门 屋檐 邻里 小院 故土 童年 村口 炊烟 老屋 建房',
  travel: '旅途 景点 护照 机票 酒店 导游 背包 出发 路线 观光 短途游 自驾游',
  space: '卫星 火箭 登月 星轨 星座 天体 宇航员 空间站 星云 引力',
  writing: '笔耕 文稿 稿件 书稿 落笔 起草 改稿 文字工作 专栏 作文 笔记本',
  podcast: '节目 主播 嘉宾 音频 声音 录音棚 采访录音 字幕 语音',
  math: '公式 定理 方程 函数 概率 统计 推导 计算 坐标 图形 数列 证明 演算',
  coding: '脚本 接口 数据库 调试 部署 开源 系统 版本 算法实现 终端 服务器 运行',
  boat: '船桨 小船 码头 港口 航行 风帆 甲板 渔船 游船 江上 渡船',
  building: '高楼 大厦 施工 图纸 结构 楼层 竣工 工地 塔吊 规划 楼盘 立面',
  interview: '提问 回答 交流 主持人 嘉宾 问答 专访 座谈 沟通',
  family: '家庭 父母 孩子 陪伴 家事 家庭教育 监护人 成长 摇篮',
  cat: '猫粮 猫爪 铲屎 喵 毛孩子 宠物 猫窝 逗猫',
  camera: '镜头 快门 取景 相册 胶片相机 合影 修图 定格 录像',
  parcel: '签收 配送 运输 包裹单 驿站 打包 寄件 收货',
  food: '菜肴 摆盘 早餐 晚餐 午餐 下厨 烹饪 碗筷 米饭 面食 点心 外卖',
})

export const portraitCues = Object.freeze({
  wow: '有点懵 大吃一惊 惊艳',
  happy: '乐开了花 笑出声 挺开心',
  cheer: '值得庆祝 欢呼 鼓掌',
  relief: '松口气 放下心来 踏实多了',
  confused: '有点懵 一头雾水 没太懂',
  worried: '有点悬 让人焦虑 压力很大',
  think: '琢磨 想了很久 陷入沉思',
  bored: '走神 打哈欠 好困',
  idea: '豁然开朗 想明白了 有了灵感',
  try: '动手试 试一试 开始动手',
  observe: '仔细看 查了查 再看一眼',
  explain: '举个例子 打个比方 分享知识',
  agree: '点了点头 竖起大拇指 表示赞同',
  thanks: '多亏了你 心存感激 谢谢',
  stuck: '碰到瓶颈 毫无头绪 犯难了',
  note: '记下来 随手记 记录一下',
})

export const animationCatalogue = catalogue.map((entry) => {
  const extra = synonymTags[entry.id]
  if (!extra) return entry
  return { ...entry, tags: [...new Set([...(entry.tags || []), ...extra.split(' ')])] }
})

export const portraitCueList = Object.fromEntries(
  Object.entries(portraitCues).map(([key, words]) => [key, words.split(' ').filter(Boolean)]),
)
