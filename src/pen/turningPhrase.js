import { bothHands, exchangeForms, manner, signalForms } from './gestureSpeech.js'

// Preserve the original order of tool, object and result. Both the
// visible caption and the full source must support the same span.
export function turningForms(article,where) {
  const door = article('扇')+'(?:房|木|大)?门'
  const shoulder = '(?:用|拿)肩(?:膀|头)?'
  const pushOpen = '给?[顶推]开了?'
  const cabinet = article('个只')+'(?:柜子|木柜子?|衣柜|储物柜)'
  const aside = '(?:一边|墙边|墙角|角落|旁边)'
  const chair = article('把张')+'(?:椅子|座椅|木椅)'
  const rise = '(?:站了?起来|站起了?身(?:来|子)?|起了?身)'
  const slip = article('张')+'小?纸条'
  const tilted = '(?:歪[了着]?|倾斜|(?:快要?|就要|要|差点儿?)(?:倒(?:下去?)?|打翻))的'
  const cup = '(?:水杯|杯子|茶杯|咖啡杯)'
  const heldCup = article('只个')+cup
  const tippingCup = article('只个')+tilted+cup
  const coin = article('枚个')+'硬币'
  const flick = '(?:用(?:大?拇指|手指?))?'
  const upward = '(?:[往向朝](?:上|空中))'
  const timer = where+article('个只')+'沙漏'
  const rubber = article('根条')+'橡?皮筋'
  const outward = '(?:[往向朝]两边)?'
  const stretch = '(?:拉[开长紧]|绷紧|[撑扯]开)'
  const envelope = article('个只封')+'信封'
  const seam = '(?:口|的?封口)?'
  const look = '(?:看了看|瞧了瞧|望了望|[看瞧望]了?一眼|一看)'
  const back = '[朝向往](?:后|身后|后面)(?:'+look+'|看)'
  return [
    ...signalForms,
    ['shoulderDoor','single',
      shoulder+'(?:[把将]'+door+pushOpen+'|'+pushOpen+door+')',
      '[把将]'+door+shoulder+pushOpen],
    ['cabinetDrive','pair',
      '(?:同时)?推(?:动了?|开了?|着)?'+cabinet,
      '[把将]'+cabinet+manner+'(?:推[开动]了?|推了?过去|推[到向]了?'+aside+'|[往向]'+aside+'推了?(?:推|一下))'],
    ['chairRise','single',
      '(?:从'+chair+'上|[扶撑]着(?:'+chair+'|椅背))'+manner+rise],
    ['noteRelay','recipient',...exchangeForms(slip,'[递传]')],
    // A firm hold alone doesn't imply the cup was tipping.
    ['cupRescue','single',
      '扶正了?'+heldCup,'[把将]'+heldCup+'扶正了?',
      '(?:一把)?扶[住稳]了?'+tippingCup,'[把将]'+tippingCup+'扶(?:[住正稳]了?|了?起来)'],
    ['coinFlick','single',
      flick+'(?:'+upward+')?(?:[弹抛]起了?|抛了?)'+coin,
      flick+'[把将]'+coin+'(?:[抛弹]了?起来|[抛弹](?:到了?|向)空中|'+upward+'一?[抛弹](?:了?一下)?)'],
    ['sandTurn','single',
      '[把将]'+timer+'(?:上下)?(?:颠?倒了?过来|翻了?过来|[倒翻]转了?过来|翻了?个[面身])(?:放好)?',
      '(?:翻转|倒转)了?'+timer],
    ['elasticDraw','single',
      bothHands+outward+stretch+'了?'+rubber,
      bothHands+'[把将]'+rubber+outward+'(?:'+stretch+'|拉得(?:(?:很|挺|非常|特别)?[长紧]|紧紧的|长长的))了?'],
    ['sealTear','single',
      '[撕拆]开了?'+envelope+seam,'[把将]'+envelope+'(?:沿着封口|'+seam+')[撕拆]开了?'],
    // A bare 回头看 can be a review. Require a turn, an actual glance
    // or an explicit direction behind the person.
    ['shoulderGlance','single',
      '[回扭转]过了?头[来去]?(?:'+look+'|'+back+'|看了一下)?',
      '(?:猛一)?[回扭转]头(?:看了看|瞧了瞧|望了望|[看瞧望]了一眼|一看|'+back+')',
      '[回扭转](?:过了?)?头[来去]?看了看([我你他她])',
      '[回扭转](?:过了?)?头[来去]?看了([我你他她])一眼'],
  ]
}
