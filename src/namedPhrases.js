// Supplement segmentation with names explicitly identified in the material.
// Don't infer product names from arbitrary noun phrases or whole sentences.
const introductions = [
  /(?:名称(?:为|是)|名字(?:叫|是)|命名为|名为|叫做?|简称(?:为)?|(?:项目|产品|软件|系统|平台|品牌|团队)是)\s*[「“『《"]?([\p{Script=Han}]{2,10}?)(?=[」”』》"的，。、；：！？\s]|$)/gu,
  /(?:产品|平台|软件|工具|服务|品牌|模型|系统|应用)(?:，|,|、)?\s*(?:比如|例如|包括|如)\s*([\p{Script=Han}]{2,10})(?=[，。、；：！？\s]|$)/gu,
  /(?:使用|采用|选用|接入|调用|集成)(?:了|的是)?([\p{Script=Han}]{2,10})的[\p{Script=Han}]{0,8}(?:服务|接口|工具|模型|平台|引擎|技术)/gu,
]
const phrase =
  /^(?:我们|这个|那个|一个|一种|大家|所有|用户|每个|自己|今天|主要|不是|需要|已经|可以|能够|什么|怎么|这里|为了|因为|使用|采用|支持|用于|进行|在|的|了|是|有|不|把|去|将|做|看|让)|(?:一个|时候|什么|这样|那样|的是|的|了|吗|吧|呢|然后|我们|大家|可以|已经)$/u

export function namedPhrases(text) {
  const found = new Set()
  for (const rule of introductions) {
    for (const [, name] of text.matchAll(rule)) {
      if (!phrase.test(name) && !name.includes('的')) found.add(name)
    }
  }
  return found
}
