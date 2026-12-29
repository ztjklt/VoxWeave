// A standalone instruction to retract speech. References to a withdrawal in
// ordinary discussion must not start a new excerpt group or suppress a row.
const verbFirst =
  /(?:我|我们|请|刚才我)?(?:撤回|收回|删掉|取消展示)(?:刚才|刚刚|上一|之前|前面|这)(?:的|说的|那|一|个|条|段|句|点|项|发言|说法|内容|数据|记录|话|提议|意见|数字|全部)*/u
// Topic-first speech still needs an unambiguous reference to an utterance,
// an explicit first person or request, and no surrounding question or quote.
const speechFirst =
  /(?:(?:刚才|刚刚|之前|前面)(?:我(?:们)?)?(?:讲的|说的|的)?[这那]?|[上这那])一?(?:句话?|段(?:话|内容|发言)?|条(?:发言|记录|提议|意见)?|[个项]?(?:数字|数据|提议|意见|发言|记录|说法|内容))[\s，,]*(?:我(?:们)?|请)(?:撤回|收回|删掉|取消展示)了?/u
export const explicitRemoval = new RegExp(
  '^(?:' + verbFirst.source + '|' + speechFirst.source + ')[。！!，,\\s]*$', 'u',
)
