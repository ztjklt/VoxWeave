import { pageAction } from './sceneAction.js'

// A room can be the subject of a visit or simply the setting. Test the
// same occurrence in the visible sentence and its source. Never return
// another object's name from the source as a drawing instruction.
const room = /(?:教室|会议室|展[览示]?厅|菜园|菜地|菜圃|蔬菜园|候机[厅室区]|食堂|宿舍|寝室|浴室|洗浴间|洗澡间|阳台|操场|田径场|田径运动场|水族馆|海洋馆|水族馆海底隧道|客厅|起居室)$/u
const online = /(?:云端|网络|线上|虚拟|模拟|数字|在线|云上|远程|软件|视频|网页)(?:的|里的|上的|里)?$/u
const noun = /^(?:的)?(?:[管运]理|运营|预约|预订|预定|订位|预留|使用权|入住率|预订率|改造费|面积|编号|号码|密码|门禁|系统|服务|制度|条例|平台|入口页|按钮|软件|图标|功能|账号|模式|权限|应用|小程序|管理员|钥匙|房卡|饭卡|餐卡|刷卡|保洁员|维修费|租金|租赁|收费|开放时间|使用时间|值班表|排班表|名额|分配方案|排课|名单)/u
const event = /^(?:里面?|内|上|旁边|门口|外面?)?(?:[，,])?(?:正在|刚刚?|也|还|已经|先|又|刚才|就)?(?:讨论|商量|研究|决定|介绍|分析|开发|讲解|核对|演示|询问|录制|调试|测试|试用|安装|装上|架好|架起|修好|搬来|支起|举起|摆上|放着|摆着|装着|敲响|拿出|拿来|拿起|拆开|换了|打开|拧开|使用|调节|拉开|画了|写了|看见|发现|听见|收到|操作|搭建|用[一这那])/u
export const roomWord = word => !!word && room.test(word)
export const roomActivity = (word,text) => roomWord(word) && pageAction(word,text)

export function placeInBackground(left,word,right) {
  if (word === '家门口' && /^\s*(?:有(?:了|[一两三四几]?[个块棵排只辆座家间张盏台盆])|放着|摆着|挂着|种着|停着)/u.test(right)) return true
  if (!roomWord(word)) return false
  const head = left.replace(/[ \t]+$/u,'')
  const tail = right.replace(/^[ \t]+/u,'')
  if (online.test(head) || noun.test(tail)) return true
  // A complete activity can keep the place as the anchor of a book
  // spread. Its paint must still come from the validated predicate.
  if (pageAction(word, left + word + right)) return false
  if (/(?:正在|就在|[在到]|进入|走进|走到|回到|来到)$/u.test(head) && event.test(tail)) return true
  if (/^(?:里|上|内|附近|门口|旁边|外面?)(?:的|有(?:了|一[辆把盏只台本块张棵支个]|两|三)|放着|装着|摆着|挂着|站着)/u.test(tail)) return true
  return /^(?:内|门口|里|上)的?[^，,。！？]{1,8}(?:被|正在|开始)/u.test(tail)
}
