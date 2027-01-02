// A container is a visible subject of its own. Qualify the *occurrence*,
// not the entire sentence. A second, independent mention is still eligible.
const carried = /(?:相机|摄像机|照相机|手机|耳机|提琴|吉他|乐器|键盘|电脑|平板|显示器|投影仪|对讲机|录音笔|计算器|保温杯|水杯|镜头|话筒|麦克风|眼镜|望远镜|手表|手环|单反|鼠标|音箱|游戏机|无人机)$/u
const fitted = /^(?:的)?(?:(?:防水|便携|硬壳|软壳|旅行|随身|携带|原装|替换|收纳|保护|包装|防尘|防摔|防护|专用|备用|外|内胆|硅胶|运输|皮|镜头|充电){0,3}(?:[盒袋箱壳罩]|套(?!在|住|上|着|进|到|了)|包(?!括|装|裹|围|含|好|住|邮|修|退|换|给|在|着|了))|保护膜|背带|支架|挂绳|充电器|电源线|数据线|清洁布|贴膜|防摔膜)/u

export const accessoryFollow = (word, next) =>
  !!word && !!next && ((carried.test(word) && fitted.test(next)) ||
    (/(?:电脑|笔记本|主机|台式机|服务器|工作站)$/u.test(word) && /^的?(?:内存条|内存模组|内存模块)/u.test(next)) ||
    (word === '笔记' && /^本(?:电脑)?的?(?:内存条|内存模组|内存模块)/u.test(next)))

// 包 and 盖 can start a verb. A match across that boundary must not
// suppress the noun on the left (电脑包邮) or create an invented accessory.
export function splitAccessory(left, word, right) {
  if (/(?:吉[他它]|琴|相机|单反|照相机|电脑|笔电|软|背)包$/u.test(word)) {
    return /^(?:括|含|邮|装|裹|修|退|换|围|起(?:来|了)|好(?:了|再)|住(?:了|的)|进|给)/u.test(right) ||
      /(?:把|将)(?:[那这每一]?[部台把架支只])?$/u.test(left) && /^(?:在|上|成|得|到|起来|上了)/u.test(right)
  }
  if (word.endsWith('镜头盖')) return /^(?:住|紧|好|起来|上(?:去|来|了|一|那|这|防|保|盖|[。！!，,]|$))/u.test(right)
  if (word==='表带') return /(?:代|图|报|钟|名|列|水|电|课程|时间|统计|日程|登记|申请|参数)$/u.test(left) ||
    /^(?:来|动|走|领|去|队|着|上了|给)/u.test(right)
  return false
}
