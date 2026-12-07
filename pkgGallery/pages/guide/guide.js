// guide.js
// 分包页面：玩法说明
Page({
  data: {
    actions: [
      { key: 'feed', icon: '/assets/icons/food.png', name: '投喂', effect: '饥饿 +25', note: '它会撒娇摆动' },
      { key: 'bath', icon: '/assets/icons/soap.png', name: '洗澡', effect: '干净 +25', note: '抖抖毛，泡泡飞舞' },
      { key: 'play', icon: '/assets/icons/ball.png', name: '逗玩', effect: '饥饿/干净/健康 各 -5', note: '每轮 3 次，用完冷却 15 分钟' },
      { key: 'medicine', icon: '/assets/icons/med.png', name: '吃药', effect: '健康 +30', note: '仅大病时出现' },
      { key: 'travel', icon: '/assets/icons/bag.png', name: '出去旅行', effect: '各 -25，成长 +5', note: '离家 1 小时，期间功能禁用' }
    ],
    conditions: [
      { icon: '/assets/icons/happy.png', name: '健康', desc: '三个数值都在 50 以上，开心陪伴中' },
      { icon: '/assets/icons/face-sad.png', name: '小病', desc: '任意一项低于 50，会饿肚子或脏兮兮' },
      { icon: '/assets/icons/face-pain.png', name: '大病', desc: '任意一项低于 20，只能吃药，其他功能隐藏' }
    ]
  }
})
