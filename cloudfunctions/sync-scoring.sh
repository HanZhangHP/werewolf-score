#!/bin/bash
# 同步 scoring/ 到所有引用它的云函数目录（云函数上传只包含自身目录文件，跨目录 require 传不上去）
# 用法：bash cloudfunctions/sync-scoring.sh
set -e
cd "$(dirname "$0")"
for fn in groupDetail boards gameCreate gameDetail gameSubmit gameApply gameApplyConfirm gameAdminUpdate memberDetail; do
  rm -rf "$fn/scoring"
  cp -r scoring "$fn/scoring"
  # 把跨目录引用改成本地引用
  sed -i "s|require('../scoring/rules')|require('./scoring/rules')|g" "$fn/index.js"
  node --check "$fn/index.js" || echo "SYNTAX FAIL: $fn"
done
echo "scoring synced to 9 functions"
