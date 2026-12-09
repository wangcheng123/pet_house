// guide.js
// 分包页面：玩法说明
Page({
  data: {
    actions: [
      { key: 'feed', icon: '/assets/icons/food.png', name: '投喂', effect: '饥饿 +25', note: '次数需完成任务获得，每次消耗 1 次' },
      { key: 'bath', icon: '/assets/icons/soap.png', name: '洗澡', effect: '干净 +25', note: '次数需完成任务获得，每次消耗 1 次' },
      { key: 'play', icon: '/assets/icons/ball.png', name: '逗玩', effect: '饥饿/干净各 -1', note: '不限次数，随时想玩就玩' },
      { key: 'medicine', icon: '/assets/icons/med.png', name: '吃药', effect: '饥饿/干净补到 20', note: '仅大病时出现，健康随之回到 20' },
      { key: 'travel', icon: '/assets/icons/bag.png', name: '出去旅行', effect: '各 -5，成长 +5', note: '离家 2 小时，期间照常照顾，次数不限' }
    ],
    conditions: [
      { icon: '/assets/icons/happy.png', name: '健康', desc: '健康 50 以上，开心陪伴中' },
      { icon: '/assets/icons/face-sad.png', name: '小病', desc: '健康低于 50，会饿肚子或脏兮兮' },
      { icon: '/assets/icons/face-pain.png', name: '大病', desc: '健康低于 20，只能吃药，其他功能隐藏' },
      { icon: '/assets/icons/face-sad.png', name: '离开', desc: '健康归零，界面变灰、所有按钮禁用，只能重新领养' }
    ]
  }
})
