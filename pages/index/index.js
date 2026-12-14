// index.js
var store = require('../../utils/pet-store.js')
var petAudio = require('../../utils/pet-audio.js')

// 每 100 成长升 1 级；每 10 级换一个阶段形象（阶段名与等级段对应）
// 10 级背书包、20 级成年，之后每个阶段再升 10 级，70 级出现蛋
var STAGE_NAMES = ['幼崽', '小可爱', '成年萌宠', '传说萌宠', '星光萌宠', '月亮萌宠', '太阳萌宠', '星辰萌宠']
var STAGE_STEP = 10
var EGG_STAGE = 70
var DAY = 24 * 60 * 60 * 1000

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

/**
 * 舞台尺寸（单位 rpx），用来摆放病毒时预留边距。
 * 默认值来自样式：.pet-photo-wrap 宽 = 750 - 24×2（页面左右 padding）= 702rpx，
 * 高 = min-height 560rpx。onShow 会用真实测量结果覆盖这两个值。
 */
var STAGE_W = 702
var STAGE_H = 560

/**
 * 生病时四周的病毒：位置、大小、用哪一张都随机。
 * 只在「刚进入生病」时生成一次并保持不变，
 * 否则每 30 秒的 refresh 都会重排，病毒会突然跳来跳去。
 *
 * 摆位有两个硬性要求：
 * 1. 整只病毒必须完全落在舞台内 —— 舞台是 overflow:hidden，越界就会被裁掉；
 * 2. 高度严格按单帧图的宽高比换算，比例偏一点就会被拉伸变形。
 */
function randomGerms(stageW, stageH) {
  var W = stageW > 0 ? stageW : STAGE_W
  var H = stageH > 0 ? stageH : STAGE_H
  var MARGIN = 12      // 离舞台边缘的安全距离（rpx）
  var MIN_W = 96       // 病毒最小宽度（rpx）
  var MAX_W = 132      // 病毒最大宽度（rpx）
  var FRAME_COUNT = 16 // assets/germs/frames 下的病毒数量
  var FRAME_RATIO = 77 / 94  // 单帧图 94x77 的宽高比
  // 四个区域互不重叠：左上、右上、左下、右下
  var areas = [
    { x0: 0.04, x1: 0.30, y0: 0.10, y1: 0.42 },
    { x0: 0.62, x1: 0.88, y0: 0.14, y1: 0.46 },
    { x0: 0.06, x1: 0.32, y0: 0.54, y1: 0.80 },
    { x0: 0.60, x1: 0.86, y0: 0.50, y1: 0.76 }
  ]
  var list = []
  for (var i = 0; i < areas.length; i++) {
    var a = areas[i]
    var w = Math.round(MIN_W + Math.random() * (MAX_W - MIN_W))
    // 保留一位小数，让显示比例严格等于源图比例
    var h = Math.round(w * FRAME_RATIO * 10) / 10
    var x = Math.round((a.x0 + Math.random() * (a.x1 - a.x0)) * W)
    var y = Math.round((a.y0 + Math.random() * (a.y1 - a.y0)) * H)
    // 夹紧到舞台内，保证不会被 overflow:hidden 裁掉
    x = Math.max(MARGIN, Math.min(x, W - w - MARGIN))
    y = Math.max(MARGIN, Math.min(y, H - h - MARGIN))
    list.push({
      id: 'germ' + i,
      x: x,
      y: y,
      w: w,
      h: h,
      // 随机取一张病毒图（每张都是完整的一只，不会缺边）
      f: Math.floor(Math.random() * FRAME_COUNT),
      // 淡入淡出的相位随机：四只病毒的明暗错开，不会齐刷刷一起亮一起灭
      d: Math.round(Math.random() * 72) / 10
    })
  }
  return list
}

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
  travel: { cls: 'anim-jump', icon: ICON.bag, text: '出发啦' },
  // 摸头不再走这里：健康时用原地蹦两下动画 + 粒子（showPlayEffect）
  // 健康低于 50 时改成饥饿提示：头上冒星星，摸它会说饿
  hungry: { cls: 'anim-pulse', icon: ICON.food, text: '饿啦，投喂我～' },
  // 生病时摸它：不给「嘿嘿」这种开心气泡，换成求助
  sick: { cls: 'anim-pulse', icon: ICON.pain, text: '帮帮我…' },
  task: { cls: 'anim-jump', icon: ICON.star, text: '你真棒！' }
}

// 任务清单：后续增加任务选项时，往这里追加即可。
// action 对应 pet-store 里的动作，完成后播放 task 场景语音。
// 奖励类型对应的图标与文案
var REWARD_META = {
  feed: { icon: '/assets/icons/food.png', name: '投喂', desc: '投喂一次，饥饿 +25' },
  bath: { icon: '/assets/icons/soap.png', name: '洗澡', desc: '洗澡一次，干净 +25' }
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
    playEffect: false,
    playTalk: '',
    // 摸头气泡挂在宠物头顶：由宠物尺寸算出离舞台底部的距离
    talkBubbleBottom: 0,
    // 生病态：宠物周围出现扩散 + 浮动的病毒（取代原 sick.gif）
    sickMode: false,
    // 生病时四周的病毒（位置/大小/形态随机，静态不动画）
    germs: [],
    // 健康低于 50：宠物头上的 yunyun 星星光环（饥饿提示）
    showHungryHalo: false,
    // 70 级：宠物右下角出现一颗蛋
    showEgg: false,
    // 点蛋时的左右晃动状态
    eggShaking: false,
    // 80 级蛋孵化特效
    eggHatching: false,
    // 80 级蛋进入「待孵化」状态（发光晃动，等用户点击）
    eggReady: false,
    animClass: '',
    animIcon: '',
    animText: '',
    tapIcon: '',
    taskIcon: '',
    tasks: [],
    quota: { feed: 0, bath: 0 },
    // 小动物只保留 giftAnimals 一份：wxml 用的是它，
    // 再存一份 gifts 会让每次 setData 多传一遍同样的数组
    giftAnimals: [],
    // 当前点开投喂气泡的小动物 id（纯 UI 状态，不写进存档）
    activeFeedGiftId: '',
    // 健康归零后进入死亡态：界面灰暗、所有操作禁用
    dead: false,
    rule: {
      hunger: store.DAILY_HUNGER_COST,
      clean: store.DAILY_CLEAN_COST,
      growth: store.DAILY_GROWTH
    },
    showTaskPanel: false,
    newTaskName: '',
    newTaskReward: 'feed',
    showGuide: false
  },

  onShow: function () {
    // 首次进入由 onShow 负责刷新，onLoad 不再重复刷新一次
    this.refresh()
    this.clearTimer()
    this.timer = setInterval(() => this.refresh(), 30000)
    this.measureStage()
  },

  /**
   * 量一次舞台的真实尺寸：摆病毒必须知道边界在哪，
   * 超出舞台的部分会被 overflow:hidden 裁掉（病毒就显示不全了）。
   */
  measureStage: function () {
    var that = this
    if (!wx.createSelectorQuery) return
    try {
      wx.createSelectorQuery().in(this).select('.pet-photo-wrap').boundingClientRect(function (rect) {
        if (!rect || !rect.width || !rect.height) return
        var info = wx.getSystemInfoSync ? wx.getSystemInfoSync() : null
        var win = info && info.windowWidth
        if (!win) return
        // 换算成 rpx，和 wxss 里的 rpx 同一尺度
        that.stageW = Math.round(rect.width / win * 750)
        that.stageH = Math.round(rect.height / win * 750)
        // 之前还没生成过病毒的话，用真实尺寸重新摆一次（不会引起跳动）
        if (that.data.sickMode && (!that.data.germs || that.data.germs.length === 0)) {
          that.refresh()
        }
      }).exec()
    } catch (error) {
      // 量不到就用默认尺寸，摆位照样有边界保护
    }
  },

  onHide: function () {
    this.clearTimer()
    // 进入后台（打开相册等原生页面）时微信会中断音频，
    // 标记一下，返回后第一次播声音会自动重建音频上下文
    petAudio.markInterrupted()
  },

  onUnload: function () {
    // 卸载后 setData 会失败，这里跳过收尾的那次 setData
    this.clearTimer(true)
    this.unlockVoice()
    petAudio.destroy()
  },

  /**
   * 清理页面级定时器。所有 setTimeout/setInterval 都登记在实例字段上，
   * 否则回调闭包会一直持有页面实例，页面卸载后还会触发 setData。
   * @param {boolean} skipData 页面卸载时传 true：卸载后不能再 setData
   */
  clearTimer: function (skipData) {
    var that = this
    // 需要按 clearInterval 清理的字段
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    var timeoutKeys = [
      'animTimer', 'animStartTimer', 'playEffectTimer', 'playEffectStartTimer',
      'tapTimer', 'taskTimer', 'eggShakeTimer', 'voiceLockTimer',
      'hatchTimer', 'swipeResetTimer'
    ]
    for (var i = 0; i < timeoutKeys.length; i++) {
      var key = timeoutKeys[i]
      if (!that[key]) continue
      clearTimeout(that[key])
      that[key] = null
    }
    // 语音锁的定时器被清掉后锁也要一并释放，否则会一直点不动
    this.voiceLock = false
    if (skipData) return
    // 定时器被清理时同步收起摸头动效，避免气泡残留
    this.hidePlayEffect()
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

  /**
   * 摸头成功后的反馈动效：宠物「原地蹦两下」+ 粒子 + 语言气泡。
   * 语音由调用方播放，这里只管画面，2.2 秒后自动收起。
   * @param {string} line 气泡文案（空字符串则不显示气泡）
   */
  showPlayEffect: function (line) {
    var that = this
    // 连点时把上一轮的「起播」和「收起」两个定时器都撤掉，
    // 否则旧定时器没人清理，会和新一轮抢着收起动效
    if (this.playEffectTimer) clearTimeout(this.playEffectTimer)
    if (this.playEffectStartTimer) clearTimeout(this.playEffectStartTimer)
    // animClass 必须先清空再赋值，否则动画类名没变化，CSS 动画不会重新播放
    this.setData({ playEffect: false, animClass: '', playTalk: '' })

    this.playEffectStartTimer = setTimeout(function () {
      that.playEffectStartTimer = null
      that.setData({ playEffect: true, animClass: 'anim-happy', playTalk: line || '' })
      that.playEffectTimer = setTimeout(function () {
        that.playEffectTimer = null
        that.setData({ playEffect: false, animClass: '', playTalk: '' })
      }, 2200)
    }, 20)
  },

  /** 立刻收起摸头动效（语音结束时用，避免气泡比声音多留几秒） */
  hidePlayEffect: function () {
    if (this.playEffectTimer) {
      clearTimeout(this.playEffectTimer)
      this.playEffectTimer = null
    }
    if (this.playEffectStartTimer) {
      clearTimeout(this.playEffectStartTimer)
      this.playEffectStartTimer = null
    }
    if (this.data && (this.data.playTalk || this.data.animClass || this.data.playEffect)) {
      this.setData({ playEffect: false, animClass: '', playTalk: '' })
    }
  },

  refresh: function () {
    var pet = store.getPet()
    if (!pet) {
      this.setData({
        pet: null, logs: [], warnings: [], showMedicine: false,
        emotionIcon: '', stateAnimClass: '', stateChips: [],
        showDirt: false, showHunger: false,
        sickMode: false, germs: [], showHungryHalo: false, showEgg: false,
        eggShaking: false, eggHatching: false, eggReady: false,
        moodIcon: '', moodText: '', dead: false,
        giftAnimals: [], activeFeedGiftId: '',
        playTalk: '', talkBubbleBottom: 368, playEffect: false
      })
      return
    }

    var now = Date.now()
    var type = store.typeInfo(pet.type)
    var viewPet = Object.assign({}, pet, {
      // 10 级背书包、20 级成年，形象随等级变化
      image: petImageOf(pet.type, pet.stage),
      typeName: type.name,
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
    if (pet.dead) {
      warnings.push('健康归零，它已经离开了…只能重新领养')
    } else if (condition === 'major') {
      warnings.push('大病了！快吃药，再投喂/洗澡')
    } else if (condition === 'minor') {
      warnings.push('饿肚子啦！点它听它说，再做任务赚投喂次数')
    }

    var moodIcon = ICON.happy
    var moodText = '开心陪伴中'
    var emotionIcon = ''
    if (pet.dead) {
      moodIcon = ICON.sad
      moodText = '已经离开了'
    } else if (pet.traveling) {
      moodIcon = ICON.bag
      moodText = '出门旅行中'
    } else if (condition === 'major') {
      // 大病不再在头顶挂气泡图标：现在用四周扩散的病毒来表达生病
      moodIcon = ICON.pain
      moodText = '大病中'
    } else if (condition === 'minor') {
      moodIcon = ICON.food
      moodText = '饿肚子啦'
      emotionIcon = ICON.food
    }

    var stateChips = []
    if (!pet.dead && !pet.traveling) {
      if (condition === 'minor') {
        // 健康低于 50 改成饥饿提示，不再显示「小病 / 没精神」
        stateChips.push({ icon: ICON.food, text: '饿肚子' })
      } else if (condition === 'major') {
        if (pet.clean < 50) stateChips.push({ icon: ICON.bubble, text: '脏兮兮' })
        stateChips.push({ icon: ICON.med, text: '没精神' })
        stateChips.push({ icon: ICON.pill, text: '需要吃药' })
      }
    }
    var stateAnimClass = condition === 'major' ? 'state-major' : ''
    var stageIndex = stageIndexOf(pet.stage)
    // 舞台更大：幼年就足够醒目，成长继续加大
    var size = Math.min(380, 300 + (pet.stage - 1) * 20)
    // 宠物贴着舞台底部（padding-bottom 56rpx），顶部距底部就是 56 + 尺寸；
    // 气泡先往上让 12rpx 挂头顶，再下移 30rpx 避开右上角心情角标
    var talkBubbleBottom = 56 + size + 12 - 30
    // 80 级：蛋进入待孵化状态（只出效果，等点击）
    var eggReady = pet.stage >= 80 && !pet.eggHatched && !pet.dead && !pet.traveling
    // 小动物展示范围（萌可也走这里，必须同步收缩）：
    // 死亡 → 全部消失；80 级待孵化 → 9 只普通动物告别；
    // 80 级已孵化未领养 → 空；平时 → 旅行礼物 + 永久收藏的萌可
    var giftAnimals = []
    if (eggReady) {
      // 80 级：9 只告别动物 + 已收集的萌可都在台上（不影响蛋的孵化）
      giftAnimals = store.getEggAnimals(pet)
    } else if (!pet.dead && pet.stage < 80) {
      giftAnimals = pet.gifts || []
    }

    // 大病时四周的病毒：只在「刚进入生病」时随机摆一次，
    // 之后每次 refresh 保持原样，病毒不会突然跳位置
    var sickMode = condition === 'major' && !pet.dead && !pet.traveling
    var germs = this.data.germs
    if (sickMode && (!this.data.sickMode || !germs || germs.length === 0)) {
      germs = randomGerms(this.stageW, this.stageH)
    }

    // 卡片只显示当前等级内的成长值（0-99），满 100 进位后从 0 重新算；
    // 余数为 0 时显示单个「0」，1-9 补零成两位（如 05）
    var growthRemainder = pet.growth % 100
    this.setData({
      pet: viewPet,
      moodIcon: moodIcon,
      moodText: moodText,
      stageName: STAGE_NAMES[stageIndex],
      stats: stats,
      warnings: warnings,
      growthProgress: growthRemainder,
      growthCurrent: growthRemainder === 0 ? '0' : ('0' + growthRemainder).slice(-2),
      travelMinutes: store.remainingMinutes(pet),
      dead: !!pet.dead,
      // 死亡瞬间收起可能还开着的面板
      showTaskPanel: !pet.dead && this.data.showTaskPanel,
      showGuide: !pet.dead && this.data.showGuide,
      showMedicine: condition === 'major' && !pet.dead,
      emotionIcon: emotionIcon,
      stateAnimClass: pet.dead ? '' : stateAnimClass,
      stateChips: stateChips,
      showDirt: condition !== 'healthy' && !pet.dead && !pet.traveling && pet.clean < 50,
      showHunger: condition !== 'healthy' && !pet.dead && !pet.traveling && pet.hunger < 50,
      // 大病（健康 < 20）时宠物周围飘出病毒，代替原来的 sick.gif
      sickMode: sickMode,
      germs: germs,
      // 只要健康低于 50 就显示：旅行中、大病中也一样，不再只看 minor
      showHungryHalo: pet.health < 50 && !pet.dead,
      // 70 级后在宠物右下角放一颗蛋（旅行/死亡时不出现）
      showEgg: pet.stage >= EGG_STAGE && !pet.dead && !pet.traveling,
      // 80 级：蛋进入待孵化状态，只出效果，等用户点击后再消失
      eggReady: eggReady,
      tasks: this.buildTasks(pet),
      quota: store.getQuota(pet),
      giftAnimals: giftAnimals,
      logs: pet.logs.slice(0, 6).map(function (item, index) {
        return { id: item.time + '_' + index, text: item.text, timeText: formatTime(item.time) }
      }),
      photoStyle: 'width:' + size + 'rpx;height:' + size + 'rpx;',
      talkBubbleBottom: talkBubbleBottom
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

  /**
   * 死亡态统一拦截：健康归零后所有照顾/任务按钮失效，只能重新领养。
   */
  blockIfDead: function () {
    if (!this.data.dead) return false
    wx.showToast({ title: '萌宠已经离开，只能重新领养', icon: 'none' })
    return true
  },

  handleAction: function (event) {
    if (this.blockIfDead()) return
    var action = event.currentTarget.dataset.action
    var result = action === 'travel' ? store.startTravel() : store.applyAction(action)
    wx.showToast({ title: result.message, icon: 'none', duration: 1800 })
    if (result.ok && ANIM[action]) {
      this.playAnim(ANIM[action])
    }
    this.refresh()
  },

  /**
   * 组装任务列表展示数据（含今日完成状态与剩余次数）。
   * 任务列表存在数据层 pet.taskList，自定义增删后这里自动跟随。
   */
  buildTasks: function (pet) {
    var done = store.getTaskRecord(pet)
    var list = pet.taskList || []
    var tasks = []
    for (var i = 0; i < list.length; i++) {
      var item = list[i]
      var meta = REWARD_META[item.reward] || REWARD_META.feed
      var count = done[item.id] || 0
      tasks.push({
        id: item.id,
        name: item.name,
        desc: meta.desc,
        icon: meta.icon,
        rewardName: meta.name,
        count: count,
        done: count > 0,
        // 滑动位移存在组件实例上（this.swipeMap），
        // 不放这里，否则 refresh 重建数组会把滑动状态冲掉
        swipeX: this.getSwipeX(item.id)
      })
    }
    return tasks
  },

  /**
   * 读取某任务的左滑位移。
   */
  getSwipeX: function (id) {
    if (!this.swipeMap) return 0
    return this.swipeMap[id] || 0
  },

  /**
   * 点击任务右侧的「传图完成」：先打开相册选一张图，
   * 选图成功后才标记完成、发放投喂/洗澡次数，并播奖励语音。
   * 取消选图或失败则不记完成。
   */
  onTaskComplete: function (event) {
    if (this.blockIfDead()) return
    var id = event.currentTarget.dataset.id
    var pet = this.data.pet
    if (!pet || !id) return
    if (this.swipeMoved) return
    // 同一任务上传中，避免连点重复拉起相册
    if (this._uploadingTaskId) return

    var that = this
    this._uploadingTaskId = id
    var settle = function () {
      that._uploadingTaskId = ''
    }

    // 相册选图（只要图片）；选成功后才算完成任务
    var chooseOk = function (res) {
      var files = (res && (res.tempFiles || res.tempFilePaths)) || []
      var hasImage = files.length > 0
      settle()
      if (!hasImage) {
        wx.showToast({ title: '没有选到图片', icon: 'none' })
        return
      }
      var result = store.completeTask(pet, id)
      if (!result.ok) {
        wx.showToast({ title: result.message, icon: 'none' })
        return
      }
      wx.showToast({ title: result.message, icon: 'none', duration: 1800 })
      that.onTaskDone()
      that.refresh()
    }

    var chooseFail = function (err) {
      settle()
      // 用户取消不提示；其它失败给一句说明
      if (err && (err.errMsg || '').indexOf('cancel') !== -1) return
      wx.showToast({ title: '打开相册失败', icon: 'none' })
    }

    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album'],
        success: chooseOk,
        fail: chooseFail
      })
      return
    }

    // 低版本回退
    wx.chooseImage({
      count: 1,
      sourceType: ['album'],
      success: function (res) {
        chooseOk({ tempFilePaths: res.tempFilePaths || [] })
      },
      fail: chooseFail
    })
  },

  /**
   * 点击任务卡片本体：切换删除按钮的展开状态。
   */
  onTaskTap: function (event) {
    if (this.blockIfDead()) return
    var id = event.currentTarget.dataset.id
    var pet = this.data.pet
    if (!pet || !id) return
    // 正在左滑的任务不响应点击
    if (this.swipeMoved) return

    // 点整行不直接完成任务，只切换删除按钮的展开状态。
    // 完成任务请点右侧的「传图完成」，需先从相册传图，避免误触。
    var offset = this.getSwipeX(id)
    this.setTaskSwipe(id, offset < 0 ? 0 : -96)
  },

  /**
   * 左滑任务卡片：露出右侧的删除按钮。
   *
   * 用 touch 事件手动识别左滑手势：只在抬手时提交一次 setData，
   * 避免 touchmove 里每帧 setData 造成卡顿；配合 CSS transition 过渡效果自然。
   */
  onTaskTouchStart: function (event) {
    var touch = event.touches[0]
    this.swipeStartX = touch.clientX
    this.swipeStartY = touch.clientY
    this.swipeId = event.currentTarget.dataset.id
    this.swipeMoved = false
    this.swipeDeltaX = 0
    this.swipeDeltaY = 0
  },

  onTaskTouchMove: function (event) {
    var id = event.currentTarget.dataset.id
    if (!id || id !== this.swipeId) return
    var touch = event.touches[0]
    this.swipeDeltaX = touch.clientX - this.swipeStartX
    this.swipeDeltaY = touch.clientY - this.swipeStartY
    // 只要手指有明显移动就算滑动，避免抬手时误触发「点击完成」
    if (Math.abs(this.swipeDeltaX) > 6 || Math.abs(this.swipeDeltaY) > 6) {
      this.swipeMoved = true
    }
  },

  onTaskTouchEnd: function (event) {
    var id = event.currentTarget.dataset.id
    if (!id || id !== this.swipeId) return
    var dx = this.swipeDeltaX || 0
    var dy = this.swipeDeltaY || 0
    // 纵向滑动优先（列表滚动），向左的横向位移明显大于纵向才算左滑手势
    var horizontal = dx < -40 && Math.abs(dx) > Math.abs(dy) * 1.5
    this.setTaskSwipe(id, horizontal ? -96 : 0)
    this.swipeId = null
    // 滑动后才延迟清标记，避免抬手瞬间误触发点击；
    // 普通点击（没滑动）立刻清掉，保证紧接着能点完成按钮
    if (this.swipeMoved) {
      var that = this
      if (this.swipeResetTimer) clearTimeout(this.swipeResetTimer)
      this.swipeResetTimer = setTimeout(function () {
        that.swipeResetTimer = null
        that.swipeMoved = false
      }, 120)
    } else {
      this.swipeMoved = false
    }
  },

  /**
   * 更新某个任务的左滑位移。
   */
  setTaskSwipe: function (id, offset) {
    this.swipeOffset = offset
    // 按当前任务列表重建位移表：同一时间只展开一个，其余收起。
    // 表完全由现存任务生成，已删除任务的 key 不会残留，
    // 反复增删任务也不会让 swipeMap 越滚越大。
    var map = {}
    var tasks = this.data.tasks || []
    for (var i = 0; i < tasks.length; i++) {
      var tid = tasks[i].id
      map[tid] = tid === id ? offset : 0
    }
    // 列表还没刷新时兜底，保证本次调用记录的位移不丢
    if (map[id] === undefined) map[id] = offset
    this.swipeMap = map

    var next = tasks.map(function (item) {
      var copy = Object.assign({}, item)
      copy.swipeX = map[item.id] || 0
      return copy
    })
    this.setData({ tasks: next })
  },

  /**
   * 删除任务（点左滑出来的删除按钮）。
   */
  onDeleteTask: function (event) {
    if (this.blockIfDead()) return
    var id = event.currentTarget.dataset.id
    var pet = this.data.pet
    if (!pet || !id) return
    var name = ''
    for (var i = 0; i < (pet.taskList || []).length; i++) {
      if (pet.taskList[i].id === id) name = pet.taskList[i].name
    }
    var that = this
    wx.showModal({
      title: '删除任务',
      content: '确定删除「' + (name || '这个任务') + '」吗？',
      confirmColor: '#F08080',
      success: function (res) {
        if (!res.confirm) return
        var result = store.removeTask(pet, id)
        wx.showToast({ title: result.message, icon: 'none' })
        // swipeMap 记着每个任务的左滑位移，任务删掉后要同步移除，
        // 否则反复增删任务会让这张表一直变大（原写法 this 指向不是页面实例，删不掉）
        if (that.swipeMap) delete that.swipeMap[id]
        // 不再调 setTaskSwipe(id, 0)：它会把刚删掉的 id 重新写回位移表。
        // 任务已从存档移除，refresh 重建列表后它的滑动状态自然消失
        that.refresh()
      }
    })
  },

  /**
   * 打开新增任务面板。
   */
  onAddTask: function () {
    if (this.blockIfDead()) return
    if (this.data.showTaskPanel) return
    this.setData({ showTaskPanel: true, newTaskName: '', newTaskReward: 'feed' })
  },

  onCloseTaskPanel: function () {
    this.setData({ showTaskPanel: false })
  },

  /** 空事件：拦截弹框内点击冒泡到遮罩，避免点选项/按钮时误关面板 */
  noop: function () {},

  onTaskNameInput: function (event) {
    this.setData({ newTaskName: event.detail.value })
  },

  onTaskRewardPick: function (event) {
    this.setData({ newTaskReward: event.currentTarget.dataset.reward })
  },

  /**
   * 确认新增自定义任务。
   */
  onConfirmAddTask: function () {
    if (this.blockIfDead()) return
    var pet = this.data.pet
    if (!pet) return
    var result = store.addTask(pet, this.data.newTaskName, this.data.newTaskReward)
    wx.showToast({ title: result.message, icon: 'none' })
    if (!result.ok) return
    this.setData({ showTaskPanel: false, newTaskName: '', newTaskReward: 'feed' })
    this.refresh()
  },

  /**
   * 点击旅行带回的小动物：
   * 没投喂过时播「求喂」语音，并在头顶显示投喂气泡；
   * 投喂过之后播「吃饱了」语音，不再显示气泡。
   */
  onGiftTap: function (event) {
    if (this.blockIfDead()) return
    var id = event.currentTarget.dataset.id
    if (!id) return
    var gifts = this.data.giftAnimals || []
    var gift = null
    for (var i = 0; i < gifts.length; i++) {
      if (gifts[i] && gifts[i].id === id) {
        gift = gifts[i]
        break
      }
    }
    if (!gift) return
    // 小发夹不是小动物，不需要投喂：不播求喂语音，也不出投喂气泡
    if (store.NO_FEED_GIFTS[id]) {
      wx.showToast({ title: gift.name + '不用吃东西呀', icon: 'none' })
      this.setData({ activeFeedGiftId: '' })
      return
    }
    // 上一句还没播完就不再响应点击，避免连点把语音反复打断重播
    if (this.voiceLock) return

    var that = this
    var done = function () {
      that.unlockVoice()
    }
    this.lockVoice()

    // 80 级待孵化：全动物是来告别的，点一下有语音，但不能投喂、不出气泡。
    // 萌可走专属随机池（只放萌可录音，不带求喂/吃饱），普通动物仍是固定那一句。
    if (this.data.eggReady) {
      if (store.MENGKE_ID_SET[id]) {
        petAudio.playMengke([], done)
      } else {
        petAudio.playFile('/assets/audio/qiumi.mp3', done)
      }
      this.setData({ activeFeedGiftId: '' })
      return
    }

    // 萌可仍是「未投喂=求喂、已投喂=吃饱」，只是再混入萌可专属录音一起随机
    var normalVoice = gift.fed ? '/assets/audio/baole.mp3' : '/assets/audio/qiumi.mp3'
    if (store.MENGKE_ID_SET[id]) {
      petAudio.playMengke([normalVoice], done)
    } else {
      petAudio.playFile(normalVoice, done)
    }
    this.setData({ activeFeedGiftId: gift.fed ? '' : id })
  },

  /**
   * 宠物语音锁：摸头和小动物共用一把锁，保证同一时间只有一句语音在播。
   * 语音播完前不再响应点击（防重复触摸、防重复播放）。
   * 兜底 10 秒自动解锁——音频异常（不触发结束回调）时不至于永久点不动。
   */
  lockVoice: function () {
    var that = this
    this.voiceLock = true
    if (this.voiceLockTimer) clearTimeout(this.voiceLockTimer)
    this.voiceLockTimer = setTimeout(function () {
      that.voiceLock = false
      that.voiceLockTimer = null
    }, 10000)
  },

  unlockVoice: function () {
    if (this.voiceLockTimer) {
      clearTimeout(this.voiceLockTimer)
      this.voiceLockTimer = null
    }
    this.voiceLock = false
  },

  /** 点页面其它地方：收起小动物头顶的投喂气泡 */
  onPageTap: function () {
    if (this.data.activeFeedGiftId) {
      this.setData({ activeFeedGiftId: '' })
    }
  },

  /**
   * 点小动物头顶的「投喂」气泡：消耗 1 次投喂次数，并标记它已吃饱。
   */
  onGiftFeed: function (event) {
    if (this.blockIfDead()) return
    if (this.data.eggReady) return
    var id = event.currentTarget.dataset.id
    if (!id) return
    var result = store.feedGift(id)
    wx.showToast({ title: result.message, icon: 'none', duration: 1800 })
    if (result.ok) {
      // 投喂成功立刻播「饱了」，之后再点这只小动物也是这段。
      // 这句同样占用语音锁：播完之前不再响应小动物点击。
      var that = this
      this.unlockVoice()
      this.lockVoice()
      petAudio.playFile('/assets/audio/baole.mp3', function () {
        that.unlockVoice()
      })
      this.setData({ activeFeedGiftId: '' })
      this.refresh()
    }
  },

  /**
   * 点击宠物 = 摸头。健康时播三句随机语音 + 对应文案气泡 + 弹跳动画和粒子；
   * 饿了/生病仍播提示语音。语音没播完前不再响应点击，防连点打断重播。
   */
  onPetTap: function () {
    if (this.blockIfDead()) return
    var pet = this.data.pet
    if (!pet) return
    // 上一句还没播完就不再响应，避免连点把语音反复打断重播
    if (this.voiceLock) return

    var that = this
    // 健康低于 50 一律播饥饿语音（含大病、旅行中）；不饿但大病播求助
    var hungry = pet.health < 50
    var sick = !hungry && pet.condition === 'major'
    var done = function () {
      that.unlockVoice()
    }
    this.lockVoice()

    if (hungry || sick) {
      // 饿了/生病优先提示，不播摸头语音
      petAudio.play(hungry ? 'hungry' : 'sick', pet.type, done)
      this.setData({ tapIcon: hungry ? ICON.food : ICON.pain })
      if (this.tapTimer) clearTimeout(this.tapTimer)
      this.tapTimer = setTimeout(function () {
        that.tapTimer = null
        that.setData({ tapIcon: '' })
      }, sick ? 3000 : 2600)
      // 饥饿/生病时不弹「嘿嘿～」的开心气泡
      this.playAnim(hungry ? ANIM.hungry : ANIM.sick)
      return
    }

    // 健康：摸头播三句随机语音，语音与气泡文案一一对应
    var played = petAudio.playPlay(pet.type, function () {
      that.hidePlayEffect()
      done()
    })
    this.showPlayEffect(played && played.text ? played.text : '')
  },

  /**
   * 完成任务：播「哇！你真棒！」语音 + 开心表情。
   * 后续会增加更多任务选项，届时按任务类型挑不同语音。
   */
  onTaskDone: function () {
    var pet = this.data.pet
    if (!pet) return
    var that = this
    petAudio.play('task', pet.type, function () {
      that.setData({ taskIcon: '' })
    })
    this.setData({ taskIcon: ICON.star, emotionIcon: ICON.happy })
    if (this.taskTimer) clearTimeout(this.taskTimer)
    this.taskTimer = setTimeout(function () {
      that.setData({ taskIcon: '' })
      // 开心表情只持续一会儿，之后恢复原有表情
      that.setData({ emotionIcon: '' })
      that.refresh()
    }, 2200)
    this.playAnim(ANIM.task)
  },

  onPlayVoice: function () {
    // 招呼语音已并入摸头，入口保留但不再单独播放
  },

  onGoGallery: function () {
    // 成长图鉴入口保留，暂不响应点击
  },

  onOpenGuide: function () {
    if (this.blockIfDead()) return
    this.setData({ showGuide: true })
  },

  onCloseGuide: function () {
    this.setData({ showGuide: false })
  },

  /** 点击蛋：80 级待孵化时点击孵化消失；普通状态点一下晃动 + 播放生日语音 */
  onEggTap: function () {
    if (this.blockIfDead()) return

    // 80 级待孵化：点击 → 孵化消失 → 弹窗重新领养
    if (this.data.eggReady) {
      if (this.hatchTriggered) return
      this.hatchTriggered = true
      store.markEggHatched()
      var that = this
      this.setData({ eggReady: false, eggShaking: false, eggHatching: true })
      // 定时器登记到实例上：页面在这 2.2 秒内被卸载时能撤掉，不会弹出孤儿弹窗
      if (this.hatchTimer) clearTimeout(this.hatchTimer)
      this.hatchTimer = setTimeout(function () {
        that.hatchTimer = null
        wx.showModal({
          title: '蛋孵化啦！',
          content: '陪你走到 80 级的萌宠要启程了，重新领养一只新萌宠吧。',
          confirmText: '重新领养',
          showCancel: false,
          success: function () {
            that.setData({ eggHatching: false })
            that.resetPet()
          }
        })
      }, 2200)
      return
    }

    // 普通（70 级）的蛋：点一下晃动 + 生日语音
    if (this.eggShakeTimer) clearTimeout(this.eggShakeTimer)
    this.setData({ eggShaking: true })
    petAudio.playFile('/assets/audio/birthday.mp3')
    var that2 = this
    this.eggShakeTimer = setTimeout(function () {
      that2.setData({ eggShaking: false })
      that2.eggShakeTimer = null
    }, 650)
  },

  /** 清空存档回到领养页：手动重新领养与 80 级孵化共用 */
  resetPet: function () {
    var that = this
    store.reset()
    that.setData({
      newName: '', newType: 'cat',
      animClass: '', animIcon: '', animText: '',
      tapIcon: '', taskIcon: '',
      eggShaking: false, eggHatching: false, eggReady: false,
      activeFeedGiftId: ''
    })
    that.hatchTriggered = false
    // 换了新宠物，旧任务的左滑位移记录没有意义，直接丢掉
    that.swipeMap = {}
    that.swipeOffset = 0
    that.refresh()
  },

  onReset: function () {
    var that = this
    wx.showModal({
      title: '重新领养',
      content: '会清空当前萌宠和所有记录，确定吗？',
      confirmColor: '#F08080',
      success: function (res) {
        if (res.confirm) that.resetPet()
      }
    })
  }
})
