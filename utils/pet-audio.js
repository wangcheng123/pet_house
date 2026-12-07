// utils/pet-audio.js
// 萌宠语音播放：单例 InnerAudioContext，短音效复用实例避免反复创建。
// 语音包为 128kbps 单声道 MP3，放主包 assets/audio/ 下。

// 场景 -> 各宠物的语音文件
var SCENES = {
  // 打招呼（打开小程序时）
  welcome: {
    rabbit: '/assets/audio/rabbit_welcome.mp3',
    cat: '/assets/audio/cat_welcome.mp3',
    dog: '/assets/audio/dog_welcome.mp3'
  },
  // 摸摸头（点击宠物时）
  touch: {
    rabbit: '/assets/audio/rabbit_touch.mp3',
    cat: '/assets/audio/cat_touch.mp3',
    dog: '/assets/audio/dog_touch.mp3'
  },
  // 完成任务
  task: {
    rabbit: '/assets/audio/rabbit_task.mp3',
    cat: '/assets/audio/cat_task.mp3',
    dog: '/assets/audio/dog_task.mp3'
  },
  // 生病求助（抚摸生病中的萌宠时）
  sick: {
    rabbit: '/assets/audio/rabbit_sick.mp3',
    cat: '/assets/audio/cat_sick.mp3',
    dog: '/assets/audio/dog_sick.mp3'
  },
  // 招呼语音（点击「听它说话」）
  hello: {
    rabbit: '/assets/audio/rabbit_hello.mp3',
    cat: '/assets/audio/cat_hello.mp3',
    dog: '/assets/audio/dog_hello.mp3'
  }
}

var ctx = null
var currentSrc = ''
var onEnded = null

function getContext() {
  if (ctx) return ctx
  try {
    // 短音频、播放频繁：WebAudio 底层延迟更低（基础库 2.19.0+）
    ctx = wx.createInnerAudioContext({ useWebAudioImplement: true })
    ctx.onError(function (res) {
      console.warn('[pet-audio] 播放失败', res && res.errMsg)
    })
    ctx.onEnded(function () {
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

function playSrc(src, callback) {
  var audio = getContext()
  if (!audio) {
    if (callback) callback()
    return
  }
  onEnded = callback || null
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
    onEnded = null
    if (callback) callback()
  }
}

/**
 * 播放指定场景的语音。
 * @param {string} scene welcome / touch / task / sick / hello
 * @param {string} type 宠物类型 cat / dog / rabbit
 * @param {function} callback 播放结束回调
 */
function play(scene, type, callback) {
  var group = SCENES[scene]
  if (!group) return
  var src = group[type] || group.cat
  if (!src) return
  playSrc(src, callback)
}

/** 页面卸载时释放音频资源，避免内存泄漏 */
function destroy() {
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

module.exports = {
  play: play,
  playHello: function (type) {
    play('hello', type)
  },
  destroy: destroy
}
