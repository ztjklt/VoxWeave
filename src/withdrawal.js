// A standalone instruction to retract speech. References to a withdrawal in
// ordinary discussion must not start a new excerpt group or suppress a row.
export const explicitRemoval =
  /^(?:我|我们|请|刚才我)?(?:撤回|收回|删掉|取消展示)(?:刚才|刚刚|上一|之前|前面|这)(?:的|说的|那|一|个|条|段|句|点|项|发言|说法|内容|数据|记录|话|提议|意见|数字|全部)*[。！!，,\s]*$/u
