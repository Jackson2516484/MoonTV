#!/usr/bin/env node
/* eslint-disable */

const fs = require('fs');
const path = require('path');

// 获取当前时间并格式化为 YYYYMMDDHHMMSS 格式
// 版本号按北京时间（UTC+8）显示：构建机跑 UTC，直接取本地时间会比北京时间晚 8 小时
function generateVersion() {
  const now = new Date(Date.now() + 8 * 60 * 60 * 1000);

  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const hours = String(now.getUTCHours()).padStart(2, '0');
  const minutes = String(now.getUTCMinutes()).padStart(2, '0');
  const seconds = String(now.getUTCSeconds()).padStart(2, '0');

  const version = `${year}${month}${day}${hours}${minutes}${seconds}`;

  return version;
}

// 生成版本号
const currentVersion = generateVersion();

// 读取现有的 version.ts 文件
const versionFilePath = path.join(__dirname, '..', 'src', 'lib', 'version.ts');
let fileContent = fs.readFileSync(versionFilePath, 'utf8');

// 使用正则表达式替换 CURRENT_VERSION 的值
const updatedContent = fileContent.replace(
  /const CURRENT_VERSION = '.*?'/,
  `const CURRENT_VERSION = '${currentVersion}'`
);

// 写入更新后的内容
fs.writeFileSync(versionFilePath, updatedContent, 'utf8');

// 将版本号写入根目录下的 VERSION.txt 文件
const versionTxtPath = path.join(__dirname, '..', 'VERSION.txt');
fs.writeFileSync(versionTxtPath, currentVersion, 'utf8');

console.log(`版本号已更新为: ${currentVersion}`);
console.log(`文件已更新: ${versionFilePath}`);
console.log(`VERSION.txt 已更新: ${versionTxtPath}`);
