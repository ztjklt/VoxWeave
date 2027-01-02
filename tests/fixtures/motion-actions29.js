// Synthetic scripts, manually labelled before testing. The stage only receives the
// first column. Snapshot = [expected owner, action, complete rows, extra conditions].
// "-" is a protected pause. Original public words remain visible during a pause.
export const stories = {
  receipt: [
    ['拿出一张收据，合计86元', 0, 'introduce', [], { main: '86' }],
    ['核对这张收据的明细', 0, 'inspect', []],
    ['第一笔32元', 0, 'expand', ['32']],
    ['第一笔32元。', '-'],
    ['先别改第一笔', '-'],
    ['第二笔五十四元', 0, 'expand', ['32', '54']],
    ['“第一笔改为六元”只是引述', '-'],
    ['第一笔更正为33元', 0, 'revise', ['33', '54'], { main: '86' }],
    ['总额改成87元', 0, 'revise', ['33', '54'], { main: '87' }],
    ['核对第二笔明细', 0, 'inspect', ['33', '54'], { inspectIndex: 1 }],
    ['对比两笔明细', 0, 'compare', ['33', '54']],
    ['这里先歇一下', '-'],
    ['回到这张收据', 0, 'return', ['33', '54'], { main: '87' }],
  ],
  print: [
    ['桌上是这张贺卡', 0, 'introduce', []],
    ['第一层铺上底纹', 0, 'expand', ['底纹']],
    ['第一层铺上底纹', '-'],
    ['顺便说一句，场内很暖和', '-'],
    ['第二层叠印线稿', 0, 'expand', ['底纹', '线稿'], { separated: true }],
    ['第三层加上边框', 0, 'expand', ['底纹', '线稿', '边框']],
    ['别把第二层改成文字', '-'],
    ['第二层改为插画', 0, 'revise', ['底纹', '插画', '边框']],
    ['把各层合起来', 0, 'collapse', ['底纹', '插画', '边框'], { separated: false }],
    ['翻到背面', 0, 'inspect', ['底纹', '插画', '边框'], { flip: 1 }],
    ['引用一下“翻回正面”', '-'],
    ['翻回正面', 0, 'inspect', ['底纹', '插画', '边框'], { flip: 0 }],
    ['回到这张贺卡', 0, 'return', ['底纹', '插画', '边框'], { flip: 0 }],
  ],
  idea: [
    ['我的主张是扩大开放范围', 0, 'introduce', [], { label: '扩大开放范围' }],
    ['原因是排队过长', 0, 'expand', ['排队过长'], { role: '原因' }],
    ['比如周末增加入口', 0, 'expand', ['排队过长', '周末增加入口'], { role: '举例' }],
    ['比如周末增加入口。', '-'],
    ['我没说要改变这个结论', '-'],
    ['反例是隔壁场地过载', 0, 'compare', ['排队过长', '周末增加入口', '隔壁场地过载'], { role: '反例' }],
    ['那句“结论改成全天开放”是误引', '-'],
    ['我的主张改为分时开放', 0, 'revise', [], { label: '分时开放' }],
    ['第一点先登记', 0, 'expand', ['先登记'], { role: '步骤' }],
    ['第二点再排班', 0, 'expand', ['先登记', '再排班'], { role: '步骤' }],
    ['那会儿我还在调话筒', '-'],
    ['但是夜间需要值守', 0, 'compare', ['先登记', '再排班', '夜间需要值守'], { role: '转折' }],
    ['回到刚才的主张', 0, 'return', ['先登记', '再排班', '夜间需要值守'], { label: '分时开放' }],
  ],
}

// Fixed action input is deliberately independent of speech selection. Fixed seed
// labels the replay (no randomness in geometry). Milliseconds since event onset.
export const fixed = {
  seed: 290703, viewport: [1920, 1080], actor: [800, 424],
  clock: [0, 160, 380, 560, 800, 1030, 1430, 2000],
  actors: [
    { owner:'b', id:'b', kind:'receipt', label:'小票', action:'introduce', main:'47', unit:'元', items:[] },
    { owner:'b', id:'c', kind:'receipt', label:'小票', action:'expand', main:'47', unit:'元',
      items:[{ value:'20', unit:'元' }, { value:'27', unit:'元' }], changed:[0,1] },
    { owner:'p', id:'p', kind:'print', label:'名片', action:'expand', separated:true,
      items:[{value:'底色'}, {value:'线稿'}] },
    { owner:'p', id:'t', kind:'print', label:'名片', action:'inspect', flip:1,
      priorSeparated:true, separated:false, items:[{value:'底色'}, {value:'线稿'}], changed:[] },
    { owner:'p', id:'u', kind:'print', label:'名片', action:'inspect', priorFlip:1, flip:0,
      items:[{value:'底色'}, {value:'线稿'}], changed:[] },
    { owner:'v', id:'v', kind:'idea', label:'放慢节奏', action:'compare',
      items:[{value:'控制损耗',role:'原因'}, {value:'应急出库',role:'反例'}], changed:[1] },
    { owner:'b', id:'d', kind:'receipt', label:'小票', action:'revise', main:'47', unit:'元',
      items:[{ value:'21', unit:'元' }, { value:'27', unit:'元' }], changed:[0] },
    { owner:'b', id:'e', kind:'receipt', label:'小票', action:'return', main:'47', unit:'元',
      items:[{ value:'21', unit:'元' }, { value:'27', unit:'元' }], changed:[] },
  ],
}

// Mocked proposals only, no service. Includes a mismatched picture, disputed
// source and one word outside the local vocabulary. Never release the answer.
export const responses = [
  ['野外可见金盏菊', '金盏菊', 'garden', 'garden'],
  ['新的相机刚送到', '相机', 'clock', 'camera'],
  ['公园里有人在慢跑', '慢跑', 'sport', 'sport'],
  ['据传有人在划船', '划船', 'river', ''],
  ['引用原句“调试键盘”', '键盘', 'engine', ''],
  ['她并未更换硬盘', '硬盘', 'cloud', ''],
  ['墙上印着班表', '班表', 'clock', 'clock'],
  ['这块怀表已经修好', '屏幕', 'engine', 'clock'],
]

// 11c compares pairs, not individual words. For change both sides must be
// correct. Cadence uses synthesized level packets, never a real voice.
export const transforms = {
  同义: [
    ['这是小票','这是收据','receipt'], ['这里有一张名片','这里有一张贺卡','print'],
    ['我的看法是限流','我的观点是限流','idea'], ['我们拿出一张发票','我们拿出一张账单','receipt'],
    ['我认为先休息','我的主张是先休息','idea'],
  ],
  数目: [
    [['6'],['6','9','4']], [['2','4'],['2']], [['17'],['17','17']],
    [['13','5','2'],['13','5']], [['8','11'],['8','11','18']],
  ],
  顺序: [
    ['底色','文字'], ['油墨','图案'], ['线稿','烫金'], ['底纹','边框'], ['水印','留白'],
  ],
  重音: [
    ['沙滩','贝壳'], ['灯塔','港口'], ['车站','旅客'], ['风筝','线轴'], ['木门','门铃'],
  ],
  快慢: [
    ['桌上摆着卡片','把它翻到背面','print','inspect'],
    ['这是我的论点','比如减少排队','idea','expand'],
    ['收据放在这里','第一笔22元','receipt','expand'],
    ['看这幅版画','第一层是底色','print','expand'],
    ['我认为采用轮班','反例是夜间断岗','idea','compare'],
  ],
  否定: [
    ['这是消费账单','这不是消费账单','receipt'],
    ['现在展示海报','现在请勿展示海报','print'],
    ['我的结论是继续','并非我的结论是继续','idea'],
    ['我拿出一张卡片','我没拿出那张卡片','print'],
    ['我打开这张发票','我并未打开这张发票','receipt'],
  ],
  改口: [
    ['小票','第一笔14元','第一笔改为16元','14','16'],
    ['账单','第一笔9元','第一笔不是9元，而是7元','9','7'],
    ['收据','第一笔33元','更正第一笔为32元','33','32'],
    ['贺卡','第一层是线稿','第一层改成文字','线稿','文字'],
    ['海报','第一层是底纹','第一层修正为边框','底纹','边框'],
  ],
  同名: ['账单','收据','名片','海报','贺卡'],
  插话: [
    ['一张小票','顺便说一句，外面在下雨','第一笔19元','receipt','expand'],
    ['看这张名片','插一句，我当时坐在角落','第二层是油墨','print','expand','第一层是底色'],
    ['我的主张是先登记','顺带一提，我换了座位','反例是临时来访','idea','compare'],
    ['取出这张发票','题外话，走廊刚换了灯','核对这张发票的明细','receipt','inspect'],
    ['桌上有张贺卡','顺便说一句，门开着','翻到背面','print','inspect'],
  ],
  回指: ['发票','小票','版画','邀请函','卡片'],
}
