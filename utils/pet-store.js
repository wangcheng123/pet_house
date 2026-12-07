// utils/pet-store.js
// 萌宠养成本地数据层：时间衰减、成长、小病/大病、照顾动作与旅行

var STORAGE_KEY = 'pet_game_v1'
var HOUR = 60 * 60 * 1000
var DAY = 24 * HOUR
var MINOR_LINE = 50
var MAJOR_LINE = 20
var PLAY_LIMIT = 3
var PLAY_COOLDOWN = 15 * 60 * 1000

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
    return wx.getStorageSync(STORAGE_KEY) || null
  } catch (error) {
    return null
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

function addLog(pet, text, now) {
  if (!pet || !text) return
  if (!pet.logs || !Array.isArray(pet.logs)) pet.logs = []
  pet.logs.unshift({ text: text, time: now })
  if (pet.logs.length > 20) pet.logs = pet.logs.slice(0, 20)
}

// 50 以下小病，20 以下大病；大病才出现吃药入口
function getCondition(pet) {
  if (!pet) return 'healthy'
  if (pet.hunger < MAJOR_LINE || pet.clean < MAJOR_LINE || pet.health < MAJOR_LINE) return 'major'
  if (pet.hunger < MINOR_LINE || pet.clean < MINOR_LINE || pet.health < MINOR_LINE) return 'minor'
  return 'healthy'
}

// 按真实流逝时间结算：
// 每小时饥饿/干净 -25；小病时健康 -1/小时，大病时 -2/小时；
// 每 24 小时成长 +1；满 100 成长升一个阶段。
function sync(pet, now) {
  if (!pet) return null
  var time = now || Date.now()
  var changed = false
  var previousCondition = pet.condition || getCondition(pet)

  if (typeof pet.playsLeft !== 'number') pet.playsLeft = PLAY_LIMIT
  if (!pet.playCooldownUntil) pet.playCooldownUntil = 0
  if (pet.playCooldownUntil && time >= pet.playCooldownUntil) {
    pet.playCooldownUntil = 0
    pet.playsLeft = PLAY_LIMIT
    addLog(pet, '休息好啦，又可以逗玩 3 次', time)
    changed = true
  }

  if (pet.traveling && time >= pet.travelEndAt) {
    pet.traveling = false
    pet.travelEndAt = 0
    addLog(pet, '旅行结束，开开心心回家啦', time)
    changed = true
  }

  var hours = Math.floor((time - pet.lastTickAt) / HOUR)
  if (hours > 0) {
    pet.hunger = clamp(pet.hunger - hours * 25, 0, 100)
    pet.clean = clamp(pet.clean - hours * 25, 0, 100)
    var decayCondition = getCondition(pet)
    // 健康随饥饿/干净一起掉：基础 -2/小时；小病额外 -1，大病额外 -2；都健康时自愈 +1
    var healthDelta = -2 * hours
    if (decayCondition === 'major') healthDelta -= 2 * hours
    else if (decayCondition === 'minor') healthDelta -= hours
    else healthDelta += hours
    pet.health = clamp(pet.health + healthDelta, 0, 100)
    pet.lastTickAt += hours * HOUR
    changed = true
  }

  var days = Math.floor((time - pet.lastGrowthAt) / DAY)
  if (days > 0) {
    pet.growth = clamp(pet.growth + days, 0, 100000)
    pet.lastGrowthAt += days * DAY
    changed = true
  }

  var nextStage = 1 + Math.floor(pet.growth / 100)
  if (nextStage !== pet.stage) {
    pet.stage = nextStage
    addLog(pet, '长大啦！现在是阶段 ' + nextStage, time)
    changed = true
  }

  var condition = getCondition(pet)
  if (condition !== previousCondition) {
    pet.condition = condition
    pet.sick = condition !== 'healthy'
    if (condition === 'major') addLog(pet, '病得很重！快吃药并补充饥饿/干净', time)
    else if (condition === 'minor') addLog(pet, '有点小病，记得投喂或洗澡', time)
    else addLog(pet, '身体恢复健康啦', time)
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
    hunger: 75,
    clean: 75,
    health: 100,
    growth: 0,
    stage: 1,
    condition: 'healthy',
    sick: false,
    traveling: false,
    travelEndAt: 0,
    createdAt: now,
    lastTickAt: now,
    lastGrowthAt: now,
    playsLeft: PLAY_LIMIT,
    playCooldownUntil: 0,
    logs: []
  }
  addLog(pet, '来到了你的小屋，啵～', now)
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

  if (pet.traveling) {
    return { ok: false, message: '旅行中，回来后再照顾它吧' }
  }

  var condition = getCondition(pet)
  if (condition === 'major' && action !== 'medicine') {
    return { ok: false, message: '大病中，只能吃药' }
  }
  if (action === 'medicine' && condition !== 'major') {
    return { ok: false, message: '没有大病，不需要吃药' }
  }

  var message = ''
  if (action === 'feed') {
    pet.hunger = clamp(pet.hunger + 25, 0, 100)
    message = '吃饱啦，饥饿 +25'
  } else if (action === 'bath') {
    pet.clean = clamp(pet.clean + 25, 0, 100)
    message = '洗香香，干净 +25'
  } else if (action === 'play') {
    if (pet.playCooldownUntil && now < pet.playCooldownUntil) {
      var left = Math.ceil((pet.playCooldownUntil - now) / 60000)
      return { ok: false, message: '逗玩冷却中，还需 ' + left + ' 分钟' }
    }
    pet.hunger = clamp(pet.hunger - 5, 0, 100)
    pet.clean = clamp(pet.clean - 5, 0, 100)
    pet.health = clamp(pet.health - 5, 0, 100)
    pet.playsLeft = Math.max(0, pet.playsLeft - 1)
    message = '玩得好开心，饥饿/干净/健康各 -5'
    if (pet.playsLeft === 0) {
      pet.playCooldownUntil = now + PLAY_COOLDOWN
      message += '；3 次用完，冷却 15 分钟'
    }
  } else if (action === 'medicine') {
    pet.health = clamp(pet.health + 30, 0, 100)
    pet.hunger = Math.max(pet.hunger, MAJOR_LINE)
    pet.clean = Math.max(pet.clean, MAJOR_LINE)
    message = '吃完药，脱离大病啦'
  } else {
    return { ok: false, message: '未知照顾动作' }
  }

  addLog(pet, message, now)
  sync(pet, now)
  save(pet)
  return { ok: true, message: message }
}

// 出门旅行：离家 1 小时，期间所有照顾功能禁用；
// 饥饿/干净各 -25，成长 +5；旅行这一小时不再重复扣时间衰减。
function startTravel() {
  var now = Date.now()
  var pet = read()
  if (!pet) return { ok: false, message: '还没有萌宠' }
  sync(pet, now)

  if (pet.traveling) {
    return { ok: false, message: '它已经在旅行啦' }
  }
  if (getCondition(pet) === 'major') {
    return { ok: false, message: '大病中，只能先吃药' }
  }

  pet.traveling = true
  pet.travelEndAt = now + HOUR
  pet.lastTickAt = pet.travelEndAt
  pet.hunger = clamp(pet.hunger - 25, 0, 100)
  pet.clean = clamp(pet.clean - 25, 0, 100)
  pet.growth = clamp(pet.growth + 5, 0, 100000)
  addLog(pet, '出门旅行啦，1 小时后回来，成长 +5', now)
  sync(pet, now)
  save(pet)
  return { ok: true, message: '旅行开始！1 小时后回家，成长 +5' }
}

function remainingMinutes(pet) {
  if (!pet || !pet.traveling) return 0
  return Math.max(1, Math.ceil((pet.travelEndAt - Date.now()) / 60000))
}

function playCooldownMinutes(pet) {
  if (!pet || !pet.playCooldownUntil) return 0
  return Math.max(0, Math.ceil((pet.playCooldownUntil - Date.now()) / 60000))
}

function playRemaining(pet) {
  if (!pet) return 0
  if (typeof pet.playsLeft !== 'number') return PLAY_LIMIT
  return Math.max(0, Math.min(PLAY_LIMIT, pet.playsLeft))
}

function reset() {
  try {
    wx.removeStorageSync(STORAGE_KEY)
  } catch (error) {
    // 忽略存储清理异常
  }
}

function typeInfo(type) {
  return TYPES[type] || TYPES.cat
}

module.exports = {
  TYPES: TYPES,
  create: create,
  getPet: getPet,
  applyAction: applyAction,
  startTravel: startTravel,
  remainingMinutes: remainingMinutes,
  playCooldownMinutes: playCooldownMinutes,
  playRemaining: playRemaining,
  reset: reset,
  typeInfo: typeInfo
}
