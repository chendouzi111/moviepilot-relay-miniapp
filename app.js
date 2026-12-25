const mpPush = require('./utils/push');

const originalPage = Page;
const NO_AUTO_PUSH = /^pages\/(relay|gateway|agent|login)\//;

// 给所有页面注入内容页点击补订阅次数；NAS 绑定页/网关/智能助手已有各自实现
Page = function (options) {
  const opts = Object.assign({}, options);
  const origShow = opts.onShow;
  const origHide = opts.onHide;
  const origUnload = opts.onUnload;
  opts.onShow = function () {
    if (typeof origShow === 'function') origShow.apply(this, arguments);
    const route = String(this.route || '');
    if (!NO_AUTO_PUSH.test(route)) mpPush.start(this);
  };
  opts.onHide = function () {
    mpPush.stop(this);
    if (typeof origHide === 'function') origHide.apply(this, arguments);
  };
  opts.onUnload = function () {
    mpPush.stop(this);
    if (typeof origUnload === 'function') origUnload.apply(this, arguments);
  };
  if (typeof opts.onPageTap !== 'function') {
    opts.onPageTap = function () { mpPush.onTap(this); };
  }
  return originalPage(opts);
};

App({
  onLaunch() {
    // 启动逻辑保持简单：登录态与校验都在页面中处理
  }
});
