import { inkSubject } from '../pen/library.js'
import { drawPen } from '../pen/drawing.js'
import { purchaseNoun } from './purchaseWords.js'

// Only named physical things. Topic aliases (e.g. a place, an action or a
// software package) are useful in search but don't identify a purchase.
// This table never reads speech, retries a rejected illustration or looks
// outside a public row. The amount and full label are painted separately.
const goods = new Map()
for (const row of `
raincoat 雨衣
walkieTalkie 对讲机
thermosCup 保温杯
deskLamp 台灯
deskFan 电风扇
pocketCalculator 计算器
documentPouch 档案袋
violinCase 小提琴盒
cameraSatchel 相机包
guitarBag 吉他包
glassesCase 眼镜盒
paperCup 纸杯
phoneCase 手机壳
laptopBag 电脑包
earbudCase 耳机充电盒 蓝牙耳机充电盒 无线耳机充电盒 耳机充电仓 耳机充电舱
wallCharger 充电头 手机充电头 充电插头 手机充电插头
lensCap 镜头盖
luggageTag 行李牌
watchBand 表带
shippingBag 快递袋
enamelPin 纪念徽章
paperPunch 打孔器
deskStapler 订书机 钉书机 订书器 钉书器
wireClip 回形针
pushPin 图钉
penCrock 笔筒
inkBottle 墨水瓶
correctionTape 修正带
bookendPair 书立
chalkSticks 粉笔
phone 手机
router 路由器
chip 芯片
keyboard 键盘
laptop 笔记本电脑 手提电脑
drone 无人机
vr 虚拟头盔 头戴显示器 头显
cable 数据线 连接线 充电线 接口线 传输线
battery 电池
microphone 麦克风 话筒
headphones 耳机
speaker 音响 音箱 喇叭 扬声器
headset 耳麦
calendar 日历
puzzle 拼图
scales 天平
magnetBoard 磁贴板
ramModule 内存条 电脑内存条 笔记本内存条 台式机内存条 内存模组
telescope 望远镜
microscope 显微镜
testTube 试管
magnet 磁铁
lightbulb 灯泡
map 地图
compass 指南针
globe 地球仪
bicycleWheel 自行车轮
easel 画架
notebook 纸质笔记本
newtonCradle 牛顿摆
mirrorPeriscope 潜望镜
springDynamometer 弹簧测力计
mouse 鼠标 有线鼠标 电脑鼠标
desktop 台式电脑
monitor 显示器 外接屏 电脑屏幕 电脑显示屏 外接显示器
fileFolder 文件夹
photoAlbum 相册
drawingPad 数位板 手绘板 绘图板 数位屏
printer 打印机
kite 风筝
teapot 茶壶
fan 折扇 扇子 竹扇
chess 围棋
lute 琵琶
dumplings 饺子
umbrella 油纸伞
drum 鼓槌 堂鼓 大鼓
violin 小提琴
piano 钢琴
guitar 吉他
paintBox 水彩盒
recordPlayer 唱片机
sofa 沙发
oven 烤箱
fridge 冰箱
laundry 洗衣机
wateringCan 浇花壶 洒水壶 浇水壶 园艺浇水壶 浇花水壶
keychain 钥匙圈 钥匙环 钥匙链 钥匙挂件 钥匙挂扣
bookShelf 落地书架 木质书架 家用书架 开放式书架 多层书架
shoeRack 鞋架
backpack 背包
dumbbell 哑铃
barbell 杠铃
bicycleHelmet 骑行头盔
football 足球
basketball 篮球
badminton 羽毛球
thermometer 体温计
salad 沙拉
vegetables 蔬菜
breakfast 早餐
fruit 水果
linenIron 熨斗
springPeg 晾衣夹
bristleBrush 牙刷 软毛牙刷
soapSkid 香皂
tissuePull 抽纸
panAndBroom 扫帚 扫把 簸箕 畚斗
measureCoil 卷尺
clawHammer 锤子 羊角锤 榔头 铁锤
popOpener 开瓶器
soupLid 汤锅
wireWhisk 打蛋器
citrusPress 手动榨汁器
rollingPin 擀面杖
honeyDip 蜂蜜
cornCob 玉米
garlicHead 大蒜
gingerRoot 生姜
milkCarton 牛奶盒 盒装牛奶 牛奶 鲜奶
pencilPouch 笔袋
pencilCurl 卷笔刀
draftingSet 三角尺
deskProjector 投影仪 投影机 液晶投影仪 便携投影仪
slideRemote 翻页笔
webLens 网络摄像头
videoCamcorder 摄像机
cameraStand 摄影三脚架
studioMixer 调音台
lapelMic 领夹麦 领夹话筒 领夹麦克风 领夹式麦克风 胸麦
flatScanner 扫描仪
stripShredder 碎纸机
touchTablet 平板电脑 触屏平板 手持平板
wristDisplay 智能手表
swivelDrive 优盘 闪存盘 移动闪存盘 旋转优盘 USB闪存盘
memoryReader 存储卡 内存卡 相机存储卡 数码存储卡
portDock 扩展坞 拓展坞 电脑扩展坞 多口转换器 多功能扩展坞
powerPack 充电宝 移动电源 便携充电宝 手机充电宝 便携电源
graphicsBoard 显卡
socketStrip 插线板 接线板 电源插排 排插 多孔插座
layerPrinter 三维打印机 立体打印机 熔融沉积打印机 3D打印机
`.trim().split('\n')) {
  const [id, ...words] = row.split(' ')
  for (const word of words) goods.set(word, id)
}

export function purchaseDrawing(label) {
  if (typeof label !== 'string' || label.length > 16) return
  const clean = label.normalize('NFKC').trim()
  const id = goods.get(clean) || goods.get(purchaseNoun(clean))
  if (id) return inkSubject(id)
}

export function drawPurchase(g, label, x, y, width, progress) {
  const drawing = purchaseDrawing(label)
  if (!drawing) return false
  g.save()
  g.translate(x, y)
  g.scale(width / 240, width / 240)
  g.translate(-120, -105)
  drawPen(g, drawing, progress)
  g.restore()
  return true
}
