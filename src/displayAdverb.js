// In Chinese the last character in 分别 / 特别 / 类别 can look like the
// beginning of 别展示. Only recognise the non-command reading when the
// left context actually supports it. Never join across a pause. A second
// 别展示 in the same sentence is evaluated independently.
const boundary = /[，,、。！!？?；;：:“「『(（]$/u
const modifier =
  /(?:请(?:您|你们?)?|能|要|需|可|会|将|应|各自|各位|可以|依次|依然|继续|同样|重新|允许|同时|单独|分别|希望|必须|准备|选择|稍后|都|再|先|还|才|来|也|只|是|正|并|后|前|里|中|上|下|处|边|时|今天|现在|这次|这回|目前|随后|接着|这里|以下|本次)$/u
const group =
  /(?:[你我他她它]们?|学生|同学|同事|家长|老师|孩子|双方|二者|两人|大家|作品|页面|菜单|栏目|节目|图表|材料|数据|图片|画面|项目|内容|例子|方案|按钮|列表|窗口|对象|选手|讲者|嘉宾|各方|小组|组|队|端|方|人|图|页|段|位|台|列|窗|种|件)$/u
const byCategory = /(?:按(?:照)?.{0,5}|不同的?|同一|这个|每个|各种|那个|按各|每|各|该|各个)$/u

function adverb(left, last) {
  if (!left || boundary.test(left)) return true
  if (last === '类') return byCategory.test(left)
  return modifier.test(left) || group.test(left)
}

// For vetoes only. Keep the same folded length so that other vetoes
// still align with the unmodified names in presentationMatch.
// Keep noun endings such as 成分 or 部分 private if the scope is unclear.
export function displayContext(text) {
  return text.replace(/([分特类])别(?=展示)/gu, (match, last, i) =>
    adverb(text.slice(Math.max(0, i - 9), i), last) ? last + '项' : match)
}
