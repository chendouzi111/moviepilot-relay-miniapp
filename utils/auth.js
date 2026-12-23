// 登录态存取：只保存 MoviePilot 登录接口返回的 token 与用户信息
const TOKEN_KEY = 'mp_token';
const USER_KEY = 'mp_user';

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || '';
}

function getUser() {
  const user = wx.getStorageSync(USER_KEY);
  return user && typeof user === 'object' ? user : null;
}

function setAuth(token, user) {
  wx.setStorageSync(TOKEN_KEY, token);
  wx.setStorageSync(USER_KEY, user || {});
}

function clearAuth() {
  wx.removeStorageSync(TOKEN_KEY);
  wx.removeStorageSync(USER_KEY);
}

module.exports = { getToken, getUser, setAuth, clearAuth };
