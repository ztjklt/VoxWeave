// Underline the detail that lands the joke. The full first-person line
// is still needed for choosing the artwork. This only changes ink on
// already selected, public, plain-text panels, never the spoken words.
const focus = new Map([
  ['moonlitCrow', /说早了/u],
  ['giraffeDetour', /绕晕|绕糊涂|绕进去/u],
  ['otterVotesTwice', /举双手双脚赞成|双手赞成|双手同意/u],
  ['marginSprinter', /跑题|扯远了/u],
  ['chatterChest', /话匣子|收不住/u],
  ['moleMakesRoom', /挖了个大?坑|挖坑/u],
  ['pumpUpTheCow', /牛皮吹大了|牛吹大了|吹大了|离谱|有点大/u],
  ['secretStall', /卖了?个关子/u],
  ['sockInterview', /自问自答/u],
  ['echoReels', /复读机|好几遍/u],
  ['reelMyWordsIn', /想起来?/u],
  ['clipSprint', /忘加附件|忘带附件|附件/u],
  ['zippedMic', /静音/u],
  ['versionCrown', /最终版/u],
  ['leafLifter', /有精神|卷不过|还卷|绿萝/u],
  ['inkWitness', /认不出来|不认识|看不懂|装看得懂/u],
  ['coatButler', /衣柜|衣架/u],
  ['snackCounter', /小卖部/u],
  ['lunchRadar', /不犯困|干饭雷达|满血复活|精神/u],
  ['slipperCall', /睡裤|下班/u],
  ['hammockCell', /省电模式|省电/u],
  ['gustParting', /吹乱了|满天飞/u],
  ['popcornGiggle', /没忍住就?笑|忍不住笑|爆米花/u],
  ['buttonBanquet', /吃得太撑|吃撑了|崩开了/u],
  ['checkoutTug', /挑花眼|纠结|买哪件/u],
  ['waffleRace', /手忙脚乱|化了一手|快化完了|冰淇淋(?!.*手忙脚乱)/u],
  ['pocketTreasure', /翻到了?钱|摸出了?钱|掏出钱|翻出钱/u],
  ['puffSleeve', /袖子/u],
  ['clawHug', /抓到了?娃娃|抓娃娃/u],
  ['citrusPucker', /柠檬/u],
  ['rollRibbon', /卷纸/u],
  ['splashBoots', /水坑/u],
  ['nosePerch', /蝴蝶/u],
])

export function asideAccent(node, text) {
  const pattern = focus.get(node.penKey)
  if (!pattern || node.role !== 'claim' || text !== node.label || text !== node.penWord ||
      node.manual || node.live || node.image || node.artSlot || node.actorId || node.paperBlank ||
      node.paperProof || node.paperQuiet || node.paperSober || node.hasNotes || node.replyTo ||
      node.sceneLabel || node.visualLabel || node.reactions === false || node.speakerReactions === false) return
  const hit = pattern.exec(text)
  if (hit) return { start: text.lastIndexOf(hit[0]), accent: hit[0] }
}
