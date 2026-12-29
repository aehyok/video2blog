import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { app } from "electron";
import { getExecuteFile, getExecutePath } from "./utils";

const execFileAsync = promisify(execFile);

/**
 * command目录：存放数据库、可执行文件以及导入的视频
 * 打包后不能依赖process.cwd()，mac下双击启动时它是"/"
 */
export const commandPath = app.isPackaged
  ? path.join(process.resourcesPath, "command")
  : path.join(__dirname, "..", "command");

const getBinPath = (name: string) =>
  path.join(commandPath, getExecutePath(), getExecuteFile(name));

export const ffmpegPath = getBinPath("ffmpeg");
export const removeDuplicateImagesPath = getBinPath("RemoveDuplicateImages");

/**
 * 异步执行命令，不阻塞主进程。参数以数组传递，不经过shell，避免命令注入以及路径含空格的问题
 * @param file 可执行文件路径
 * @param args 参数列表
 */
export const runCommand = async (file: string, args: string[]) => {
  console.log("执行命令", file, args);
  const { stdout } = await execFileAsync(file, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
};

/**
 * 将异常转换为可以展示给用户的文案
 */
export const describeError = (error: any): string => {
  if (error?.code === "ENOENT" && error.path) {
    return `未找到文件：${error.path}`;
  }
  const lines = String(error?.stderr ?? "").trim().split("\n");
  return lines[lines.length - 1] || error?.message || String(error);
};
