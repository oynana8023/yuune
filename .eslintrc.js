module.exports = {
  root: true,
  extends: '@react-native',
  ignorePatterns: [
    'android/',
    // 兼容层第三方音源脚本独立运行在沙箱，不参与 App 源码 lint
    'plugins/bilibili-free-source.js',
    'plugins/netease-free-source.js',
    'plugins/audius-free-source.js',
  ],
  rules: {
    // 主题色随场景动态计算，样式必须内联传入；静态内联样式规则不适用。
    'react-native/no-inline-styles': 'off',
    // 显式 void 用于标记「故意不等待的 Promise」，比静默丢弃更清晰。
    'no-void': 'off',
    // 颜色解析与粒子坐标使用位运算，属于预期写法。
    'no-bitwise': 'off',
  },
};
