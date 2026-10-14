// 云函数调用封装：统一处理 code/msg
// 调试阶段：失败用 showModal 弹窗展示完整错误（不会一闪而过），方便定位问题；
// 联调通过后再换回 toast。
function showErr(title, content) {
  wx.showModal({ title, content: String(content || ''), showCancel: false });
  console.error('[api]', title, content);
}

function call(name, data = {}) {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data,
      success: res => {
        const r = res.result || {};
        if (r.code === 0) {
          resolve(r.data);
        } else {
          showErr('请求失败', `[${name}] ${r.msg || '未知错误'}`);
          reject(new Error(r.msg || '请求失败'));
        }
      },
      fail: (e) => {
        showErr('网络异常', `[${name}] ${e && e.errMsg ? e.errMsg : '请重试'}`);
        reject(new Error('网络异常'));
      },
    });
  });
}

module.exports = { call, showErr, uploadAvatar };

// 头像上传云存储：chooseAvatar 返回的是本机临时路径，直接存库别人打不开、过期也失效；
// 统一传云存储，存 fileID。
function uploadAvatar(tempPath) {
  return new Promise((resolve, reject) => {
    wx.showLoading({ title: '上传头像…' });
    wx.cloud.uploadFile({
      cloudPath: 'avatars/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg',
      filePath: tempPath,
      success: res => { wx.hideLoading(); resolve(res.fileID); },
      fail: e => { wx.hideLoading(); showErr('头像上传失败', e && e.errMsg); reject(new Error('头像上传失败')); },
    });
  });
}
