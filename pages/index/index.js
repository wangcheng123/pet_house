// index.js
var store = require('../../utils/pet-store.js')
var petAudio = require('../../utils/pet-audio.js')

var STAGE_NAMES = ['幼崽', '小可爱', '小少年', '大孩子', '成年萌宠', '传说萌宠']
var DAY = 24 * 60 * 60 * 1000

// 本地图标资源（不依赖系统 emoji 字体，避免部分设备/编辑器显示成方框）
var ICON = {
  paw: '/assets/icons/paw.png',
  happy: '/assets/icons/happy.png',
  sad: '/assets/icons/face-sad.png',
  pain: '/assets/icons/face-pain.png',
  food: '/assets/icons/food.png',
  clean: '/assets/icons/clean.png',
  med: '/assets/icons/med.png',
  ball: '/assets/icons/ball.png',
  bag: '/assets/icons/bag.png',
  seed: '/assets/icons/seed.png',
  star: '/assets/icons/star.png',
  heart: '/assets/icons/heart.png',
  party: '/assets/icons/party.png',
  soap: '/assets/icons/soap.png',
  bubble: '/assets/icons/bubble.png',
  thought: '/assets/icons/thought.png',
  poop: '/assets/icons/poop.png',
  run: '/assets/icons/run.png',
  pill: '/assets/icons/pill.png'
}

var ANIM = {
  create: { cls: 'anim-wag', icon: ICON.party, text: '诞生啦' },
  feed: { cls: 'anim-wag', icon: ICON.food, text: '撒娇～' },
  bath: { cls: 'anim-shake', icon: ICON.soap, text: '洗香香' },
  medicine: { cls: 'anim-pulse', icon: ICON.med, text: '乖乖吃药' },
  play: { cls: 'anim-spin', icon: ICON.ball, text: '转圈圈' },
  travel: { cls: 'anim-jump', icon: ICON.bag, text: '出发啦' }
}

function formatTime(time) {
  var date = new Date(time)
  var month = date.getMonth() + 1
  var day = date.getDate()
  var hour = date.getHours()
  var minute = date.getMinutes()
  return (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day + ' ' +
    (hour < 10 ? '0' : '') + hour + ':' + (minute < 10 ? '0' : '') + minute
}

Page({
  data: {
    types: [
      { key: 'cat', name: '猫咪', desc: '软乎乎的小橘猫', image: '/assets/pets/cat.png' },
      { key: 'dog', name: '小狗', desc: '爱摇尾巴的小奶狗', image: '/assets/pets/dog.png' },
      { key: 'rabbit', name: '兔子', desc: '害羞的小粉兔', image: '/assets/pets/rabbit.png' }
    ],
    icon: ICON,
    newName: '',
    newType: 'cat',
    pet: null,
    moodIcon: '',
    moodText: '',
    stageName: '',
    stats: [],
    warnings: [],
    logs: [],
    growthProgress: 0,
    travelMinutes: 0,
    photoStyle: '',
    showMedicine: false,
    emotionIcon: '',
    stateAnimClass: '',
    stateChips: [],
    showDirt: false,
    showHunger: false,
    playCooldown: 0,
    playRemaining: 3,
    playEffect: false,
    playGif: false,
    showSickGif: false,
    animClass: '',
    animIcon: '',
    animText: ''
  },

  onLoad: function () {
    this.refresh()
  },

  onShow: function () {
    this.refresh()
    this.clearTimer()
    this.timer = setInterval(() => this.refresh(), 30000)
  },

  onHide: function () {
    this.clearTimer()
  },

  onUnload: function () {
    this.clearTimer()
    petAudio.destroy()
  },

  clearTimer: function () {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    if (this.animTimer) {
      clearTimeout(this.animTimer)
      this.animTimer = null
    }
    if (this.animStartTimer) {
      clearTimeout(this.animStartTimer)
      this.animStartTimer = null
    }
    if (this.playEffectTimer) {
      clearTimeout(this.playEffectTimer)
      this.playEffectTimer = null
    }
  },

  playAnim: function (config) {
    var that = this
    if (this.animTimer) clearTimeout(this.animTimer)
    if (this.animStartTimer) clearTimeout(this.animStartTimer)
    this.setData({ animClass: '', animIcon: '', animText: '' })
    this.animStartTimer = setTimeout(function () {
      that.setData({ animClass: config.cls, animIcon: config.icon, animText: config.text })
      that.animTimer = setTimeout(function () {
        that.setData({ animClass: '', animIcon: '', animText: '' })
      }, 1000)
    }, 20)
  },

  showPlayEffect: function () {
    var that = this
    if (this.playEffectTimer) clearTimeout(this.playEffectTimer)
    this.setData({ playEffect: false, playGif: false })
    setTimeout(function () {
      that.setData({ playEffect: true, playGif: true })
      that.playEffectTimer = setTimeout(function () {
        that.setData({ playEffect: false, playGif: false })
      }, 1200)
    }, 20)
  },

  refresh: function () {
    var pet = store.getPet()
    if (!pet) {
      this.setData({
        pet: null, logs: [], warnings: [], showMedicine: false,
        emotionIcon: '', stateAnimClass: '', stateChips: [],
        showDirt: false, showHunger: false, playCooldown: 0, playRemaining: 3,
        playGif: false, showSickGif: false, moodIcon: '', moodText: ''
      })
      return
    }

    var now = Date.now()
    var type = store.typeInfo(pet.type)
    var viewPet = Object.assign({}, pet, {
      image: type.image,
      typeName: type.name,
      playGifSrc: '/assets/gifs/' + pet.type + '-play.gif',
      sickGifSrc: '/assets/gifs/' + pet.type + '-sick.gif',
      days: Math.max(1, Math.floor((now - pet.createdAt) / DAY) + 1)
    })

    var condition = pet.condition || 'healthy'
    var stats = [
      { label: '饥饿', value: pet.hunger, icon: ICON.food, low: pet.hunger < 50 },
      { label: '干净', value: pet.clean, icon: ICON.clean, low: pet.clean < 50 },
      { label: '健康', value: pet.health, icon: ICON.med, low: pet.health < 50 },
      { label: '成长', value: pet.growth % 100, icon: ICON.seed, low: false }
    ]
    for (var i = 0; i < stats.length; i++) {
      stats[i].bar = 'width:' + stats[i].value + '%;'
    }

    var warnings = []
    if (condition === 'major') {
      warnings.push('大病了！快吃药，再投喂/洗澡')
    } else if (condition === 'minor') {
      if (pet.hunger < 50) warnings.push('有点小病，快投喂')
      if (pet.clean < 50) warnings.push('有点小病，快洗澡')
      if (pet.health < 50) warnings.push('健康偏低，照顾好它才会慢慢恢复')
    }

    var moodIcon = ICON.happy
    var moodText = '开心陪伴中'
    var emotionIcon = ''
    if (pet.traveling) {
      moodIcon = ICON.bag
      moodText = '出门旅行中'
    } else if (condition === 'major') {
      moodIcon = ICON.pain
      moodText = '大病中'
      emotionIcon = ICON.pain
    } else if (condition === 'minor') {
      moodIcon = ICON.sad
      moodText = '有点小病'
      emotionIcon = ICON.sad
    }

    var stateChips = []
    if (condition !== 'healthy' && !pet.traveling) {
      if (pet.hunger < 50) stateChips.push({ icon: ICON.food, text: '饿肚子' })
      if (pet.clean < 50) stateChips.push({ icon: ICON.bubble, text: '脏兮兮' })
      if (pet.health < 50) stateChips.push({ icon: ICON.med, text: '没精神' })
      if (condition === 'major') stateChips.push({ icon: ICON.pill, text: '需要吃药' })
    }
    var stateAnimClass = condition === 'major' ? 'state-major' : (condition === 'minor' ? 'state-minor' : '')
    var stageIndex = Math.min(pet.stage - 1, STAGE_NAMES.length - 1)
    var size = Math.min(300, 220 + (pet.stage - 1) * 16)

    this.setData({
      pet: viewPet,
      moodIcon: moodIcon,
      moodText: moodText,
      stageName: STAGE_NAMES[stageIndex],
      stats: stats,
      warnings: warnings,
      growthProgress: pet.growth % 100,
      travelMinutes: store.remainingMinutes(pet),
      showMedicine: condition === 'major',
      emotionIcon: emotionIcon,
      stateAnimClass: stateAnimClass,
      stateChips: stateChips,
      showDirt: condition !== 'healthy' && !pet.traveling && pet.clean < 50,
      showHunger: condition !== 'healthy' && !pet.traveling && pet.hunger < 50,
      showSickGif: condition !== 'healthy' && !pet.traveling,
      playCooldown: store.playCooldownMinutes(pet),
      playRemaining: store.playRemaining(pet),
      logs: pet.logs.slice(0, 6).map(function (item, index) {
        return { id: item.time + '_' + index, text: item.text, timeText: formatTime(item.time) }
      }),
      photoStyle: 'width:' + size + 'rpx;height:' + size + 'rpx;'
    })
  },

  onNameInput: function (event) {
    this.setData({ newName: event.detail.value })
  },

  onTypeTap: function (event) {
    this.setData({ newType: event.currentTarget.dataset.type })
  },

  onCreate: function () {
    var name = (this.data.newName || '').trim()
    if (!name) {
      wx.showToast({ title: '先给萌宠起个名字吧', icon: 'none' })
      return
    }
    store.create(name, this.data.newType)
    wx.showToast({ title: '萌宠诞生啦！', icon: 'success' })
    // 用新建的类型播放对应招呼语音
    petAudio.playHello(this.data.newType)
    this.playAnim(ANIM.create)
    this.refresh()
  },

  handleAction: function (event) {
    var action = event.currentTarget.dataset.action
    var result = action === 'travel' ? store.startTravel() : store.applyAction(action)
    wx.showToast({ title: result.message, icon: 'none', duration: 1800 })
    if (result.ok && ANIM[action]) this.playAnim(ANIM[action])
    if (result.ok && action === 'play') this.showPlayEffect()
    this.refresh()
  },

  onPlayVoice: function () {
    var pet = this.data.pet
    if (!pet) return
    petAudio.playHello(pet.type)
    this.playAnim(ANIM.feed)
  },

  onGoGallery: function () {
    wx.navigateTo({ url: '/pkgGallery/pages/gallery/gallery' })
  },

  onGoGuide: function () {
    wx.navigateTo({ url: '/pkgGallery/pages/guide/guide' })
  },

  onReset: function () {
    var that = this
    wx.showModal({
      title: '重新领养',
      content: '会清空当前萌宠和所有记录，确定吗？',
      confirmColor: '#F08080',
      success: function (res) {
        if (res.confirm) {
          store.reset()
          that.setData({ newName: '', newType: 'cat', animClass: '', animIcon: '', animText: '' })
          that.refresh()
        }
      }
    })
  }
})
