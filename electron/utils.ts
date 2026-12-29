import fs from "fs-extra";
/**
 * 获取package.json的版本号
 * @returns 
 */
export const getPackageJsonVersion = () => {
  const packageJson = fs.readJsonSync("./package.json");
  return packageJson.version
}
/**
 * 根据当前环境获取可执行文件的路径
 * @returns 
 */
export const getExecutePath = () => {
  return process.platform === "win32" ? "win" : "mac";
}

/**
 * 区分window为exe可执行文件，mac和linux为文件名即可
 * @param name 
 * @returns 
 */
export const getExecuteFile = (name: string) => {
  return process.platform === "win32" ? `${name}.exe` : name;
}

/**
 * 解码字幕文件。中文字幕除了UTF-8，也常见GBK以及带BOM的UTF-16
 */
export const decodeSubtitle = (data: Buffer) => {
  if (data[0] === 0xff && data[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(data);
  }
  if (data[0] === 0xfe && data[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(data);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("gb18030").decode(data);
  }
}

/**
 * 将 00:01:02.345 格式的时间转换为秒（毫秒分隔符兼容 , 和 -）
 */
export const timeToSeconds = (time: string) =>
  time
    .replace(/[,-]/g, ".")
    .split(":")
    .reduce((total, part) => total * 60 + Number(part), 0);
