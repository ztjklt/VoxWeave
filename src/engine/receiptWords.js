import { readAmount } from './spokenValues.js'

export const receipt = /(?:信用卡|消费|交易|电子|(?<!核|校|比|针|应|面)对)?[账帐]单|(?:购物|超市)?小票|收据|发票/u

export function countValue(word) {
  const amount = readAmount(word + '笔', true)
  if (amount && !amount.prefix && amount.unit === '笔') return Number(amount.value)
}

// No named target before or after the verb. A mailbox, contact list, chat
// history or other record type must not silently refer to a prior receipt.
export const lookupInRecords =
  /^(?:我(?:们)?|咱们)?(?:在|从)(?:以往|往日|历史|之前|过去|先前)(?:的)?(?:记录|流水)(?:里面?|中|内)(?:还(?:是)?|也|都|一直|仍然)?[查搜找]不到[。.!]?$/u

// A count of actual payments is an independent introduction to an item
// list. Never use a bare amount, line number, vague “找到了” or a count
// of non-financial records to start or resume one.
const itemBatch =
  /^(?:我(?:们)?|咱们)?(?:终于|后来|随后|最后|一共|共|现在|刚才|已经|又)?(?:核实|找出|找到|搜到|查到|查出|核对出|翻出来|确认)(?:了)?(?:一共|共)?([一二两三四五六七八九十百0-9]{1,3})笔(交易|支付|开支|支出|付款|消费)(?:明细|记录)?[。.!]?$/u

export function paymentBatch(text) {
  const match = text.match(itemBatch)
  if (!match) return
  const count = countValue(match[1])
  if (Number.isSafeInteger(count) && count > 0) return { count, label: match[2], words: match[0].replace(/[。.!]$/u, '') }
}

export function inspectingBill(phrase) {
  const bill = phrase.match(receipt)
  if (!bill || !/^(?:的?明细)?[。.!]?$/u.test(phrase.slice(bill.index + bill[0].length))) return false
  const proper = /^(?:请|我(?:们)?|咱们|来|一起|先|再|逐笔|仔细|正在){0,6}(?:核对|检查|核查|查看)(?:一下)?(?:这|那|刚才的)?(?:一?[张份])?$/u
    .test(phrase.slice(0, bill.index))
  if (proper) return bill[0]
}
