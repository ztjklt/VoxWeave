// Keep a short limitation next to the observation it qualifies. Callers
// can only keep the complete, contiguous utterance. No join across turns.
const premise = /^(?:(?:仅仅?|单单?|只|光)?(?:凭(?:借)?|靠|看|依据|根据).{2,15}|从.{2,12}(?:来?看|出发)|(?:这|那|目前|现有|已有|当前|缺少|没有|还没有|缺乏).{0,10}(?:样本|资料|材料|线索|记录|数据|报告|调查|访谈|信息|实验|分析|案例|观察))$/u
const gap = /^(?:现有的?|目前|现在|眼下)?(?:依然|还是|仍然?|还)?(?:证据(?:不足|不充分|不够充分|还不够)|没有足够的证据|缺乏证据|缺少关键证据|证据链不完整|依据不足)$/u
const limit = /^(?:我们?|大家)?(?:还|仍然?|依然|也|并|暂时|恐怕){0,2}(?:(?:无法|不能|难以|不足以|没法|不够)(?:得出|判断|证明|解释|断定|确定|作出|说明|推断|下|支持|代表).{0,9}|(?:得不出|下不了|做不出|看不出|说不清|说明不了|证明不了).{0,9}|(?:理由|信息|样本|材料|线索|数据|依据|支撑|论据|条件|说服力)(?:还|并|也|仍然?)?(?:不足|不充分|不够充分|不完整|不全面|不够|太少|有限))$/u
const effort = /^(?:(?:我|你|他|她|它|大家)们?)?(?:怎么|无论如何|怎样)(?:也|都)(?:[\p{Script=Han}]{1,2}(?:不|没)|不|没)[\p{Script=Han}]{1,7}$/u
const quantity = /^(?:一共|总共|最后|结果|实际|现场|一共才|只)?(?:来了|到了|参加了|到场了?|报名了?|收到|收到了|动员了|邀请了|吸引了)(?:近|约|大约|差不多|超过|不到)?[一二两三四五六七八九十百千万零几\d]{1,5}多?(?:人|位|个|名|份|封|张|家|所|组)[\p{Script=Han}]{0,5}$/u

// The same reading is used by the illustrator. A meaningful phrase
// in a quoted example or in a question is not an assertion of a gap.
export function limitedEvidence(before, after) {
  return premise.test(before) && gap.test(after) &&
    !/[“”「」『』《》'":：；;。？！?!，,]|假设|可能|也许|设想|引用|声称|原话|传闻|听说|据说|如果|以为|否认|反对|只是说|并非|未必|并不|不是|不能|不应|没法|避免|不要|别看|一旦|万一/u.test(before)
}

export function observedOutcome(before, after) {
  return (premise.test(before) && (gap.test(after) || limit.test(after))) ||
    effort.test(after) ||
    (/(?:举办|组织|举办了|组织了|开了|办|召开|招募|开办|成立|开设|发出|发布|筹办|发起|开张|开幕|开场|开学|聚会|报名|活动|比赛|典礼|招新|招标|征集|见面会|讲座)/u.test(before) &&
      quantity.test(after))
}

// Keep the denial and what it denies under one mark. Restrict this to
// complete, short predicates. A longer or conditional judgement stays
// fully readable without emphasizing an isolated noun like “结论”.
export function outcomeAccent(text) {
  if (!text || text.length > 36 || !/^[\p{Script=Han}]+[，,][\p{Script=Han}]+$/u.test(text)) return
  const [before, after] = text.split(/[，,]/u)
  if (limitedEvidence(before, after) && after.length <= 6)
    return { start: text.length - after.length, accent: after }
  if (!premise.test(before) || !limit.test(after) ||
      /是否|假如|假设|可以|能否|一旦|说|不见得|也许|或许|不一定|大概|万一|如果|可能|未必|并非|不应|不要|不能不/u.test(text)) return
  const accent = after.replace(/^(?:我们?|大家)/u,'')
  if (accent.length > 6 || !/(?:结论|判断|确定|证明|解释|断定|说明|结果|支持|不足|充分|不够|有限|太少|完整|全面)$/u.test(accent)) return
  return { start: text.length - accent.length, accent }
}
