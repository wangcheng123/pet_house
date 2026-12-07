// utils/pet-store.js
// 萌宠养成本地数据层：时间衰减、成长、小病/大病、照顾动作与旅行

var STORAGE_KEY = 'pet_game_v1'
var HOUR = 60 * 60 * 1000
var DAY = 24 * HOUR
var TRAVEL_DURATION = 2 * HOUR
var TRAVEL_LIMIT = 2
var MINOR_LINE = 50
var MAJOR_LINE = 20
// 吃药后饥饿/干净补到的值，健康会回到该值并脱离大病（>MAJOR_LINE）
var MEDICINE_HEAL = 25
var PLAY_LIMIT = 3
var PLAY_COOLDOWN = 15 * 60 * 1000
// 每日基础配额：默认为 0，投喂/洗澡次数只能靠完成任务获得，每天 0 点清零
var BASE_QUOTA = { feed: 0, bath: 0 }

// 每日固定结算（每满 24 小时一次）：饥饿 -10、干净 -10，成长 +20
var DAILY_HUNGER_COST = 10
var DAILY_CLEAN_COST = 10
var DAILY_GROWTH = 20
// 健康权重：健康与饥饿、干净成反比（缺口越大健康越低），任一归零健康即归零
var HEALTH_HUNGER_WEIGHT = 0.5
var HEALTH_CLEAN_WEIGHT = 0.5

// 内置任务：数学打卡(+投喂)、拼音打卡(+洗澡)、阅读打卡(+投喂)
var BUILTIN_TASKS = [
  { id: 'builtin_math', name: '数学打卡', reward: 'feed', builtin: true },
  { id: 'builtin_pinyin', name: '拼音打卡', reward: 'bath', builtin: true },
  { id: 'builtin_reading', name: '阅读打卡', reward: 'feed', builtin: true }
]

// 旅行礼物：发夹和青蛙在地面，蝴蝶/蜻蜓在天上
var TRAVEL_GIFTS = [
  { id: 'clip', name: '小发夹', image: '/assets/travel/clip.png', zone: 'ground' },
  { id: 'frog', name: '小青蛙', image: '/assets/travel/frog.png', zone: 'ground' },
  { id: 'butterfly', name: '小蝴蝶', image: '/assets/travel/butterfly.png', zone: 'sky' },
  { id: 'dragonfly', name: '小蜻蜓', image: '/assets/travel/dragonfly.png', zone: 'sky' }
]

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
    var pet = wx.getStorageSync(STORAGE_KEY) || null
    if (pet && Array.isArray(pet.gifts)) {
      // 旧存档地面礼物可能还在半空，夹回地毯带（约 80%–90%）
      for (var i = 0; i < pet.gifts.length; i++) {
        var g = pet.gifts[i]
        if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') continue
        if (g.zone === 'ground' && (g.y < 78 || g.y > 92)) {
          g.y = Math.round((80 + Math.random() * 8) * 10) / 10
        }
      }
    }
    return pet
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

// 按真实流逝时间结算：
// 每满 24 小时固定扣 10 点饥饿、10 点干净，成长 +20（不再按小时衰减）；
// 健康值始终由饥饿/干净派生，健康归零即死亡；满 100 成长升一个阶段。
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
    addLog(pet, '休息好啦，又可以逗玩了', time)
    changed = true
  }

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
  // 旅行每天限 2 次，用独立的 travelDate 判断，跨天重置
  if (typeof pet.travelDate !== 'string' || pet.travelDate !== today) {
    pet.travelDate = today
    pet.travelCount = 0
    changed = true
  }
  if (typeof pet.travelCount !== 'number') pet.travelCount = 0
  // 礼物也在每天凌晨清零，用独立的 giftDate 判断
  if (pet.giftDate !== today) {
    if (pet.gifts && pet.gifts.length) {
      pet.gifts = []
      changed = true
    }
    pet.giftDate = today
    changed = true
  }
  if (!pet.gifts) pet.gifts = []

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

  // 每天固定结算：每满 24 小时扣 10 点饥饿、10 点干净，成长 +20
  if (typeof pet.lastDailyAt !== 'number') {
    // 旧存档升级：从当前时间起按“天”重新起算，旧的按小时衰减不再补扣
    pet.lastDailyAt = time
    changed = true
  }
  if (!pet.dead) {
    var days = Math.floor((time - pet.lastDailyAt) / DAY)
    if (days > 0) {
      // 逐天结算：健康归零当天就停下，死亡后的天数不再扣减也不再成长
      var survived = 0
      while (survived < days) {
        pet.hunger = clamp(pet.hunger - DAILY_HUNGER_COST, 0, 100)
        pet.clean = clamp(pet.clean - DAILY_CLEAN_COST, 0, 100)
        pet.growth = clamp(pet.growth + DAILY_GROWTH, 0, 100000)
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
    hunger: 75,
    clean: 75,
    // 健康由饥饿/干净派生：0.5 × 75 + 0.5 × 75 = 75
    health: 75,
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
    gifts: [],
    giftDate: null,
    createdAt: now,
    lastDailyAt: now,
    lastTickAt: now,
    lastGrowthAt: now,
    playsLeft: PLAY_LIMIT,
    playCooldownUntil: 0,
    // 每日任务完成记录：{ date: 'YYYY-MM-DD', done: { taskId: 1 } }
    taskRecord: null,
    // 任务列表（可自定义增删）
    taskList: BUILTIN_TASKS.map(function (item) {
      return { id: item.id, name: item.name, reward: item.reward, builtin: true }
    }),
    // 剩余投喂/洗澡次数，靠完成任务增加；每天凌晨清零回基础配额
    quota: { feed: BASE_QUOTA.feed, bath: BASE_QUOTA.bath },
    quotaDate: null,
    logs: []
  }
  addLog(pet, '来到了你的小屋，啵～', now)
  pet.taskRecord = { date: todayKey(now), done: {} }
  pet.quotaDate = todayKey(now)
  pet.travelDate = todayKey(now)
  pet.giftDate = todayKey(now)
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
  // 生病（小病/大病）时禁用逗玩，避免越玩越虚弱
  if (action === 'play' && condition !== 'healthy') {
    return { ok: false, message: '它生病了，先别逗它玩，照顾好它吧' }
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
    message = '吃饱啦，饥饿 +25（今日投喂剩 ' + pet.quota.feed + ' 次）'
    logText = '投喂了 ' + pet.name
  } else if (action === 'bath') {
    if (!pet.quota || pet.quota.bath <= 0) {
      return { ok: false, message: '洗澡次数不足，先完成「今日任务」赚次数' }
    }
    pet.clean = clamp(pet.clean + 25, 0, 100)
    pet.quota.bath -= 1
    message = '洗香香，干净 +25（今日洗澡剩 ' + pet.quota.bath + ' 次）'
    logText = '给 ' + pet.name + ' 洗了个澡'
  } else if (action === 'play') {
    if (pet.playCooldownUntil && now < pet.playCooldownUntil) {
      var left = Math.ceil((pet.playCooldownUntil - now) / 60000)
      return { ok: false, message: '逗玩冷却中，还需 ' + left + ' 分钟' }
    }
    pet.hunger = clamp(pet.hunger - 5, 0, 100)
    pet.clean = clamp(pet.clean - 5, 0, 100)
    pet.playsLeft = Math.max(0, pet.playsLeft - 1)
    message = '玩得好开心，饥饿/干净各 -5（健康也跟着降 5）'
    logText = '和 ' + pet.name + ' 玩了一会儿'
    if (pet.playsLeft === 0) {
      pet.playCooldownUntil = now + PLAY_COOLDOWN
      message += '；3 次用完，冷却 15 分钟'
    }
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

// 出门旅行：离家 2 小时，期间所有照顾功能禁用；
// 饥饿/干净各 -25，成长 +5；每天最多 2 次。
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
  if (travelRemaining(pet) <= 0) {
    return { ok: false, message: '今天的旅行次数用完了，明天再来吧' }
  }

  pet.travelCount = (pet.travelCount || 0) + 1
  pet.traveling = true
  pet.travelEndAt = now + TRAVEL_DURATION
  pet.hunger = clamp(pet.hunger - 25, 0, 100)
  pet.clean = clamp(pet.clean - 25, 0, 100)
  pet.growth = clamp(pet.growth + 5, 0, 100000)
  addLog(pet, '出门旅行啦，2 小时后回来', now)
  sync(pet, now)
  save(pet)
  var left = travelRemaining(pet)
  return { ok: true, message: '旅行开始！2 小时后回家，成长 +5（今日还剩 ' + left + ' 次）' }
}

function remainingMinutes(pet) {
  if (!pet || !pet.traveling) return 0
  return Math.max(1, Math.ceil((pet.travelEndAt - Date.now()) / 60000))
}

/** 今日剩余旅行次数 */
function travelRemaining(pet) {
  if (!pet) return TRAVEL_LIMIT
  var used = typeof pet.travelCount === 'number' ? pet.travelCount : 0
  return Math.max(0, TRAVEL_LIMIT - used)
}

/** 从礼物池里随机挑一个（不含 head 区，发夹由独立逻辑处理以避免重复戴多个） */
function pickGift() {
  var idx = Math.floor(Math.random() * TRAVEL_GIFTS.length)
  return TRAVEL_GIFTS[idx]
}

/**
 * 旅行回家时结算礼物：
 * 从「尚未拥有」的礼物里随机挑一个（不重复），
 * 发夹/青蛙落地面，蝴蝶/蜻蜓飞天上，分配不重叠的位置。
 * 4 个礼物都集齐后就不再带回（旅行为空手而归）。
 */
function giftForReturn(pet) {
  if (!pet.gifts) pet.gifts = []
  var owned = {}
  for (var i = 0; i < pet.gifts.length; i++) owned[pet.gifts[i].id] = true

  var cands = TRAVEL_GIFTS.filter(function (g) { return !owned[g.id] })
  if (!cands.length) return null   // 集齐了，空手而归

  var pick = cands[Math.floor(Math.random() * cands.length)]
  var pos = giftPosition(pick, pet.gifts, pick.zone)
  pet.gifts.push({ id: pick.id, name: pick.name, image: pick.image, zone: pick.zone, x: pos.x, y: pos.y })
  return pick
}

/**
 * 给礼物分配一个不与已有礼物重叠的位置（百分比坐标，相对宠物区容器）。
 * - 地面礼物（发夹/青蛙）：x∈[8,92]、y∈[80,88]
 * - 天空礼物（蝴蝶/蜻蜓）：x∈[6,94]、y∈[20,56]
 * 逐一与已有礼物做距离检查：横向或纵向任一小于阈值即视为重叠，重新掷点。
 * 同 zone 内更宽松（横向也算重叠），跨 zone 纵向天然分得很开。
 */
function giftPosition(gift, existing, zone) {
  var isGround = zone === 'ground'
  var tries = 0
  while (tries < 60) {
    tries++
    var x = isGround ? 8 + Math.random() * 84 : 6 + Math.random() * 88
    var y = isGround ? 80 + Math.random() * 8 : 20 + Math.random() * 36
    var overlap = false
    for (var i = 0; i < existing.length; i++) {
      var e = existing[i]
      if (!e || typeof e.x !== 'number' || typeof e.y !== 'number') continue
      var dx = Math.abs(e.x - x)
      var dy = Math.abs(e.y - y)
      // 同一区域：横向/纵向都用严格阈值；不同区域 y 差很大天然不重叠
      if (isGround === (e.zone === 'ground')) {
        if (dx < 30 && dy < 26) { overlap = true; break }
      } else {
        // 跨区域：只可能是纵向足够远，但仍兜底检查
        if (dx < 30 && dy < 26) { overlap = true; break }
      }
    }
    if (!overlap) return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
  }
  // 60 次都没找到就错开固定位置（几乎不可能发生，兜底防死循环）
  return { x: isGround ? 20 + Math.random() * 60 : 30 + Math.random() * 40, y: isGround ? 84 : 30 }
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

/** 【调试用】给当前宠物一次性塞满全部 4 个礼物，用于查看真实摆放效果。 */
function debugFillGifts() {
  var pet = read()
  if (!pet) return { ok: false, message: '还没有萌宠' }
  pet.gifts = []
  for (var i = 0; i < TRAVEL_GIFTS.length; i++) {
    var g = TRAVEL_GIFTS[i]
    var pos = giftPosition(g, pet.gifts, g.zone)
    pet.gifts.push({ id: g.id, name: g.name, image: g.image, zone: g.zone, x: pos.x, y: pos.y })
  }
  pet.giftDate = todayKey(Date.now())
  save(pet)
  return { ok: true, message: '已放入全部礼物' }
}

function typeInfo(type) {
  return TYPES[type] || TYPES.cat
}

module.exports = {
  TYPES: TYPES,
  BUILTIN_TASKS: BUILTIN_TASKS,
  BASE_QUOTA: BASE_QUOTA,
  DAILY_HUNGER_COST: DAILY_HUNGER_COST,
  DAILY_CLEAN_COST: DAILY_CLEAN_COST,
  DAILY_GROWTH: DAILY_GROWTH,
  create: create,
  getPet: getPet,
  applyAction: applyAction,
  startTravel: startTravel,
  remainingMinutes: remainingMinutes,
  travelRemaining: travelRemaining,
  playCooldownMinutes: playCooldownMinutes,
  playRemaining: playRemaining,
  computeHealth: computeHealth,
  getTaskRecord: getTaskRecord,
  completeTask: completeTask,
  addTask: addTask,
  removeTask: removeTask,
  getQuota: getQuota,
  travelRemainingCount: travelRemaining,
  debugFillGifts: debugFillGifts,
  reset: reset,
  typeInfo: typeInfo
}
