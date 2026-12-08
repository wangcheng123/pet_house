// gallery.js
// 分包页面：成长图鉴（展示宠物各成长阶段与形象）
var store = require('../../../utils/pet-store.js')

// 每 100 成长升 1 级；每 10 级换一个阶段形象
var STAGE_NAMES = ['幼崽', '小可爱', '成年萌宠', '传说萌宠', '星光萌宠', '月亮萌宠', '太阳萌宠', '星辰萌宠']
var STAGE_DESC = [
  '刚刚来到小屋，什么都还不会，软软的',
  '背上小书包，开始跟着你学本领',
  '长成大人的模样，毛发光泽，最可靠',
  '传说中的萌宠，稀有度拉满',
  '身上泛起淡淡的星光，偷偷在发光',
  '像月亮一样温柔，夜里最安静',
  '浑身暖洋洋，走到哪里都亮堂堂',
  '陪伴到最后的星辰模样，身边还会多一颗蛋'
]
var STAGE_STEP = 10

/** 等级 → 阶段下标（1-9 级幼崽，10-19 级小可爱，20-29 级成年萌宠，依次每 10 级一档） */
function stageIndexOf(stage) {
  var index = Math.floor(Math.max(1, stage) / STAGE_STEP)
  return Math.min(index, STAGE_NAMES.length - 1)
}

/** 等级 → 宠物形象：10 级背书包，20 级成年，之后沿用成年形象 */
function petImageOf(type, stage) {
  if (stage >= 20) return '/assets/pets/adult_' + type + '.png'
  if (stage >= 10) return '/assets/pets/school_' + type + '.png'
  return '/assets/pets/' + type + '.png'
}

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
    var current = stageIndexOf(pet.stage)
    var stages = []
    for (var i = 0; i < STAGE_NAMES.length; i++) {
      var startLevel = i === 0 ? 1 : i * STAGE_STEP
      // 进入该阶段需要的成长值（等级 1 时成长 0）
      var need = (startLevel - 1) * 100
      stages.push({
        key: 'stage' + (i + 1),
        index: i + 1,
        name: STAGE_NAMES[i],
        desc: STAGE_DESC[i],
        level: startLevel,
        image: petImageOf(pet.type, startLevel),
        need: need,
        unlocked: pet.growth >= need,
        current: current === i,
        size: Math.min(220, 110 + i * 14)
      })
    }
    this.setData({
      petImage: petImageOf(pet.type, pet.stage),
      petName: pet.name,
      stages: stages,
      currentStage: pet.stage,
      unlocked: current + 1,
      totalGrowth: pet.growth
    })
  }
})
