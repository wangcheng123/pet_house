// utils/pet-audio.js
// 萌宠语音播放：单例 InnerAudioContext，短音效复用实例避免反复创建。
// 语音包为 128kbps 单声道 MP3，放主包 assets/audio/ 下。
// 音色映射：狗用 dog_*；猫用 cat_*；兔共用 cat_*（不再单独存 rabbit_*）。

// 场景 -> 各宠物的语音文件；play 为三句循环池
var SCENES = {
  // 打招呼（打开小程序时）
  welcome: {
    cat: '/assets/audio/cat_welcome.mp3',
    dog: '/assets/audio/dog_welcome.mp3',
    rabbit: '/assets/audio/cat_welcome.mp3'
  },
  // 摸摸头（点击宠物时）
  touch: {
    cat: '/assets/audio/cat_touch.mp3',
    dog: '/assets/audio/dog_touch.mp3',
    rabbit: '/assets/audio/cat_touch.mp3'
  },
  // 完成任务
  task: {
    cat: '/assets/audio/cat_task.mp3',
    dog: '/assets/audio/dog_task.mp3',
    rabbit: '/assets/audio/cat_task.mp3'
  },
  // 饿了（健康低于 50 时的饥饿提示）
  hungry: {
    cat: '/assets/audio/cat_hungry.mp3',
    dog: '/assets/audio/dog_hungry.mp3',
    rabbit: '/assets/audio/cat_hungry.mp3'
  },
  // 生病求助（抚摸生病中的萌宠时）
  sick: {
    cat: '/assets/audio/cat_sick.mp3',
    dog: '/assets/audio/dog_sick.mp3',
    rabbit: '/assets/audio/cat_sick.mp3'
  },
  // 招呼语音（点击「听它说话」）
  hello: {
    cat: '/assets/audio/cat_welcome.mp3',
    dog: '/assets/audio/dog_hello.mp3',
    rabbit: '/assets/audio/cat_welcome.mp3'
  },
  // 肚子饿求助
  hungry: {
    cat: '/assets/audio/cat_hungry.mp3',
    dog: '/assets/audio/dog_hungry.mp3',
    rabbit: '/assets/audio/cat_hungry.mp3'
  },
  // 逗玩：三句随机轮换（按 type 解析后再抽）
  play: {
    cat: [
      '/assets/audio/cat_play1.mp3',
      '/assets/audio/cat_play2.mp3',
      '/assets/audio/cat_play3.mp3'
    ],
    dog: [
      '/assets/audio/dog_play1.mp3',
      '/assets/audio/dog_play2.mp3',
      '/assets/audio/dog_play3.mp3'
    ],
    rabbit: [
      '/assets/audio/cat_play1.mp3',
      '/assets/audio/cat_play2.mp3',
      '/assets/audio/cat_play3.mp3'
    ]
  }
}

// 逗玩三句文案（与音频一一对应，供界面气泡展示）
var PLAY_LINES = [
  '亲亲，啵一个！',
  '今天也要喜欢我哦！',
  '我是不是最可爱？'
]

var ctx = null
var currentSrc = ''
var onEnded = null
// 上次播到的逗玩下标，避免连续重复同一句
var lastPlayIndex = -1
// 有音频正在播放但还没结束
var pending = false
// 页面进过后台（打开相册等原生页面），音频可能被系统中断，
// 下次播放时需要重建上下文，否则会出现「选图成功但没有声音」
var interrupted = false
// 播放失败后的重试次数，避免死循环
var retried = 0

function getContext(forceNew) {
  if (forceNew) {
    destroyContext()
  }
  if (ctx) return ctx
  try {
    // 原生实现（不加 useWebAudioImplement）：兼容性最好，
    // 从相册等原生页面返回后也不会出现「没有声音」的情况，代价是延迟略高
    ctx = wx.createInnerAudioContext()
    ctx.onError(function (res) {
      console.warn('[pet-audio] 播放失败', res && res.errMsg)
      // 从原生页面返回时最常见的坑：旧上下文已失效，play() 静默失败。
      // 这里重建上下文并延迟重播一次。
      if (pending && retried < 2) {
        retried += 1
        var src = currentSrc
        setTimeout(function () {
          replay(src)
        }, 150)
      }
    })
    ctx.onEnded(function () {
      pending = false
      retried = 0
      if (onEnded) {
        var cb = onEnded
        onEnded = null
        cb()
      }
    })
    return ctx
  } catch (error) {
    console.warn('[pet-audio] 创建音频上下文失败', error)
    return null
  }
}

/** 销毁当前音频上下文（重建前调用） */
function destroyContext() {
  if (!ctx) return
  try {
    ctx.stop()
    ctx.destroy()
  } catch (error) {
    // 忽略销毁异常
  }
  ctx = null
  currentSrc = ''
  onEnded = null
}

/**
 * 重新播放指定音频：重建上下文后从头播。
 * 用于「被系统打断后恢复」和「播放失败重试」。
 */
function replay(src) {
  if (!src) return false
  var audio = getContext(true)
  if (!audio) return false
  pending = true
  try {
    audio.stop()
    audio.src = src
    currentSrc = src
    audio.play()
    return true
  } catch (error) {
    console.warn('[pet-audio] 重播失败', error)
    pending = false
    return false
  }
}

function playSrc(src, callback) {
  // 上次播放被系统打断过：先重建上下文，保证这次真的有声音
  var fresh = interrupted
  interrupted = false
  var audio = getContext(fresh)
  if (!audio) {
    if (callback) callback()
    return
  }
  onEnded = callback || null
  pending = true
  retried = 0
  try {
    // 换源时重新赋值，同源直接从头播放
    if (currentSrc !== src) {
      audio.stop()
      audio.src = src
      currentSrc = src
    } else {
      audio.stop()
    }
    audio.play()
  } catch (error) {
    console.warn('[pet-audio] 播放异常', error)
    pending = false
    onEnded = null
    if (callback) callback()
  }
}

/**
 * 页面进入后台时调用：记下「可能被打断」。
 * 下一次播放会自动重建音频上下文。
 */
function markInterrupted() {
  interrupted = true
}

/** 从数组里随机取一项，尽量避开上一次 */
function pickVariant(list) {
  if (!list || !list.length) return null
  if (list.length === 1) return list[0]
  var idx = Math.floor(Math.random() * list.length)
  if (idx === lastPlayIndex) {
    idx = (idx + 1) % list.length
  }
  lastPlayIndex = idx
  return list[idx]
}

/**
 * 播放指定场景的语音。
 * @param {string} scene welcome / touch / task / sick / hello / play
 * @param {string} type 宠物类型 cat / dog / rabbit
 * @param {function} callback 播放结束回调
 * @return {number} play 场景返回本次句序 0/1/2，其它场景 -1
 */
function play(scene, type, callback) {
  var group = SCENES[scene]
  if (!group) return -1
  var entry = group[type] || group.cat
  if (!entry) return -1

  if (Array.isArray(entry)) {
    var src = pickVariant(entry)
    if (!src) return -1
    playSrc(src, callback)
    return lastPlayIndex
  }

  playSrc(entry, callback)
  return -1
}

/**
 * 逗玩语音：随机播一句，并返回对应文案下标（-1 失败）。
 * @param {string} type cat / dog / rabbit
 * @param {function} callback 播放结束回调
 * @return {{index:number, text:string}}
 */
function playPlay(type, callback) {
  var index = play('play', type, callback)
  if (index < 0) {
    return { index: -1, text: '' }
  }
  return { index: index, text: PLAY_LINES[index] || '' }
}

/** 页面卸载时释放音频资源，避免内存泄漏 */
function destroy() {
  destroyContext()
  pending = false
  interrupted = false
  retried = 0
  lastPlayIndex = -1
}

module.exports = {
  play: play,
  playPlay: playPlay,
  PLAY_LINES: PLAY_LINES,
  markInterrupted: markInterrupted,
  /** 播放指定音频文件（如小动物的求喂/吃饱语音） */
  playFile: function (src, callback) {
    if (!src) return
    playSrc(src, callback)
  },
  playHello: function (type) {
    play('hello', type)
  },
  destroy: destroy
}
