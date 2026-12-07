// gallery.js
// 分包页面：成长图鉴（展示宠物各成长阶段与形象）
var store = require('../../../utils/pet-store.js')

var STAGE_NAMES = ['幼崽', '小可爱', '小少年', '大孩子', '成年萌宠', '传说萌宠']
var STAGE_DESC = [
  '刚刚来到小屋，什么都还不会，软软的',
  '学会蹦蹦跳跳，最爱跟着你转',
  '调皮劲儿上来了，一天到晚闹腾',
  '懂事了不少，会自己找东西玩',
  '毛发光泽，照顾得非常好',
  '传说中的萌宠，稀有度拉满'
]
var DAY = 24 * 60 * 60 * 1000

Page({
  data: {
    stages: [],
    petImage: '',
    petName: '',
    currentStage: 1,
    unlocked: 1,
    totalGrowth: 0
  },

  onLoad: function () {
    this.refresh()
  },

  onShow: function () {
    this.refresh()
  },

  refresh: function () {
    var pet = store.getPet()
    if (!pet) {
      this.setData({ petImage: '', petName: '', stages: [], currentStage: 1, unlocked: 1, totalGrowth: 0 })
      return
    }
    var type = store.typeInfo(pet.type)
    var stages = []
    for (var i = 0; i < STAGE_NAMES.length; i++) {
      var need = i * 100
      stages.push({
        key: 'stage' + (i + 1),
        index: i + 1,
        name: STAGE_NAMES[i],
        desc: STAGE_DESC[i],
        need: need,
        unlocked: pet.growth >= need,
        current: pet.stage === i + 1,
        size: Math.min(220, 110 + i * 22)
      })
    }
    this.setData({
      petImage: type.image,
      petName: pet.name,
      stages: stages,
      currentStage: pet.stage,
      unlocked: Math.min(STAGE_NAMES.length, Math.floor(pet.growth / 100) + 1),
      totalGrowth: pet.growth
    })
  }
})
