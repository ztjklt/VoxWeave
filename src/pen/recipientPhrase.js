// Parse the four orders with the same bounded recipient and object.
// The caller must still prove the actor and the exact public clause.
export function transferParser(noun) {
  const to = '(?<to>\\p{Script=Han}{1,7}?)'
  const item = '(?<item>'+noun.source+')'
  const pass = '(?<verb>[递交送还])'
  const orders = [
    '把'+item+pass+'给了?'+to,
    pass+'给了?'+to+item,
    '给'+to+pass+'了?'+item,
    pass+'了?'+item+'给了?'+to,
  ].map(body=>new RegExp(body+'$','u'))
  return (text,person) => {
    if (!text.includes('给') || !/[递交送还]/u.test(text)) return
    const clause=text.replace(/[。！.!]$/u,'')
    for (const pattern of orders) {
      const m=pattern.exec(clause)
      if (m && person(m.groups.to)) return {word:m[0],...m.groups}
    }
  }
}

const items = [
  ['waterHandoff',/(?:[这那]一?|一)?杯水/u,/^递$/u],
  ['petalOffer',/(?:[这那]一?|一)?束鲜?花/u,/^[递送]$/u],
  ['wrenchHandover',/(?:(?:[这那]一?|一)?把)?扳手/u,/^[递交]$/u],
  ['keyLoopPass',/(?:(?:[这那]一?|一)?[把串])?(?:房?门|车)?钥匙/u,/^[递交还]$/u],
].map(([id,noun,verb])=>[id,transferParser(noun),verb])
const gesture = [
  ['helloSleeve',/(?:向|跟|冲|朝|对)(\p{Script=Han}{1,7}?)(?:挥(?:了挥|挥)?|招(?:了招|招)?)手(?:打招呼)?$/u],
  ['portraitFavor',/[帮给](\p{Script=Han}{1,7}?)拍了?(?:一?张)?照$/u],
  ['liftReceiver',/给(\p{Script=Han}{1,7}?)打了(?:一?[个通])?电话$/u],
]
export function interactionPhrase(text,person) {
  for (const [id,parse,verb] of items) {
    const transfer=parse(text,person)
    if (transfer && verb.test(transfer.verb)) return {id,...transfer}
  }
  const line=text.replace(/[。！.!]$/u,'')
  for (const [id,pattern] of gesture) {
    const m=pattern.exec(line)
    if (m && person(m[1])) return {id,word:m[0],to:m[1]}
  }
}
