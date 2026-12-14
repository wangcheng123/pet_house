// utils/pet-store.js
// 萌宠养成本地数据层：时间衰减、成长、小病/大病、照顾动作与旅行

var STORAGE_KEY = 'pet_game_v1'
// 【已下线】80 级调试按钮的存档快照：按钮已移除，只在读取时做一次自动还原，
// 让还停在调试态的旧存档回到调试前的样子
var DEBUG_BACKUP_KEY = 'pet_game_v1_debug_backup'
var HOUR = 60 * 60 * 1000
var DAY = 24 * HOUR
var TRAVEL_DURATION = 2 * HOUR
var MINOR_LINE = 50
var MAJOR_LINE = 20
// 吃药后饥饿/干净补到的值，健康会回到该值并脱离大病（>MAJOR_LINE）
var MEDICINE_HEAL = 25
// 每日基础配额：默认为 0，投喂/洗澡次数只能靠完成任务获得，每天 0 点清零
var BASE_QUOTA = { feed: 0, bath: 0 }

// 每日固定结算（每满 24 小时一次）：饥饿 -50、干净 -50，成长 +85
var DAILY_HUNGER_COST = 50
var DAILY_CLEAN_COST = 50
var DAILY_GROWTH = 85
// 健康权重：健康与饥饿、干净成反比（缺口越大健康越低），任一归零健康即归零
var HEALTH_HUNGER_WEIGHT = 0.5
var HEALTH_CLEAN_WEIGHT = 0.5

// 内置任务：数学打卡(+投喂)、拼音打卡(+洗澡)、阅读打卡(+投喂)
var BUILTIN_TASKS = [
  { id: 'builtin_math', name: '数学打卡', reward: 'feed', builtin: true },
  { id: 'builtin_pinyin', name: '拼音打卡', reward: 'bath', builtin: true },
  { id: 'builtin_reading', name: '阅读打卡', reward: 'feed', builtin: true }
]

// 旅行礼物：ground 落地毯，sky 飞天上
// 新 6 只：4 小鸟、6 小蜜蜂在天上，其余与青蛙一样在地上；地面新动物 anim=none
var TRAVEL_GIFTS = [
  { id: 'clip', name: '小发夹', image: '/assets/travel/clip.png', zone: 'ground', anim: 'none' },
  { id: 'frog', name: '小青蛙', image: '/assets/travel/frog.png', zone: 'ground', anim: 'hop' },
  { id: 'ladybug', name: '小瓢虫', image: '/assets/travel/ladybug.png', zone: 'ground', anim: 'none' },
  { id: 'snail', name: '小蜗牛', image: '/assets/travel/snail.png', zone: 'ground', anim: 'none' },
  { id: 'hedgehog', name: '小刺猬', image: '/assets/travel/hedgehog.png', zone: 'ground', anim: 'none' },
  { id: 'bird', name: '小鸟', image: '/assets/travel/bird.png', zone: 'sky', anim: 'float' },
  { id: 'squirrel', name: '小松鼠', image: '/assets/travel/squirrel.png', zone: 'ground', anim: 'none' },
  { id: 'bee', name: '小蜜蜂', image: '/assets/travel/bee.png', zone: 'sky', anim: 'float' },
  { id: 'butterfly', name: '小蝴蝶', image: '/assets/travel/butterfly.png', zone: 'sky', anim: 'float' },
  { id: 'dragonfly', name: '小蜻蜓', image: '/assets/travel/dragonfly.png', zone: 'sky', anim: 'float' }
]

// 旅行稀有礼物「萌可」：6 只，全部地面、无动画，位置参考青蛙
var MENGKE_GIFTS = [
  { id: 'mengke1', name: '爱心萌可', image: '/assets/travel/mengke/mengke1.png', zone: 'ground', anim: 'none' },
  { id: 'mengke2', name: 'Dabyi（达比）', image: '/assets/travel/mengke/mengke2.png', zone: 'ground', anim: 'none' },
  { id: 'mengke3', name: '神秘萌可', image: '/assets/travel/mengke/mengke3.png', zone: 'ground', anim: 'none' },
  { id: 'mengke4', name: '普蕾斯', image: '/assets/travel/mengke/mengke4.png', zone: 'ground', anim: 'none' },
  { id: 'mengke5', name: '泡泡萌可', image: '/assets/travel/mengke/mengke5.png', zone: 'ground', anim: 'none' },
  { id: 'mengke6', name: '银光萌可', image: '/assets/travel/mengke/mengke6.png', zone: 'ground', anim: 'none' }
]
var MENGKE_CHANCE = 0.1
var MENGKE_TRIES_LIMIT = 6
var MENGKE_IDLE_DAYS = 3
var MENGKE_COOLDOWN_DAYS = 2
var MENGKE_ID_SET = {}
for (var mkInit = 0; mkInit < MENGKE_GIFTS.length; mkInit++) {
  MENGKE_ID_SET[MENGKE_GIFTS[mkInit].id] = true
}

// 萌可旧编号名 → 真实名字：用于迁移老存档里已写死的礼物 name 和历史日志文本
var MENGKE_NAME_FIX = {
  mengke1: '爱心萌可',
  mengke2: 'Dabyi（达比）',
  mengke3: '神秘萌可',
  mengke4: '普蕾斯',
  mengke5: '泡泡萌可',
  mengke6: '银光萌可'
}

/** 把老存档里残留的旧编号名改成真实名字（礼物 + 日志） */
function migrateMengkeNames(pet) {
  if (!pet) return false
  var changed = false
  if (Array.isArray(pet.gifts)) {
    for (var i = 0; i < pet.gifts.length; i++) {
      var g = pet.gifts[i]
      if (g && MENGKE_ID_SET[g.id] && MENGKE_NAME_FIX[g.id] && g.name !== MENGKE_NAME_FIX[g.id]) {
        g.name = MENGKE_NAME_FIX[g.id]
        changed = true
      }
    }
  }
  if (Array.isArray(pet.logs)) {
    // 之前 mengke4 和 mengke5 都叫「泡泡萌可」，已迁移过的旅行日志无法从文本区分。
    // 萌可是永久收藏，gifts 中的顺序即获得顺序；日志按时间倒序（最近在前）。
    // 从最近的一端配对：只把能确定来自 mengke4 的旅行日志改成真名。
    var bubbleLogs = []
    for (var bli = 0; bli < pet.logs.length; bli++) {
      var bl0 = pet.logs[bli]
      if (bl0 && typeof bl0.text === 'string' && bl0.text.indexOf('旅行回来啦，还带回了一个泡泡萌可！') >= 0) {
        bubbleLogs.push(bl0)
      }
    }
    var bubbleGifts = []
    if (Array.isArray(pet.gifts)) {
      for (var bgi = 0; bgi < pet.gifts.length; bgi++) {
        var bg0 = pet.gifts[bgi]
        if (bg0 && (bg0.id === 'mengke4' || bg0.id === 'mengke5')) bubbleGifts.push(bg0)
      }
    }
    var bubblePairs = Math.min(bubbleLogs.length, bubbleGifts.length)
    for (var bpi = 0; bpi < bubblePairs; bpi++) {
      if (bubbleGifts[bubbleGifts.length - 1 - bpi].id === 'mengke4') {
        bubbleLogs[bpi].text = bubbleLogs[bpi].text.split('泡泡萌可').join('普蕾斯')
        changed = true
      }
    }

    // 旧名 → 新名，逐个替换历史日志文本
    var oldToNew = {
      '萌可一号': '爱心萌可',
      '萌可二号': 'Dabyi（达比）',
      '萌可三号': '神秘萌可',
      '萌可四号': '普蕾斯',
      '萌可五号': '泡泡萌可',
      '萌可六号': '银光萌可'
    }
    for (var j = 0; j < pet.logs.length; j++) {
      var log = pet.logs[j]
      if (!log || typeof log.text !== 'string') continue
      var text = log.text
      for (var oldName in oldToNew) {
        if (text.indexOf(oldName) >= 0) {
          text = text.split(oldName).join(oldToNew[oldName])
          changed = true
        }
      }
      log.text = text
    }
  }
  return changed
}

// 不用吃东西的礼物：小发夹不是小动物，不能投喂
var NO_FEED_GIFTS = { clip: true }
// 投喂小动物的成长奖励
var GIFT_FEED_GROWTH = 5

/** 按 id 得到权威 zone（迁移旧存档用） */
function giftZoneById(id) {
  for (var i = 0; i < TRAVEL_GIFTS.length; i++) {
    if (TRAVEL_GIFTS[i].id === id) return TRAVEL_GIFTS[i].zone
  }
  return 'ground'
}

var TYPES = {
  cat: { name: '猫咪', image: '/assets/pets/cat.png', desc: '软乎乎的小橘猫' },
  dog: { name: '小狗', image: '/assets/pets/dog.png', desc: '爱摇尾巴的小奶狗' },
  rabbit: { name: '兔子', image: '/assets/pets/rabbit.png', desc: '害羞的小粉兔' }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function read() {
  try {
    // 调试按钮下线后的收尾：还停在 80 级调试态的旧存档自动还原
    restoreDebugSnapshot()
    var pet = wx.getStorageSync(STORAGE_KEY) || null
    // 老存档迁移：萌可旧编号名 → 真实名字（礼物 + 历史日志），与礼物位置纠错一起落盘
    var namesMigrated = migrateMengkeNames(pet)
    if (pet && Array.isArray(pet.gifts)) {
      // 下面的纠错包含随机重排位，所以纠正后必须立刻落盘。
      // 否则每次 refresh（每 30 秒一次）都会重新随机一遍，
      // 小动物会在屏幕上反复跳位置。
      var before = JSON.stringify(pet.gifts)
      for (var i = 0; i < pet.gifts.length; i++) {
        var g = pet.gifts[i]
        if (!g) continue
        // 旧存档：按 id 纠正 zone（小鸟/蜜蜂应天上，其余地面）
        var z = giftZoneById(g.id)
        if (g.zone !== z) {
          g.zone = z
          // 换区后：地面青蛙跳、天上漂浮、其余地面静止
          if (z === 'sky') g.anim = 'float'
          else if (g.id === 'frog') g.anim = 'hop'
          else g.anim = 'none'
          // 换区后重算坐标，避免落在错误高度
          var pos = giftPosition(g, pet.gifts.filter(function (x, idx) { return idx !== i }), z)
          g.x = pos.x
          g.y = pos.y
        }
        normalizeGiftAnim(g)
        if (typeof g.x !== 'number' || typeof g.y !== 'number') continue
        if (g.zone === 'ground' && (g.y < 76 || g.y > 93)) {
          g.y = Math.round((80 + Math.random() * 10) * 10) / 10
        }
        if (g.zone === 'sky' && (g.y < 16 || g.y > 54)) {
          g.y = Math.round((22 + Math.random() * 28) * 10) / 10
        }
      }
      // 二次防重叠：按序重摆（只挪冲突的）
      resolveGiftOverlaps(pet.gifts)
      if (JSON.stringify(pet.gifts) !== before || namesMigrated) {
        try {
          wx.setStorageSync(STORAGE_KEY, pet)
        } catch (err) {
          // 写失败就沿用本次内存里的修正结果，不影响展示
        }
      }
    } else if (namesMigrated) {
      try {
        wx.setStorageSync(STORAGE_KEY, pet)
      } catch (err) {
        // 写失败就沿用本次内存里的修正结果，不影响展示
      }
    }
    return pet
  } catch (error) {
    return null
  }
}

/** 已有礼物两两冲突时，给后者重算位置 */
function resolveGiftOverlaps(gifts) {
  if (!gifts || gifts.length < 2) return
  for (var i = 1; i < gifts.length; i++) {
    var g = gifts[i]
    if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') continue
    var conflict = false
    for (var j = 0; j < i; j++) {
      var e = gifts[j]
      if (!e || e.zone !== g.zone) continue
      // 阈值必须和 giftPosition 保持一致（地面 12/7，天空 15/11）。
      // 这里原来用更严的 13/8，导致 80 级网格合影（纵向正好差 7）被判成
      // 处处重叠，每次读取都重新随机排位，小动物会反复跳位置。
      var minDx = g.zone === 'ground' ? 12 : 15
      var minDy = g.zone === 'ground' ? 7 : 11
      if (Math.abs(e.x - g.x) < minDx && Math.abs(e.y - g.y) < minDy) {
        conflict = true
        break
      }
    }
    if (conflict) {
      var others = gifts.filter(function (_, idx) { return idx !== i })
      var pos = giftPosition(g, others, g.zone)
      g.x = pos.x
      g.y = pos.y
    }
  }
}

function save(pet) {
  try {
    wx.setStorageSync(STORAGE_KEY, pet)
  } catch (error) {
    // 存储不可用时保持内存状态，不影响本次交互
  }
  return pet
}

/** 清空调试快照：重新领养/重置存档后不再还原旧调试态 */
function clearDebugBackup() {
  try {
    wx.removeStorageSync(DEBUG_BACKUP_KEY)
  } catch (error) {
    // 存储不可用时忽略，不影响正常存档
  }
}

/**
 * 调试按钮已下线：若存档还停在 80 级调试态（快照存在），
 * 自动还原成点击调试按钮前的存档，等价于原来的「退出80级」。
 */
function restoreDebugSnapshot() {
  try {
    var backup = wx.getStorageSync(DEBUG_BACKUP_KEY)
    if (!backup) return
    wx.setStorageSync(STORAGE_KEY, backup)
    wx.removeStorageSync(DEBUG_BACKUP_KEY)
  } catch (error) {
    // 还原失败保持现状，不影响正常游戏
  }
}

function addLog(pet, text, now) {
  if (!pet || !text) return
  if (!pet.logs || !Array.isArray(pet.logs)) pet.logs = []
  pet.logs.unshift({ text: text, time: now })
  if (pet.logs.length > 20) pet.logs = pet.logs.slice(0, 20)
}

/** 取某个时间所在自然日的 00:00（本地时区，与 todayKey 一致） */
function dayStart(now) {
  var d = new Date(now || Date.now())
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/**
 * 按自然日记录打卡：key 是当天 00:00 的时间戳。
 * 每次投喂/洗澡都记到当天，次日 00:00 结算时读对应那天的记录。
 */
function checkinKey(time) {
  return String(dayStart(time))
}
function recordCheckin(pet, kind, time) {
  if (!pet.checkinLog || typeof pet.checkinLog !== 'object') pet.checkinLog = {}
  var key = checkinKey(time)
  var row = pet.checkinLog[key]
  if (!row) { row = { feed: 0, bath: 0 }; pet.checkinLog[key] = row }
  row[kind] = (row[kind] || 0) + 1
}

/**
 * 健康值算法（健康与饥饿、干净成反比）：
 *   健康 = 100 - 0.5 × (100 - 饥饿) - 0.5 × (100 - 干净)
 * 等价于 0.5 × 饥饿 + 0.5 × 干净：两项全满健康 100，两项归零健康也归零（死亡）。
 */
function computeHealth(pet) {
  if (!pet) return 0
  var hunger = clamp(typeof pet.hunger === 'number' ? pet.hunger : 0, 0, 100)
  var clean = clamp(typeof pet.clean === 'number' ? pet.clean : 0, 0, 100)
  var health = 100 - HEALTH_HUNGER_WEIGHT * (100 - hunger) - HEALTH_CLEAN_WEIGHT * (100 - clean)
  return clamp(Math.round(health), 0, 100)
}

// 50 以下小病，20 以下大病，健康 0 死亡；大病才出现吃药入口
function getCondition(pet) {
  if (!pet) return 'healthy'
  if (pet.dead) return 'dead'
  var health = typeof pet.health === 'number' ? pet.health : computeHealth(pet)
  if (health <= 0) return 'dead'
  if (health < MAJOR_LINE) return 'major'
  if (health < MINOR_LINE) return 'minor'
  return 'healthy'
}

// 按自然日结算（每天 00:00）：
// - 打卡（投喂≥1 且洗澡≥1）：当天总补充 >50 扣 50，否则固定扣 25；
// - 没打卡：加速死亡 25% -> 50% -> 清零，连续 2 天没打卡第 3 天死；
// - 成长 +85；满 100 成长升一个阶段。
function sync(pet, now) {
  if (!pet) return null
  var time = now || Date.now()
  var changed = false
  var previousCondition = pet.condition || getCondition(pet)

  // 跨天重置：任务完成记录清空
  var today = todayKey(time)
  if (!pet.taskRecord || pet.taskRecord.date !== today) {
    pet.taskRecord = { date: today, done: {} }
    changed = true
  }
  // 每天凌晨清零：任务是当天奖励，投喂/洗澡次数回到基础配额，不跨天累积。
  // 用独立的 quotaDate 判断，避免 taskRecord 被别处改写日期后漏掉清零。
  if (pet.quotaDate !== today) {
    pet.quota = { feed: BASE_QUOTA.feed, bath: BASE_QUOTA.bath }
    pet.quotaDate = today
    changed = true
  }
  // 兼容旧数据：没有任务列表时补上内置任务
  if (!pet.taskList || !Array.isArray(pet.taskList)) {
    pet.taskList = BUILTIN_TASKS.map(function (item) {
      return { id: item.id, name: item.name, reward: item.reward, builtin: true }
    })
    changed = true
  }
  if (!pet.quota) {
    pet.quota = { feed: BASE_QUOTA.feed, bath: BASE_QUOTA.bath }
    changed = true
  }
  // 礼物每天凌晨清零，但萌可是永久收藏，不清掉
  if (pet.giftDate !== today) {
    if (pet.gifts && pet.gifts.length) {
      pet.gifts = pet.gifts.filter(function (g) { return g && MENGKE_ID_SET[g.id] })
      changed = true
    }
    pet.giftDate = today
    changed = true
  }
  if (!pet.gifts) pet.gifts = []
  if (!pet.mengkeSeen) pet.mengkeSeen = {}
  if (typeof pet.mengkeLastAt !== 'number') pet.mengkeLastAt = 0
  if (typeof pet.mengkeMissTrips !== 'number') pet.mengkeMissTrips = 0
  // 打卡相关：本周期投喂/洗澡次数 + 连续未打卡天数（老存档补齐）
  if (typeof pet.lastFeedAt !== 'number') pet.lastFeedAt = 0
  if (typeof pet.lastBathAt !== 'number') pet.lastBathAt = 0
  if (typeof pet.missDays !== 'number') pet.missDays = 0
  if (!pet.checkinLog || typeof pet.checkinLog !== 'object') pet.checkinLog = {}

  if (pet.traveling && time >= pet.travelEndAt) {
    pet.traveling = false
    pet.travelEndAt = 0
    // 每次旅行回家随机带回一个礼物
    var gift = giftForReturn(pet)
    if (gift) {
      addLog(pet, '旅行回来啦，还带回了一个' + gift.name + '！', time)
    } else {
      addLog(pet, '旅行结束，礼物都集齐啦，这次空手而归～', time)
    }
    changed = true
  }

  // 每天 00:00 结算：打卡按各自次数扣饥饿/干净；没打卡按 25%->50%->清零 加速死亡；成长 +85
  if (typeof pet.lastDailyAt !== 'number') {
    // 旧存档缺字段：从今天 00:00 起算，不补扣历史
    pet.lastDailyAt = dayStart(time)
    changed = true
  } else if (pet.lastDailyAt !== dayStart(pet.lastDailyAt)) {
    // 旧格式是滚动 24h 的任意时刻，对齐到当天 00:00（不补扣，只挪基准）
    pet.lastDailyAt = dayStart(pet.lastDailyAt)
    changed = true
  }
  if (!pet.dead) {
    var days = Math.floor((time - pet.lastDailyAt) / DAY)
    if (days > 0) {
      // 逐天结算：健康归零当天就停下，死亡后的天数不再扣减也不再成长
      var survived = 0
      while (survived < days) {
        // 每个结算周期按自己的起点时间戳读打卡记录，补算多天也不会互相串
        var key = String(pet.lastDailyAt)
        var row = pet.checkinLog && pet.checkinLog[key]
        var feedCount = row ? (row.feed || 0) : 0
        var bathCount = row ? (row.bath || 0) : 0
        var checkedIn = feedCount > 0 && bathCount > 0

        if (checkedIn) {
          // 打卡：各扣各的——投喂几次扣几次×25 的饥饿，洗澡几次扣几次×25 的干净，
          // 单边最多扣 50（即当天最多按 2 次计），健康保持不变
          pet.missDays = 0
          pet.hunger = clamp(pet.hunger - Math.min(feedCount * 25, 50), 0, 100)
          pet.clean = clamp(pet.clean - Math.min(bathCount * 25, 50), 0, 100)
        } else {
          // 没打卡：加速死亡 25% -> 50% -> 清零，连续 2 天没打卡第 3 天死
          pet.missDays = (pet.missDays || 0) + 1
          if (pet.missDays >= 3) {
            pet.hunger = 0
            pet.clean = 0
          } else if (pet.missDays === 2) {
            pet.hunger = Math.floor(pet.hunger * 0.5)
            pet.clean = Math.floor(pet.clean * 0.5)
          } else {
            pet.hunger = Math.floor(pet.hunger * 0.75)
            pet.clean = Math.floor(pet.clean * 0.75)
          }
        }
        if (row) delete pet.checkinLog[key]

        // 80 级待孵化：等级冻结（成长不再加），健康照常扣
        if (!eggGrowthFrozen(pet)) {
          pet.growth = clamp(pet.growth + DAILY_GROWTH, 0, 100000)
        }
        pet.lastDailyAt += DAY
        survived += 1
        if (computeHealth(pet) <= 0) break
      }
      addLog(pet, '过了 ' + survived + ' 天', time)
      changed = true
    }
  }

  // 健康值始终由饥饿/干净派生，不单独存储变化
  var health = computeHealth(pet)
  if (pet.health !== health) {
    pet.health = health
    changed = true
  }

  // 健康归零：宠物死亡，数值全部冻结，界面变灰只能重新领养
  if (!pet.dead && health <= 0) {
    pet.dead = true
    pet.deadAt = time
    pet.sick = false
    pet.condition = 'dead'
    pet.traveling = false
    pet.travelEndAt = 0
    // 萌宠离开：小屋里的旅行礼物与萌可全部清空，重新领养后重新收集
    pet.gifts = []
    pet.mengkeSeen = {}
    pet.mengkeLastAt = 0
    pet.mengkeMissTrips = 0
    addLog(pet, '健康归零，' + pet.name + ' 离开了…', time)
    return save(pet)
  }

  if (pet.dead) {
    // 死亡状态以 dead 标记为准，condition 必须跟着归一，
    // 否则旧存档里残留的 minor/major 会让 UI 误判成“还能照顾”
    if (pet.condition !== 'dead' || pet.sick) {
      pet.condition = 'dead'
      pet.sick = false
      changed = true
    }
    // 兼容「升级前就已经死亡」的老存档：礼物与萌可也要清掉
    if ((pet.gifts && pet.gifts.length) || (pet.mengkeSeen && Object.keys(pet.mengkeSeen).length)) {
      pet.gifts = []
      pet.mengkeSeen = {}
      pet.mengkeLastAt = 0
      pet.mengkeMissTrips = 0
      changed = true
    }
    if (changed) save(pet)
    return pet
  }

  var nextStage = 1 + Math.floor(pet.growth / 100)
  if (nextStage !== pet.stage) {
    pet.stage = nextStage
    addLog(pet, '长大啦！进化到新阶段', time)
    changed = true
  }

  var condition = getCondition(pet)
  if (condition !== previousCondition) {
    pet.condition = condition
    pet.sick = condition !== 'healthy'
    if (condition === 'major') addLog(pet, pet.name + ' 大病了', time)
    else if (condition === 'minor') addLog(pet, pet.name + ' 有点小病', time)
    else addLog(pet, pet.name + ' 恢复健康啦', time)
    changed = true
  } else {
    pet.condition = condition
    pet.sick = condition !== 'healthy'
  }

  if (changed) save(pet)
  return pet
}

function create(name, type) {
  var now = Date.now()
  var kind = TYPES[type] ? type : 'cat'
  var pet = {
    id: 'pet_' + now,
    name: name,
    type: kind,
    hunger: 100,
    clean: 100,
    // 健康由饥饿/干净派生：0.5 × 100 + 0.5 × 100 = 100
    health: 100,
    growth: 0,
    stage: 1,
    condition: 'healthy',
    sick: false,
    dead: false,
    deadAt: 0,
    traveling: false,
    travelEndAt: 0,
    travelDate: null,
    travelCount: 0,
    // 萌可：seen 记录哪几只已出现过（集齐 6 只不再出）；lastAt 用于 2 天冷却；missTrips 连续未出次数
    mengkeSeen: {},
    mengkeLastAt: 0,
    mengkeMissTrips: 0,
    gifts: [],
    giftDate: null,
    createdAt: now,
    lastDailyAt: dayStart(now),
    lastTickAt: now,
    lastGrowthAt: now,
    // 每日任务完成记录：{ date: 'YYYY-MM-DD', done: { taskId: 1 } }
    taskRecord: null,
    // 任务列表（可自定义增删）
    taskList: BUILTIN_TASKS.map(function (item) {
      return { id: item.id, name: item.name, reward: item.reward, builtin: true }
    }),
    // 剩余投喂/洗澡次数，靠完成任务增加；每天凌晨清零回基础配额
    quota: { feed: BASE_QUOTA.feed, bath: BASE_QUOTA.bath },
    quotaDate: null,
    // 打卡：按结算周期记录的投喂/洗澡次数 + 连续未打卡天数
    lastFeedAt: 0,
    lastBathAt: 0,
    missDays: 0,
    checkinLog: {},
    logs: []
  }
  addLog(pet, '来到了你的小屋，啵～', now)
  pet.taskRecord = { date: todayKey(now), done: {} }
  pet.quotaDate = todayKey(now)
  pet.travelDate = todayKey(now)
  pet.giftDate = todayKey(now)
  // 新宠物不再属于旧的调试快照
  clearDebugBackup()
  return save(pet)
}

// 读取并结算到当前时间
function getPet() {
  var pet = read()
  return pet ? sync(pet, Date.now()) : null
}

function applyAction(action) {
  var now = Date.now()
  var pet = read()
  if (!pet) return { ok: false, message: '还没有萌宠' }
  sync(pet, now)

  if (pet.dead) {
    return { ok: false, message: '萌宠已经离开，只能重新领养' }
  }

  var condition = getCondition(pet)
  if (condition === 'major' && action !== 'medicine') {
    return { ok: false, message: '大病中，只能吃药' }
  }
  if (action === 'medicine' && condition !== 'major') {
    return { ok: false, message: '没有大病，不需要吃药' }
  }
  var message = ''
  var logText = ''   // 日志用简洁文案，只记「做了什么」，toast 才带数值
  if (action === 'feed') {
    // 投喂次数用完，需要先完成任务赚次数
    if (!pet.quota || pet.quota.feed <= 0) {
      return { ok: false, message: '投喂次数不足，先完成「今日任务」赚次数' }
    }
    pet.hunger = clamp(pet.hunger + 25, 0, 100)
    pet.quota.feed -= 1
    pet.lastFeedAt = now
    recordCheckin(pet, 'feed', now)
    message = '吃饱啦，饥饿 +25（今日投喂剩 ' + pet.quota.feed + ' 次）'
    logText = '投喂了 ' + pet.name
  } else if (action === 'bath') {
    if (!pet.quota || pet.quota.bath <= 0) {
      return { ok: false, message: '洗澡次数不足，先完成「今日任务」赚次数' }
    }
    pet.clean = clamp(pet.clean + 25, 0, 100)
    pet.quota.bath -= 1
    pet.lastBathAt = now
    recordCheckin(pet, 'bath', now)
    message = '洗香香，干净 +25（今日洗澡剩 ' + pet.quota.bath + ' 次）'
    logText = '给 ' + pet.name + ' 洗了个澡'
  } else if (action === 'medicine') {
    // 健康由饥饿/干净派生，吃药把两项补到 25，健康回到 25 脱离大病并留出缓冲
    pet.hunger = Math.max(pet.hunger, MEDICINE_HEAL)
    pet.clean = Math.max(pet.clean, MEDICINE_HEAL)
    message = '吃完药，饥饿/干净补到 25，脱离大病啦'
    logText = '喂 ' + pet.name + ' 吃了药'
  } else {
    return { ok: false, message: '未知照顾动作' }
  }

  addLog(pet, logText, now)
  sync(pet, now)
  save(pet)
  return { ok: true, message: message }
}

// 出门旅行：离家 2 小时，期间投喂/洗澡/吃药照常；
// 饥饿/干净各 -5，成长 +10；每天次数不限。
function startTravel() {
  var now = Date.now()
  var pet = read()
  if (!pet) return { ok: false, message: '还没有萌宠' }
  sync(pet, now)

  if (pet.dead) {
    return { ok: false, message: '萌宠已经离开，只能重新领养' }
  }
  if (pet.traveling) {
    return { ok: false, message: '它已经在旅行啦' }
  }
  if (getCondition(pet) === 'major') {
    return { ok: false, message: '大病中，只能先吃药' }
  }
  // 旅行会额外扣 5 饥饿 + 5 干净，太低会直接死，提前拦截
  if (pet.hunger <= 5 || pet.clean <= 5) {
    return { ok: false, message: '太饿或太脏了，先投喂/洗澡再旅行吧' }
  }
  pet.travelCount = (pet.travelCount || 0) + 1
  pet.traveling = true
  pet.travelEndAt = now + TRAVEL_DURATION
  pet.hunger = clamp(pet.hunger - 5, 0, 100)
  pet.clean = clamp(pet.clean - 5, 0, 100)
  var frozen = eggGrowthFrozen(pet)
  if (!frozen) pet.growth = clamp(pet.growth + 10, 0, 100000)
  addLog(pet, '出门旅行啦，2 小时后回来', now)
  sync(pet, now)
  save(pet)
  return { ok: true, message: frozen ? '旅行开始！2 小时后回家（蛋待孵化，等级已冻结）' : '旅行开始！2 小时后回家，成长 +10（次数不限）' }
}

function remainingMinutes(pet) {
  if (!pet || !pet.traveling) return 0
  return Math.max(1, Math.ceil((pet.travelEndAt - Date.now()) / 60000))
}

/** 旅行次数不限（保留接口兼容，界面不再显示剩余次数） */
function travelRemaining(pet) {
  return 999
}

/** 从礼物池里随机挑一个（不含 head 区，发夹由独立逻辑处理以避免重复戴多个） */
function pickGift() {
  var idx = Math.floor(Math.random() * TRAVEL_GIFTS.length)
  return TRAVEL_GIFTS[idx]
}

/** 萌可是否已经集齐 6 只（seen 里出现过的 id 数） */
function mengkeAllSeen(pet) {
  var seen = pet.mengkeSeen || {}
  var count = 0
  for (var i = 0; i < MENGKE_GIFTS.length; i++) {
    if (seen[MENGKE_GIFTS[i].id]) count++
  }
  return count >= MENGKE_GIFTS.length
}

/**
 * 本次旅行是否触发萌可（天数全部按凌晨/自然日计算）：
 * - 6 只都出现过：永不再出
 * - 2 天冷却期内：不出，且这次旅行不计入「连续未出次数」
 * - 天数保底（与旅行次数无关，时间到了下次旅行必出）：
 *   · 出过一只：出萌可那天算第 1 天，第 6 天 00:00 起必出
 *   · 从没出过：领养那天算第 1 天，第 4 天 00:00 起必出（不再纯看脸）
 * - 连续 6 次旅行未出：必出
 * - 否则 10% 概率
 */
function shouldSpawnMengke(pet, now) {
  if (!pet || mengkeAllSeen(pet)) return { spawn: false, countMiss: false }

  var lastAt = pet.mengkeLastAt || 0
  // 按凌晨计算：出萌可那天 00:00 为基准
  var lastDay = lastAt ? dayStart(lastAt) : 0
  var cooldownEnd = lastDay + MENGKE_COOLDOWN_DAYS * DAY

  // 冷却期内：一律不出，也不累计未出次数
  if (lastAt && now < cooldownEnd) return { spawn: false, countMiss: false }

  // miss 是「此前已连续未出次数」，这次是第 miss+1 次；第 6 次就该必出
  var miss = pet.mengkeMissTrips || 0
  // 天数保底基线：出过 → 出萌可那天 00:00（含 2 天冷却）；没出过 → 领养那天 00:00
  var pityBase, pityDays
  if (lastAt) {
    pityBase = lastDay
    pityDays = (MENGKE_COOLDOWN_DAYS + MENGKE_IDLE_DAYS) * DAY
  } else {
    pityBase = pet.createdAt ? dayStart(pet.createdAt) : 0
    pityDays = MENGKE_IDLE_DAYS * DAY
  }
  var daysUp = pityBase > 0 && now >= pityBase + pityDays
  if (miss >= MENGKE_TRIES_LIMIT - 1 || daysUp || Math.random() < MENGKE_CHANCE) {
    return { spawn: true, countMiss: false }
  }
  return { spawn: false, countMiss: true }
}

/** 旅行回家结算：先判萌可（替代普通礼物），否则按原有普通礼物逻辑 */
function giftForReturn(pet) {
  if (!pet.gifts) pet.gifts = []
  if (!pet.mengkeSeen) pet.mengkeSeen = {}
  if (typeof pet.mengkeLastAt !== 'number') pet.mengkeLastAt = 0
  if (typeof pet.mengkeMissTrips !== 'number') pet.mengkeMissTrips = 0

  var now = Date.now()
  var verdict = shouldSpawnMengke(pet, now)
  if (verdict.countMiss) pet.mengkeMissTrips = (pet.mengkeMissTrips || 0) + 1

  if (verdict.spawn) {
    // 从还没出现过的萌可里随机挑一只（不重复）
    var unseen = MENGKE_GIFTS.filter(function (m) { return !pet.mengkeSeen[m.id] })
    if (unseen.length) {
      var mk = unseen[Math.floor(Math.random() * unseen.length)]
      var mkPos = giftPosition(mk, pet.gifts, mk.zone)
      pet.gifts.push({
        id: mk.id, name: mk.name, image: mk.image,
        zone: mk.zone, anim: mk.anim || 'none',
        x: mkPos.x, y: mkPos.y
      })
      pet.mengkeSeen[mk.id] = true
      pet.mengkeLastAt = now
      pet.mengkeMissTrips = 0
      return mk
    }
  }

  var owned = {}
  for (var i = 0; i < pet.gifts.length; i++) owned[pet.gifts[i].id] = true

  var cands = TRAVEL_GIFTS.filter(function (g) { return !owned[g.id] })
  // 当天普通礼物已集齐时，不再空手：回退到完整池重新抽。
  // 去重只看当天（普通礼物跨天会清空），当天内优先不重复，集齐后允许重复以保证每次都有收获。
  if (!cands.length) cands = TRAVEL_GIFTS

  var pick = cands[Math.floor(Math.random() * cands.length)]
  var pos = giftPosition(pick, pet.gifts, pick.zone)
  pet.gifts.push({
    id: pick.id,
    name: pick.name,
    image: pick.image,
    zone: pick.zone,
    anim: pick.anim || 'none',
    x: pos.x,
    y: pos.y
  })
  return pick
}

/** 老存档礼物补 anim：青蛙上下跳，天空漂浮，其余地面静止 */
function normalizeGiftAnim(g) {
  if (!g) return
  if (g.anim) return
  if (g.zone === 'sky') g.anim = 'float'
  else if (g.id === 'frog') g.anim = 'hop'
  else g.anim = 'none'
}

/**
 * 给礼物分配一个不与已有礼物重叠的位置（百分比坐标）。
 * - 地面（含青蛙/瓢虫/蜗牛/刺猬/松鼠/发夹）：y∈[78,92]
 * - 天空（小鸟/蜜蜂/蝴蝶/蜻蜓）：y∈[18,52]
 * 同 zone 才做碰撞；随机不够则网格兜底。
 */
function giftPosition(gift, existing, zone) {
  var isGround = zone === 'ground'
  // 地面 6 只：横向 12%、纵向 7%；天空 4 只略松
  var minDx = isGround ? 12 : 15
  var minDy = isGround ? 7 : 11
  var yMin = isGround ? 78 : 18
  var yMax = isGround ? 92 : 52
  var xMin = isGround ? 7 : 6
  var xMax = isGround ? 93 : 94

  function hits(x, y) {
    for (var i = 0; i < existing.length; i++) {
      var e = existing[i]
      if (!e || typeof e.x !== 'number' || typeof e.y !== 'number') continue
      if (e.zone !== zone) continue  // 只防同区重叠
      if (Math.abs(e.x - x) < minDx && Math.abs(e.y - y) < minDy) return true
    }
    return false
  }

  var tries = 0
  while (tries < 100) {
    tries++
    var x = xMin + Math.random() * (xMax - xMin)
    var y = yMin + Math.random() * (yMax - yMin)
    if (!hits(x, y)) {
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
    }
  }

  // 网格兜底：地面 2×6，天空 2×3
  var cols = isGround ? 6 : 3
  var rows = 2
  for (var row = 0; row < rows; row++) {
    for (var col = 0; col < cols; col++) {
      var gx = xMin + ((col + 0.5) / cols) * (xMax - xMin)
      var gy = yMin + ((row + 0.5) / rows) * (yMax - yMin)
      if (!hits(gx, gy)) {
        return { x: Math.round(gx * 10) / 10, y: Math.round(gy * 10) / 10 }
      }
    }
  }
  return { x: 50, y: isGround ? 85 : 30 }
}

function reset() {
  try {
    wx.removeStorageSync(STORAGE_KEY)
  } catch (error) {
    // 忽略存储清理异常
  }
  clearDebugBackup()
}

// 任务完成记录按天存，跨天自动重置
function todayKey(now) {
  var date = new Date(now || Date.now())
  var month = date.getMonth() + 1
  var day = date.getDate()
  return date.getFullYear() + '-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day
}

// 读取今日任务完成情况。
// 跨天重置统一由 sync 负责，这里不再自行改写 taskRecord，
// 否则会抢在 sync 之前把日期改成今天，导致 quota 没被重置。
function getTaskRecord(pet) {
  if (!pet) return {}
  if (!pet.taskRecord) {
    pet.taskRecord = { date: todayKey(), done: {} }
  }
  if (!pet.taskRecord.done) pet.taskRecord.done = {}
  return pet.taskRecord.done
}

/**
 * 完成任务：记录进度并发放对应奖励次数。
 * 奖励类型 feed = 投喂次数，bath = 洗澡次数。
 * @return {ok, message, reward, first}
 */
function completeTask(pet, taskId) {
  if (!pet || !taskId) return { ok: false, message: '任务不存在' }
  // 先结算，顺带处理跨天重置（避免跨天后 quota 没恢复就发奖励）
  sync(pet, Date.now())
  if (pet.dead) {
    return { ok: false, message: '萌宠已经离开，只能重新领养' }
  }
  if (!pet.taskList || !pet.taskList.length) {
    return { ok: false, message: '还没有任务，去添加一个吧' }
  }
  var target = null
  for (var i = 0; i < pet.taskList.length; i++) {
    if (pet.taskList[i].id === taskId) {
      target = pet.taskList[i]
      break
    }
  }
  if (!target) return { ok: false, message: '任务不存在' }

  var done = getTaskRecord(pet)
  var first = !done[taskId]
  done[taskId] = (done[taskId] || 0) + 1

  if (!pet.quota) pet.quota = { feed: BASE_QUOTA.feed, bath: BASE_QUOTA.bath }
  pet.quota[target.reward] = (pet.quota[target.reward] || 0) + 1

  var rewardName = target.reward === 'bath' ? '洗澡' : '投喂'
  addLog(pet, '完成了任务「' + target.name + '」', Date.now())
  save(pet)
  return {
    ok: true,
    message: '太棒了！获得 ' + rewardName + '次数 +1',
    reward: target.reward,
    first: first
  }
}

/**
 * 新增自定义任务。
 * @param {string} name 任务名称
 * @param {string} reward 奖励类型 feed / bath
 */
function addTask(pet, name, reward) {
  if (!pet) return { ok: false, message: '还没有萌宠' }
  sync(pet, Date.now())
  if (pet.dead) {
    return { ok: false, message: '萌宠已经离开，只能重新领养' }
  }
  var title = (name || '').trim()
  if (!title) return { ok: false, message: '给任务起个名字吧' }
  if (title.length > 12) return { ok: false, message: '任务名字别太长哦' }
  if (reward !== 'feed' && reward !== 'bath') {
    return { ok: false, message: '奖励类型只能是投喂或洗澡' }
  }
  if (!pet.taskList || !Array.isArray(pet.taskList)) {
    pet.taskList = BUILTIN_TASKS.map(function (item) {
      return { id: item.id, name: item.name, reward: item.reward, builtin: true }
    })
  }
  if (pet.taskList.length >= 20) {
    return { ok: false, message: '任务太多啦，删掉一些再试' }
  }
  var id = 'custom_' + Date.now() + '_' + Math.floor(Math.random() * 1000)
  pet.taskList.push({ id: id, name: title, reward: reward, builtin: false })
  addLog(pet, '添加了新任务「' + title + '」', Date.now())
  save(pet)
  return { ok: true, message: '任务已添加', id: id }
}

/**
 * 删除任务（按 id）。
 */
function removeTask(pet, taskId) {
  if (!pet || !taskId) return { ok: false, message: '任务不存在' }
  sync(pet, Date.now())
  if (!pet.taskList) return { ok: false, message: '任务不存在' }
  var removed = null
  for (var i = 0; i < pet.taskList.length; i++) {
    if (pet.taskList[i].id === taskId) {
      removed = pet.taskList.splice(i, 1)[0]
      break
    }
  }
  if (!removed) return { ok: false, message: '任务不存在' }
  var done = getTaskRecord(pet)
  if (done[taskId]) delete done[taskId]
  addLog(pet, '删除了任务「' + removed.name + '」', Date.now())
  save(pet)
  return { ok: true, message: '任务已删除' }
}

/** 剩余投喂/洗澡次数 */
function getQuota(pet) {
  if (!pet) return { feed: 0, bath: 0 }
  if (!pet.quota) pet.quota = { feed: BASE_QUOTA.feed, bath: BASE_QUOTA.bath }
  return pet.quota
}

/**
 * 投喂旅行带回的小动物：和给主宠物投喂共用同一份每日次数。
 * 成功后消耗 1 次投喂次数，并把这个礼物标记为已投喂。
 */
function feedGift(giftId) {
  var now = Date.now()
  var pet = read()
  if (!pet) return { ok: false, message: '还没有萌宠' }
  sync(pet, now)
  if (pet.dead) return { ok: false, message: '萌宠已经离开，只能重新领养' }
  if (!pet.gifts || !pet.gifts.length) return { ok: false, message: '还没有小动物' }

  var gift = null
  for (var i = 0; i < pet.gifts.length; i++) {
    if (pet.gifts[i] && pet.gifts[i].id === giftId) {
      gift = pet.gifts[i]
      break
    }
  }
  if (!gift) return { ok: false, message: '小动物不见了' }
  if (NO_FEED_GIFTS[gift.id]) return { ok: false, message: gift.name + '不用吃东西呀' }
  if (gift.fed) return { ok: false, message: gift.name + '已经吃饱啦' }
  if (!pet.quota || pet.quota.feed <= 0) {
    return { ok: false, message: '投喂次数不足，先完成「今日任务」赚次数' }
  }

  pet.quota.feed -= 1
  gift.fed = true
  // 投喂小动物只扣次数、不给主宠物加饥饿，改为奖励成长值（80 级待孵化则冻结）
  var frozen = eggGrowthFrozen(pet)
  if (!frozen) pet.growth = clamp(pet.growth + GIFT_FEED_GROWTH, 0, 100000)
  var nextStage = 1 + Math.floor(pet.growth / 100)
  if (nextStage !== pet.stage) {
    pet.stage = nextStage
    addLog(pet, '长大啦！进化到新阶段', now)
  }
  addLog(pet, '投喂了' + gift.name + (frozen ? '' : '，成长 +' + GIFT_FEED_GROWTH), now)
  save(pet)
  return {
    ok: true,
    message: gift.name + '吃饱啦' + (frozen ? '（蛋待孵化，等级已冻结）' : '，成长 +' + GIFT_FEED_GROWTH) + '（今日投喂剩 ' + pet.quota.feed + ' 次）'
  }
}

function typeInfo(type) {
  return TYPES[type] || TYPES.cat
}

/** 是否处于「80 级待孵化」：蛋还没点，等级冻结，但健康照常扣 */
function eggGrowthFrozen(pet) {
  return !!pet && !pet.dead && !pet.eggHatched && (1 + Math.floor(pet.growth / 100)) >= 80
}

/**
 * 80 级待孵化：所有小动物伙伴都回到舞台（纯展示，不可投喂）。
 * 玩家已经收集到的萌可也要留在台上，避免「80 级换成固定 9 只」把萌可整批抹掉。
 * 这里用固定网格排位而不是随机散落：地面最多 11 只（5 只告别动物 + 6 只萌可），
 * 随机摆放会大面积互相压住，网格能保证不重叠，也更像一张合影。
 * 只影响展示数据，蛋的孵化判定（eggReady / markEggHatched）不经过这里。
 */
function getEggAnimals(pet) {
  var ground = []
  var sky = []
  for (var i = 0; i < TRAVEL_GIFTS.length; i++) {
    var g = TRAVEL_GIFTS[i]
    if (g.id === 'clip') continue  // 小发夹不是小动物
    ;(g.zone === 'sky' ? sky : ground).push(g)
  }
  // 补上存档里已收集的萌可（全部在地面）
  var gifts = (pet && pet.gifts) || []
  for (var m = 0; m < gifts.length; m++) {
    var mg = gifts[m]
    if (mg && MENGKE_ID_SET[mg.id]) ground.push(mg)
  }
  return layoutStage(ground, 'ground', true).concat(layoutStage(sky, 'sky', true))
}

/**
 * 把一组小动物按网格铺在 zone 区域内，保证互不重叠。
 * @param {boolean} fed 展示用 true（不显示投喂气泡）；调试用 false（可投喂）
 */
function layoutStage(items, zone, fed) {
  var n = items.length
  if (!n) return []
  var isGround = zone === 'ground'
  var yMin = isGround ? 78 : 18
  var yMax = isGround ? 92 : 52
  var xMin = isGround ? 7 : 6
  var xMax = isGround ? 93 : 94
  // 地面最多 6 列，超过就折成 2 行；天空最多 4 列一行
  var cols = Math.min(isGround ? 6 : 4, n)
  var rows = Math.ceil(n / cols)
  var out = []
  for (var i = 0; i < n; i++) {
    var it = items[i]
    var r = Math.floor(i / cols)
    var c = i % cols
    out.push({
      id: it.id,
      name: it.name,
      image: it.image,
      zone: zone,
      anim: it.anim || 'none',
      x: Math.round((xMin + ((c + 0.5) / cols) * (xMax - xMin)) * 10) / 10,
      y: Math.round((yMin + ((r + 0.5) / rows) * (yMax - yMin)) * 10) / 10,
      fed: fed !== false
    })
  }
  return out
}

/** 【孵化用】标记蛋已孵化，避免 80 级后每次刷新都重播特效 */
function markEggHatched() {
  var pet = read()
  if (!pet) return { ok: false, message: '还没有萌宠' }
  pet.eggHatched = true
  // 孵化＝这段旅程结束：小屋里的旅行礼物与萌可收藏一并重置
  pet.gifts = []
  pet.mengkeSeen = {}
  pet.mengkeLastAt = 0
  pet.mengkeMissTrips = 0
  save(pet)
  return { ok: true, message: '蛋已孵化' }
}

module.exports = {
  TYPES: TYPES,
  BUILTIN_TASKS: BUILTIN_TASKS,
  BASE_QUOTA: BASE_QUOTA,
  NO_FEED_GIFTS: NO_FEED_GIFTS,
  MENGKE_GIFTS: MENGKE_GIFTS,
  MENGKE_ID_SET: MENGKE_ID_SET,
  GIFT_FEED_GROWTH: GIFT_FEED_GROWTH,
  DAILY_HUNGER_COST: DAILY_HUNGER_COST,
  DAILY_CLEAN_COST: DAILY_CLEAN_COST,
  DAILY_GROWTH: DAILY_GROWTH,
  create: create,
  getPet: getPet,
  applyAction: applyAction,
  startTravel: startTravel,
  remainingMinutes: remainingMinutes,
  travelRemaining: travelRemaining,
  computeHealth: computeHealth,
  getTaskRecord: getTaskRecord,
  completeTask: completeTask,
  addTask: addTask,
  removeTask: removeTask,
  getQuota: getQuota,
  feedGift: feedGift,
  markEggHatched: markEggHatched,
  getEggAnimals: getEggAnimals,
  travelRemainingCount: travelRemaining,
  reset: reset,
  typeInfo: typeInfo
}
