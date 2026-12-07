// utils/pet-audio.js
// 萌宠语音播放：单例 InnerAudioContext，短音效复用实例避免反复创建。
// 语音包为 128kbps 单声道 MP3，放主包 assets/audio/ 下。

var SRC = {
  rabbit: '/assets/audio/rabbit_hello.mp3',
  cat: '/assets/audio/cat_hello.mp3',
  dog: '/assets/audio/dog_hello.mp3'
}

var ctx = null
var currentSrc = ''

function getContext() {
  if (ctx) return ctx
  try {
    // 短音频、播放频繁：WebAudio 底层延迟更低（基础库 2.19.0+）
    ctx = wx.createInnerAudioContext({ useWebAudioImplement: true })
    ctx.onError(function (res) {
      console.warn('[pet-audio] 播放失败', res && res.errMsg)
    })
    return ctx
  } catch (error) {
    console.warn('[pet-audio] 创建音频上下文失败', error)
    return null
  }
}

/**
 * 播放指定宠物的招呼语音。
 * @param {string} type 宠物类型 cat / dog / rabbit
 */
function playHello(type) {
  var src = SRC[type] || SRC.cat
  var audio = getContext()
  if (!audio) return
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
  }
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
}

module.exports = {
  playHello: playHello,
  destroy: destroy
}
