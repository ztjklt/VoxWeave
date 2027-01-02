// A handled object does not imply the action. The shared parser still
// requires the actor, a complete predicate and a matching final clause.
export const closeUpWords = /揉面|黄瓜|苹果|裱花|奶油|粽|钉|锯|灯泡|纽扣|扣子|围巾|咖啡豆|装订|线装书|缝书/u
export const closeUpForms = [
  ['doughHeel','single', /(?:手工|用(?:双)?手)?揉(?:了|着|好|好了|完了)?(?:[一那这]块)?面团?/u],
  ['cucumberRounds','single', /(?:用(?:菜|厨)刀)?切(?:了|着|好|好了|完了)?(?:[一那这]根)?黄瓜片?/u,
    /把(?:[一那这]根)?黄瓜切(?:成了?|好)(?:薄片|片)/u],
  ['applePeelCurl','single', /(?:用(?:水果)?刀)?削(?:了|着|好|好了)?(?:[一那这]个)?苹果皮?/u,
    /给(?:[一那这]个)?苹果削(?:了|着|好)?皮/u],
  ['creamRosette','single', /(?:给|在)(?:[一那这]个)?蛋糕上?(?:裱花|挤(?:上|了|好)?奶油)/u,
    /用裱花袋挤(?:出|了)?奶油/u],
  ['zongziLeafCup','single', /(?:用粽叶)?包(?:了|着|好|好了|起了)?(?:[一几]个)?(?:红枣|糯米)?粽子?/u],
  ['nailFirstTap','single', /(?:用(?:铁)?锤子?)?(?:往木板上|在木板上)?(?:钉|敲)(?:了|入|进|下|好|上)?(?:一[枚个根颗])?钉子/u],
  ['sawKerf','single', /(?:用(?:手锯|锯子))?锯(?:开|下|断|着|好)?了?(?:[一那这]块)?木(?:板|头)/u],
  ['socketTurn','single', /(?:换|更换|拧|安装)(?:了|好|上|下|上了|好了)?(?:[一那这]个)?灯泡/u],
  ['buttonBackstitch','single', /(?:给衣服)?(?:缝|缝补|钉)(?:上了?|着|好了?|了)?(?:[一那这]颗)?(?:纽扣|扣子)/u],
  ['scarfOnNeedles','single', /(?:用棒针)?(?:编织|织)(?:了|着|好|好了|起了)?(?:[一那这]条)?(?:毛线)?围巾/u],
  ['coffeeCrank','single', /(?:手摇|手动|用手摇磨豆机)?(?:研磨|磨)(?:了|着|好|好了)?(?:一把|一勺)?咖啡豆/u],
  ['threadBoundVolume','single', /(?:用线(?:装订(?:了|好)?书页|缝书)|手工装订线装书)/u],
]
