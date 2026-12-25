// 内容页统一的订阅消息提醒次数补量：页面点击自动 +1（已勾选“总是保持以上选择”后无需弹窗）
const api = require('./api');
const auth = require('./auth');
const relay = require('./relay');
const config = require('./config');

const PUSH_QUOTA_MAX = 200;
const TPL = () => String(config.subscribeTemplateId || 'gfJIkJSZ2nv4kGZmZPxPXio6rUnDCTDnettczGmQsGs');

function canUse(page) {
  try {
    const site = relay.currentSite && relay.currentSite();
    return !!(site && auth.getToken());
  } catch (e) { return false; }
}

function checkAlways(page) {
  if (typeof wx.getSetting !== 'function') return;
  try {
    wx.getSetting({
      withSubscriptions: true,
      success: (res) => {
        const sub = (res && res.subscriptionsSetting) || {};
        const items = sub.itemSettings || {};
        page._mpPushAlways = sub.mainSwitch !== false && items[TPL()] === 'accept';
      },
      fail: () => {}
    });
  } catch (e) { /* ignore */ }
}

function bindWechat(page) {
  if (page._mpPushBound) return;
  page._mpPushBound = true;
  if (typeof wx.login !== 'function') return;
  wx.login({
    success: (res) => {
      const code = (res && res.code) || '';
      if (!code) return;
      api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/bind', method: 'POST', data: { code } }).catch(() => {});
    }
  });
}

function refresh(page) {
  if (!canUse(page)) {
    if (page.data && page.data.pushQuota) page.setData({ pushQuota: 0, pushReady: false });
    return;
  }
  api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/status', method: 'GET', timeout: 10000 })
    .then((data) => {
      if (!data) return;
      page.setData({ pushQuota: Number(data.quota) || 0, pushReady: !!data.push_ready });
      checkAlways(page);
      if (!data.bound) bindWechat(page);
    })
    .catch(() => {});
}

function start(page) {
  if (!page || page._mpPushTimer) return;
  refresh(page);
  page._mpPushTimer = setInterval(() => { refresh(page); }, 20000);
}

function stop(page) {
  if (page && page._mpPushTimer) {
    clearInterval(page._mpPushTimer);
    page._mpPushTimer = null;
  }
}

function onTap(page) {
  if (!page || !canUse(page) || !page.data.pushReady) return;
  if (Number(page.data.pushQuota || 0) >= PUSH_QUOTA_MAX) return;
  if (page._mpPushBusy || page._mpPushDenied) return;
  checkAlways(page);
  if (!page._mpPushAlways) {
    if (page._mpPushAttempted) return;
    page._mpPushAttempted = true;
  }
  requestOne(page, true);
}

function requestOne(page, auto) {
  if (!page.data.pushReady || typeof wx.requestSubscribeMessage !== 'function') return;
  if (page._mpPushBusy) return;
  const quota = Number(page.data.pushQuota || 0);
  if (quota >= PUSH_QUOTA_MAX) return;
  const tmpl = TPL();
  page._mpPushBusy = true;
  wx.requestSubscribeMessage({
    tmplIds: [tmpl],
    success: (res) => {
      page._mpPushBusy = false;
      const status = res && res[tmpl];
      if (status === 'accept' || status === 'acceptWithAlert' || status === 'acceptWithAudio') {
        page.setData({ pushQuota: Math.min(PUSH_QUOTA_MAX, quota + 1) });
        api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/quota', method: 'POST', data: { count: 1 } })
          .then((data) => {
            const latest = Number((data && data.quota) || 0);
            if (latest > Number(page.data.pushQuota || 0)) page.setData({ pushQuota: Math.min(PUSH_QUOTA_MAX, latest) });
          })
          .catch(() => {});
        if (!auto) wx.showToast({ title: '微信提醒 +1，共 ' + page.data.pushQuota + ' 条', icon: 'none' });
        else if (!page._mpPushAlways) {
          setTimeout(() => checkAlways(page), 300);
          wx.showToast({ title: '已开启 1 次提醒；勾选「总是保持以上选择」后每次点击自动 +1', icon: 'none', duration: 3000 });
        }
      } else if (!auto) {
        wx.showToast({ title: '未授权', icon: 'none' });
      }
    },
    fail: () => {
      page._mpPushBusy = false;
      if (!auto) wx.showToast({ title: '未授权', icon: 'none' });
    }
  });
}

module.exports = { start, stop, refresh, onTap };
