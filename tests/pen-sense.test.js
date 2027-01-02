import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldIllustrations, plainHeadings } from '../src/fieldIllustrations.js'
import { stagePerformances } from '../src/motion/score.js'
import { sketchablePlate } from '../src/motion/plateInk.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, literalSubject, penCatalog, spreadDrawing } from '../src/pen/library.js'
import { literalWordOffset } from '../src/pen/catalog.js'

// Synthetic pairs. Before disambiguation 35/72, 16/30 and 25/36 labels
// were projected as their namesakes. The broad first draft also rejected
// 10/36 physical controls in the last group. Keep all initial misses:
// false means the earlier projection already chose something else.
// It does not exempt a physical reference from the literal-use check.
const pairs = [
  ['拍照','点一下右侧的拍照按钮。','我举起手机拍照。'],
  ['相机','请允许这个应用访问相机权限。','我把相机放回包里。'],
  ['书架','从首页点进书架选项卡。','我在首页下单买了一座书架。'],
  ['麦克风','打开设置里的麦克风权限。','打开箱子取出麦克风。'],
  ['打印机','对话框里选中打印机下拉菜单。','在办公室装好打印机。'],
  ['耳机','新版增加了耳机模式。','我拿着耳机切换模式。'],
  ['相机','这个小程序新增了相机功能。','我用新买的相机拍了一段视频。',false],
  ['镜子','应用首页点开镜子入口。','推开门往墙上装了一面镜子。',false],
  ['闹钟','我切换到了闹钟页面。','我按下床头闹钟的开关。'],
  ['书架','点击我的书架菜单项。','我移动书架到书桌边。'],
  ['照相机','点击照相机图标就能上传。','我修好了照相机。'],
  ['拍照','工程师修复了拍照接口。','工程师在门口拍照。'],
  ['相机','这个表名是相机。','这张表登记了三台相机。'],
  ['书架','新列的字段名叫书架。','把档案袋放上书架。'],
  ['键盘','这一栏的列名为键盘。','同事从库房拿出键盘。'],
  ['水杯','把数据库表命名为水杯。','我端起一个水杯。'],
  ['自行车','新建一张名为自行车的数据表。','我骑自行车去填表。'],
  ['画笔','字段画笔允许为空。','他握紧了画笔。'],
  ['仓库','仓库这个字段是必填项。','仓库里堆满了货物。'],
  ['音响','表头改为音响。','我接通音响的电源。'],
  ['相机','这个数据库里有张叫相机的表。','我用一台相机拍摄数据表。'],
  ['书架','删除书架这一列。','我扶住书架的一侧。'],
  ['苹果','变量名叫苹果。','我切了一个苹果。',false],
  ['冰箱','冰箱是一个字段名。','厨房里新添了一台冰箱。'],
  ['狐狸','这台设备的型号是狐狸。','林子里跑过一只狐狸。'],
  ['相机','相机只是这个版本的代号。','相机的型号印在底部。'],
  ['兔子','新产品的型号叫做兔子。','我抱起一只兔子。'],
  ['熊猫','我们小组取名叫熊猫。','今天在动物园看熊猫。'],
  ['鲸鱼','他给团队起了个名字叫鲸鱼。','海上出现了一头鲸鱼。'],
  ['书架','这个账号的用户名是书架。','我给书架刷了一层漆。'],
  ['海豚','我们的项目代号叫海豚。','我在船边看到海豚。',false],
  ['火车','他把网名改成了火车。','我坐火车去见朋友。'],
  ['雨伞','大家给程序取的名字叫雨伞。','门边挂着雨伞。',false],
  ['打印机','打印机是一个临时代号。','打印机的型号换了。'],
  ['松鼠','她的外号叫作松鼠。','松鼠爬上了树。'],
  ['书架','新机型内部代号为书架。','这台设备靠着书架。'],
  ['相机','他引用了一句关于相机的原话。','我把相机拿在手上。'],
  ['书架','原文写的是书架这两个字。','读完后把书放回书架。'],
  ['手机','他说的是手机这个词。','她拿出手机看时间。'],
  ['键盘','老师念了一遍键盘这个单词。','老师敲了敲键盘。',false],
  ['相机','我把相机这个词圈了起来。','我把相机的带子系好。'],
  ['吉他','请把吉他两个字读一遍。','我们把吉他搬上台。'],
  ['书架','我只是在引用书架这句话。','我扶着书架。'],
  ['耳机','报告里提及耳机一词。','我正在戴耳机。'],
  ['麦克风','小朋友在练习麦克风的发音。','小朋友举起麦克风。'],
  ['摄影师','书里提到“摄影师”三个字。','摄影师走进了房间。',false],
  ['相机','我读的是《相机》这本书。','我带着相机去看《春天》。'],
  ['书架','这段台词里只有书架两个字。','我从书架上拿了一本台词集。'],
  ['书架','他把人的记忆比作书架。','他把旧书架搬进来。'],
  ['相机','眼睛好比一台相机。','我用相机拍下眼前的景物。'],
  ['键盘','有人把人生比成了键盘。','我手里的键盘比他的更轻。'],
  ['桥梁','他用桥梁来比喻沟通。','我们过了这座桥梁。'],
  ['灯塔','她把理想比喻成灯塔。','我爬上灯塔。',false],
  ['仓库','这个系统如同一座仓库。','我走进一座仓库。'],
  ['海绵','知识就像海绵一样吸水。','我拿海绵擦桌子。',false],
  ['磁铁','这个主意仿佛一块磁铁。','把一块磁铁放到桌上。'],
  ['狐狸','他简直是一只狡猾的狐狸。','我拍到一只狐狸。'],
  ['书架','这里的书架是一种比喻。','书架上放着一本比喻词典。',false],
  ['麦克风','他拿麦克风打比方。','拿起麦克风后他开始打比方。',false],
  ['相机','这是用相机作类比。','这台相机比上一台重。'],
  ['图书馆','进入软件里的图书馆页面。','我刚到图书馆门口。'],
  ['仓库','切换到远程代码仓库。','搬运工正在清扫仓库。',false],
  ['车站','这里的车站是应用的一个标签名。','我在车站等人。',false],
  ['咖啡馆','群聊名称是咖啡馆。','我走进咖啡馆。',false],
  ['实验室','我在网页里打开实验室选项。','我们在实验室里安装软件。'],
  ['公园','公园是新功能的代号。','午后我在公园里散步。',false],
  ['书店','这个菜单项叫作书店。','我推开书店的门。'],
  ['教室','把课程页面取名叫教室。','桌椅摆在教室里。'],
  ['银行','新建一个名叫银行的工作表。','我到银行柜台办事。',false],
  ['商店','我点了一下商店页签。','我走进街角那家商店。'],
  ['车库','我们这个频道名叫车库。','我把车停在车库。',false],
  ['会议室','系统多了一个会议室选项卡。','我把工具带到会议室。',false],
  ['相机','这个单选框的名字叫相机。','我按下这台相机的按钮。'],
  ['相机','手机屏幕上点选相机入口。','我按下机身的相机按钮。'],
  ['相机','设置页面里有个相机选项。','我拿起实体相机后按下快门。'],
  ['相机','软件里点开相机菜单。','我手里的相机功能很全。'],
  ['麦克风','点击麦克风按钮后再退出。','我拧紧了麦克风的开关。'],
  ['麦克风','他在设置页勾选麦克风权限。','这支麦克风接口有点松。'],
  ['耳机','通知栏切换耳机模式。','我戴上耳机试用软件。'],
  ['键盘','在浏览器里选择键盘模式。','新键盘的按钮很灵敏。'],
  ['仓库','将字段名称修改为仓库。','工程师去仓库取了一个零件。'],
  ['书架','字段名称是书架。','同事把书架移到门边才打开软件。'],
  ['相机','这个文件夹叫作相机。','编辑完表格后，她拿起了相机。'],
  ['书架','他把房间名称设为书架。','书架上的文件夹标着员工姓名。'],
  ['相机','在表格中把这一列命名为相机。','这台相机的型号是测试版。'],
  ['打印机','这个代号叫做打印机。','我检查打印机的硬件接口。',false],
  ['冰箱','系统中的冰箱标签页消失了。','我把贴有型号的冰箱门打开。'],
  ['狐狸','他的游戏昵称叫作狐狸。','我们给这只狐狸取名叫小满。'],
  ['图书馆','把模块命名为图书馆。','图书馆入口摆放了几张椅子。'],
  ['书店','手机软件里的书店入口换地方了。','书店入口还开着。'],
  ['商店','软件里选择商店页签。','我在实体商店门口打开应用。'],
  ['教室','课程表的列名是教室。','会议结束后我走进教室。'],
  ['实验室','功能的别名叫实验室。','同事在实验室里调试这个功能。'],
  ['仓库','原话里只有仓库这两个字。','仓库里放着一摞表格。'],
  ['书架','老师让大家念书架这个名词。','书架旁边有人在学发音。'],
  ['自行车','他给自行车这个词标上了读音。','我骑着自行车经过车站。'],
  ['相机','诗人把眼睛比作了相机。','他把相机当作礼物送给了我。'],
  ['麦克风','勇气如同一支麦克风。','这支麦克风比别的更沉。'],
  ['键盘','我用键盘来作比喻。','他敲键盘打出一个比喻句。',false],
  ['书架','她把知识比拟为一座书架。','这座书架和我的桌子一样高。'],
  ['相机','时光犹如一台相机。','他在镜头上写了相机的型号。'],
  ['仓库','人脑仿佛一个仓库。','我看到了两座仓库。'],
  ['相机','模块名称是相机。','我们的产品是相机。'],
  ['打印机','这套动作的代号叫打印机。','我们在测试不同型号打印机。'],
  ['耳机','字段名更新为耳机。','同型号耳机的颜色一样。'],
  ['麦克风','这列的名字改成了麦克风。','这个产品是麦克风。'],
  ['书架','我把收藏夹改名叫书架。','我的项目是书架设计。'],
  ['仓库','昵称设置成仓库。','现场项目是仓库改造。'],
  ['相机','新版本支持了相机模式。','我从软件里买的相机功能正常。'],
  ['相机','单击设置中的相机入口。','我们刚修复了相机接口。'],
  ['打印机','网页中点选打印机菜单。','工程师修复了打印机接口。'],
  ['键盘','软件新增了键盘选项卡。','我按了实体键盘按钮。'],
  ['鼠标','勾选使用鼠标模式。','我用鼠标点了一下按钮。'],
  ['冰箱','新界面的冰箱选项不可用。','我从网站订的冰箱开关坏了。',false],
  ['相机','接口的别名设置为相机。','这台相机是一个型号很旧的设备。'],
  ['照相机','手机软件的照相机入口被禁用。','我拿起照相机按快门。'],
  ['车站','客户端里的车站页面打不开。','我在车站入口打开客户端。',false],
  ['图书馆','工具栏中的图书馆选项变了。','他从网站查了图书馆入口的位置。',false],
  ['实验室','我们给这一项起名为实验室。','工程师在实验室开发软件。'],
  ['图书馆','平台模块的名称叫作图书馆。','同事拿着软件到图书馆门口。'],
  ['键盘','版本名叫键盘。','游戏设备的实体键盘功能不全。'],
  ['水杯','列标题设为水杯。','标题印在水杯上。'],
  ['相机','该词条的名字叫相机。','他为这台相机起了个名字。'],
  ['书架','书架仅仅是这个论坛的用户名。','家具店新送来一套书架。'],
  ['自行车','装备字段改成了自行车。','我把自行车推去改装。'],
  ['吉他','这个分组名是吉他。','我为吉他取了个新名字。'],
  ['兔子','角色代号改为了兔子。','我想给这只兔子取个名字。'],
  ['相机','指标项叫作相机。','看完配置表我换了一台相机。'],
  ['键盘','这个常量的名称是键盘。','屏幕里提到的那把键盘还在桌上。',false],
  ['书架','小孩读出书架二字。','他读完二字诗后从书架拿了书。'],
  ['麦克风','作者用麦克风作为比喻。','我拿着麦克风解释这个比喻。',false],
  ['火车','青春好比一列火车。','那列火车比预定时间更早到站。',false],
  ['相机','作家将眼睛比做相机。','相机比玩具贵。'],
  ['仓库','这里的仓库只是一个比方。','仓库里有很多例子可作比较。'],
  ['书架','他用书架来类比知识结构。','我把实体书架比作一面墙。'],
  ['狐狸','这个网名改叫狐狸。','我看见一只像猫的狐狸。'],
  ['印章','字段的名称是印章。','我在表格上盖了印章。'],
  ['相机','相机这个名称曾经被使用过。','编辑项目名称后我拿起相机。'],
]

// The first conservative veto also lost six true uses when a control
// came before a physical use of the same spelling. Check both orders.
const mixed = [
  ['拍照','我刚修好了拍照接口。','我修好拍照接口后在楼下拍照。'],
  ['拍照','调用拍照接口失败了。','我在路边拍照，回来再调试拍照接口。'],
  ['拍照','今天要调试拍照接口。','我刚在调试拍照接口，现在和同事拍照。'],
  ['拍照','工程师接入了拍照接口。','开发完拍照接口，我在院子里给朋友拍照。'],
  ['相机','更新了应用中的相机接口。','工程师在调试拍照接口，我拿起了一台相机。'],
  ['打印机','在程序里打开打印机菜单。','我给打印机装纸，同事正修复打印接口。'],
  ['书架','软件里打开书架页签。','我打开了书架菜单项，然后搬来真正的书架。'],
  ['书架','功能名称是书架。','我走到书架前，检查名称为书架的表格。'],
  ['麦克风','程序里打开麦克风权限。','退出麦克风权限弹窗，我拿起了麦克风。'],
  ['耳机','系统新增了耳机模式。','切换耳机模式后我戴上耳机。'],
  ['键盘','网页里的键盘按钮不能用了。','我点开键盘按钮，而后敲了敲键盘。'],
  ['拍照','我们联调拍照接口。','我完成了接口测试，走到湖边拍照。'],
]

const note = (label,fields) => ({id:'p',kind:'note',role:'claim',label,text:label,panel:true,w:632,...fields})
function project(text,sceneMode) {
  const graph = {id:'g',theme:'ink',sceneMode,engineVersion:2,reactions:true,narrated:true,
    activeId:'p',title:'',links:[],branches:[{id:'b',label:'片段 1',groups:[
      {id:'group',label:'',items:[{id:'p',role:'claim',text}]},
    ]}]}
  stagePerformances(graph,['p'])
  const before = structuredClone(graph)
  const world = layoutField(graph,{scenes:true,simpleMotion:true})
  assert.deepEqual(graph,before,text)
  const row = world.byId.get('p')
  if (row?.penKey) {
    assert.equal(illustrationCue(row)?.id,row.penKey,text)
    assert.ok(text.includes(row.penWord),text)
    return {id:row.penKey,word:row.penWord}
  }
  const shot = row?.performance
  if (shot) return {word:shot.word,id:sketchablePlate(shot) && spreadDrawing(shot)?.[0]}
  const mark = fieldIllustrations(world.nodes,plainHeadings(world)).get('p')
  return {icon:mark?.kind || mark?.landscape}
}
const fallback = new Map([
  ['麦克风','mic'], ['实验室','lab'], ['闹钟','timer'], ['书店','book'], ['图书馆','book'],
  ['会议室','hall'], ['教室','study'], ['车站','route'], ['自行车','bicycle'],
])
const selected = (result,word,id) => Boolean(result && (result.word===word || id && result.id===id))
for (const mode of ['auto','talk']) {
  test(mode+' · 只拦控件、指称和类比位置，真实物品与活动不降级',()=>{
    const failures = []
    let preserved = 0
    for (const [word,no,yes,wasSelected=true] of pairs) {
      const id = penCatalog.topicReading(undefined,word)
      const wrong = project(no,mode)
      if (selected(wrong,word,id) || selected(illustrationCue(note(no)),word,id) ||
          wrong.icon && wrong.icon===fallback.get(word)) failures.push([no,wrong])
      assert.equal(literalWordOffset(yes,word),yes.indexOf(word),yes)
      assert.ok(literalSubject(id,yes,word),yes)
      const right = project(yes,mode)
      if (wasSelected) {
        if (selected(right,word,id)) preserved++
        else failures.push([yes,right])
      }
    }
    assert.equal(pairs.length,138)
    assert.deepEqual(failures,[])
    assert.equal(preserved,112)
  })

  test(mode+' · 提到接口之后的真实操作只使用当前公开句中自己的位置',()=>{
    for (const [word,no,yes] of mixed) {
      const id = penCatalog.topicReading(undefined,word)
      const negative = project(no,mode)
      assert.ok(!selected(negative,word,id) && !(negative.icon && negative.icon===fallback.get(word)),no)
      assert.ok(selected(project(yes,mode),word,id),yes)
      const at = literalWordOffset(yes,word)
      assert.ok(at>=0 && yes.startsWith(word,at),yes)
      assert.ok(literalSubject(id,yes,word,at),yes)
      if (at!==yes.indexOf(word)) assert.ok(!literalSubject(id,yes,word,yes.indexOf(word)),yes)
    }
  })
}

test('手绘、普通小图与场所装饰都验证同一原句位置，截句没有重新授权',()=>{
  const mark = (word,detail)=>{
    const item = note(word,{detail})
    const drawing = fieldIllustrations([item]).get('p')
    return drawing?.kind || drawing?.landscape
  }
  for (const [word,kind] of fallback) {
    const description = '功能名称是'+word+'。'
    assert.equal(mark(word),kind,word)
    assert.notEqual(mark(word,description),kind,description)
    assert.notEqual(mark(description),kind,description)
    assert.equal(illustrationCue(note(word,{detail:description})),undefined,description)
  }
})

test('改口、待办、引用、重复标签、原图和保留位置均不借第二次出现放行',()=>{
  for (const text of [
    '开发完拍照接口，准备在楼下拍照。','联调拍照接口，我没在院子里拍照。',
    '刚才说错了，我修好拍照接口后在楼下拍照。','调试拍照接口，别在楼下拍照。',
    '修复拍照接口，“我在楼下拍照”是例句。','调试完拍照接口，我们还要复查拍照接口。',
    '配置拍照接口后在楼下拍照，接着又调试拍照接口。','别画我修好拍照接口后在楼下拍照。',
  ]) assert.notEqual(illustrationCue(note(text))?.id,'camera',text)
  for (const fields of [{image:{id:'source'}},{artSlot:{state:'pending'}},{private:true},
    {withdrawn:true},{partial:true},{paperBlank:true}]) {
    const text = '修好拍照接口后在楼下拍照。'
    assert.equal(illustrationCue(note(text,fields)),undefined,text)
  }
})

test('权限只限定该位置的控件，实际拿起设备的操作可在前也可在后',()=>{
  for (const text of [
    '我正在查看相机权限。','这页只说明摄像头权限。','今天增加了相机权限设置。',
    '应用中的相机使用权限已打开。','我在文档中查找拍照接口。','新版本里的书架入口。',
  ]) {
    const id = text.includes('书架') ? 'bookShelf' : 'camera'
    assert.notEqual(illustrationCue(note(text))?.id,id,text)
    for (const mode of ['auto','talk']) assert.notEqual(project(text,mode).id,id,text)
  }
  for (const text of [
    '打开相机权限，我拿起相机。','我读完相机权限提示，随后拿起了一台相机。',
    '我看完摄像头权限说明，拿起相机。','我举起相机，屏幕上显示相机权限。',
    '核对相机权限后在楼下拍照。','重写拍照接口后，我拿出照相机。',
  ]) {
    const cue = illustrationCue(note(text))
    assert.equal(cue?.id,'camera',text)
    const at = literalWordOffset(text,cue.word)
    assert.ok(at>=0 && literalSubject('camera',text,cue.word,at),text)
    for (const mode of ['auto','talk']) assert.equal(project(text,mode).id,'camera',text)
  }
})
