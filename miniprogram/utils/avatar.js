// 头像本机缓存：云存储 fileID 每次上传都是新的（文件名带时间戳+随机串），内容不会变，
// 所以按 fileID 下载一次存到本机用户目录，之后直接用本地路径，不用每次走网络。
// 换头像 = 新 fileID = 重新下载一次。
const MAP_KEY = 'avatarCache'; // { fileID: 本地路径 }
const DIR = `${wx.env.USER_DATA_PATH}/avatars`;
const pending = {};

function readMap() {
  try { return wx.getStorageSync(MAP_KEY) || {}; } catch (e) { return {}; }
}

function exists(path) {
  try { wx.getFileSystemManager().accessSync(path); return true; } catch (e) { return false; }
}

// 已缓存 → 返回本地路径；未缓存 → 返回 fileID（照常走网络显示），同时后台下载，下次就是本地的
function avatarSrc(fileID) {
  if (!fileID || !fileID.startsWith('cloud://')) return fileID || '';
  const local = readMap()[fileID];
  if (local && exists(local)) return local;
  cacheAvatar(fileID);
  return fileID;
}

function cacheAvatar(fileID) {
  if (pending[fileID]) return;
  pending[fileID] = true;
  const fs = wx.getFileSystemManager();
  const name = fileID.split('/').pop().replace(/[^\w.-]/g, '_');
  const done = () => { delete pending[fileID]; };
  wx.cloud.downloadFile({
    fileID,
    success: res => {
      try { fs.accessSync(DIR); } catch (e) { try { fs.mkdirSync(DIR, true); } catch (e2) { /* 忽略 */ } }
      fs.saveFile({
        tempFilePath: res.tempFilePath,
        filePath: `${DIR}/${name}`,
        success: r => {
          const map = readMap();
          map[fileID] = r.savedFilePath;
          try { wx.setStorageSync(MAP_KEY, map); } catch (e) { /* 忽略 */ }
          done();
        },
        fail: done,
      });
    },
    fail: done, // 下载失败（如无权限）就不缓存，照常用 fileID 显示
  });
}

module.exports = { avatarSrc };
