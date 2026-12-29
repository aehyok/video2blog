import path from "path";
import { randomUUID } from "crypto";
import { pathToFileURL } from "url";
import { inspect } from "util";
import electronLog  from 'electron-log';
import fs from "fs-extra";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from "electron";
import { format } from "date-fns";
import { decodeSubtitle, timeToSeconds } from "./utils";
import {
  commandPath,
  describeError,
  ffmpegPath,
  removeDuplicateImagesPath,
  runCommand,
} from "./command";
import { cancelCodex, generateByCodex, getCodexStatus, type CodexTaskType } from "./codex";
import { connectDataBase, deleteRecord, findRecord, findRecordById, insertRecord } from "./sqlHelper";
import sharp from 'sharp'
process.env["ELECTRON_DISABLE_SECURITY_WARNINGS"] = "true";

// The built directory structure
//
// ├─┬ dist
// │ ├─┬ electron
// │ │ ├── main.js
// │ │ └── preload.js
// │ ├── index.html
// │ ├── ...other-static-files-from-public
// │
console.log(__dirname, "main.ts");
console.log(process.platform, "main.ts");
console.log(process.cwd(), import.meta.env.DEV, "cwd.ts");

process.env.DIST = path.join(__dirname, "..", "dist");
process.env.VITE_PUBLIC = app.isPackaged
  ? process.env.DIST
  : path.join(process.env.DIST, "..", "public");

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
// 主进程初始化sqlite3数据库存放路径
ipcMain.handle("local-sqlite3-db", async () => {
  let sqlite3Path = path.join(commandPath, "database.sqlite3");
  console.log(sqlite3Path, "主进程获取到数据库路径");
  await connectDataBase(sqlite3Path);
  return sqlite3Path;
});

let win: BrowserWindow | null;

/**
 * 外观：system（跟随系统）、light（白天）、dark（黑夜）。
 * 设置themeSource后，页面中的prefers-color-scheme以及系统标题栏、弹窗会一起变化
 */
const themeModes = ["system", "light", "dark"] as const;
type ThemeMode = (typeof themeModes)[number];
const themeFile = path.join(app.getPath("userData"), "theme.txt");

const readThemeMode = (): ThemeMode => {
  try {
    const mode = fs.readFileSync(themeFile, "utf8").trim() as ThemeMode;
    return themeModes.includes(mode) ? mode : "dark";
  } catch {
    // 还没有设置过
    return "dark";
  }
};
const getBackgroundColor = () => (nativeTheme.shouldUseDarkColors ? "#1e1e1e" : "#ffffff");

// 在创建窗口之前设置，避免启动时闪烁
nativeTheme.themeSource = readThemeMode();
nativeTheme.on("updated", () => win?.setBackgroundColor(getBackgroundColor()));

ipcMain.handle("get-theme", () => nativeTheme.themeSource);
ipcMain.handle("set-theme", async (_event, mode: ThemeMode) => {
  if (themeModes.includes(mode)) {
    nativeTheme.themeSource = mode;
    await fs.writeFile(themeFile, mode);
  }
});

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1280,
    minHeight: 768,
    backgroundColor: getBackgroundColor(),
    // macOS下标题栏和页面顶部的工具栏合为一条，其他系统保留自带的标题栏
    ...(process.platform === "darwin" && {
      titleBarStyle: "hiddenInset" as const,
      trafficLightPosition: { x: 19, y: 19 },
    }),
    icon: path.join(process.env.VITE_PUBLIC, "logo.svg"),
    webPreferences: {
      preload: path.join(__dirname, ".", "preload.js"),
      nodeIntegrationInWorker: true, // 则在Web Worker中允许使用Node.js
      contextIsolation: false,
      nodeIntegration: true, //渲染进程中允许使用Node.js
      webSecurity: false, // 禁用了一些安全策略，例如跨源资源共享（CORS）和同源策略（SOP），允许跨域请求。
      webviewTag: true,
    },
  });

  // Test active push message to Renderer-process.
  // win.webContents.on("did-finish-load", () => {
  //   win?.webContents.send("main-process-message", new Date().toLocaleString());
  // });

  // 页面中有未保存的内容时，关闭窗口前进行确认
  win.webContents.on("will-prevent-unload", (event) => {
    const choice = dialog.showMessageBoxSync(win!, {
      type: "warning",
      message: "有未保存的内容，确定要离开吗？",
      detail: "离开后未保存的修改将会丢失。",
      buttons: ["继续编辑", "不保存并离开"],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) {
      event.preventDefault();
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
    // win.webContents.openDevTools();
  } else {
    // win.loadFile('dist/index.html')
    win.loadFile(path.join(process.env.DIST, "index.html"));
  }

  // 将主进程日志转发到渲染进程。对象先转为字符串，否则遇到无法克隆的对象（函数、循环引用的响应等）send会抛异常
  const forwardLog = (args: any[]) => {
    if (!win || win.isDestroyed()) return;
    win.webContents.send(
      "main-process-log",
      args.map((arg) => (typeof arg === "string" ? arg : inspect(arg)))
    );
  };

  // 重写console.log方法
  const originalConsoleLog = console.log;
  console.log = (...args) => {
    originalConsoleLog(...args);
    forwardLog(args);
  };

  // 重写electron-log的日志方法
  ['error', 'warn', 'info', 'verbose', 'debug', 'silly'].forEach(level => {
    const consoleLog: any = electronLog;
    const originalLog = consoleLog[level];
    consoleLog[level] = (...args: any[]) => {
      originalLog(...args);
      forwardLog([level, ...args]);
    };
  });
}

app.on("window-all-closed", () => {
  app.quit();
  win = null;
});

app.whenReady().then(createWindow);

ipcMain.handle("codex-status", () => getCodexStatus());

/**
 * 通过本机的codex将字幕转换为文章，或者改写选中的内容
 */
ipcMain.handle("codex-generate", async (_event, type: CodexTaskType, prompt: string, content: string) => {
  try {
    const text = await generateByCodex(type, prompt, content);
    return text === null ? { cancelled: true } : { text };
  } catch (error) {
    console.error("Codex生成失败", error);
    return { error: describeError(error) };
  }
});

ipcMain.on("codex-cancel", cancelCodex);
app.on("before-quit", cancelCodex);

const videoExtensions = [".mp4", ".webm", ".mov", ".mkv"];
const subtitleExtensions = [".srt", ".vtt", ".txt"];

const showOpenDialog = async (name: string, extensions: string[]) => {
  const options: Electron.OpenDialogOptions = {
    properties: ["openFile"],
    filters: [{ name, extensions: extensions.map((extension) => extension.slice(1)) }],
  };
  const { filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  return filePaths[0] ?? "";
};

/**
 * 选择本地视频，同时查找同目录下同名的字幕文件（例如 a.mp4 对应 a.srt、a.zh.srt）
 */
ipcMain.handle("select-video", async () => {
  const videoPath = await showOpenDialog("视频文件", videoExtensions);
  if (!videoPath) {
    return null;
  }
  const { dir, name } = path.parse(videoPath);
  const subtitleFile = await findFile(
    dir,
    (file) =>
      file.startsWith(`${name}.`) &&
      [".srt", ".vtt"].includes(path.extname(file).toLowerCase())
  );
  return { videoPath, title: name, subtitlePath: subtitleFile ? path.join(dir, subtitleFile) : "" };
});

ipcMain.handle("select-subtitle", () => showOpenDialog("字幕文件", subtitleExtensions));

/**
 * 选择字幕文件并读取内容，取消选择时返回null
 */
ipcMain.handle("read-subtitle", async () => {
  const subtitlePath = await showOpenDialog("字幕文件", subtitleExtensions);
  if (!subtitlePath) {
    return null;
  }
  try {
    return { text: decodeSubtitle(await fs.readFile(subtitlePath)) };
  } catch (error) {
    return { error: `读取字幕失败：${describeError(error)}` };
  }
});

/**
 * 导入本地视频，返回记录的id；该文件已经导入过时直接返回已有的记录
 */
ipcMain.handle(
  "import-video",
  async (_event, videoPath: string, subtitlePath: string, title: string) => {
    try {
      const record: any = await findRecord(videoPath);
      if (record) {
        return { id: record.Id, existed: true };
      }
      return { id: await importVideo(videoPath, subtitlePath, title), existed: false };
    } catch (error) {
      console.error("导入失败", error);
      return { error: `导入失败：${describeError(error)}` };
    }
  }
);

/**
 * 将视频复制到command目录，并连同字幕写入数据库
 * @returns 记录的id
 */
const importVideo = async (videoPath: string, subtitlePath: string, title: string) => {
  const extension = path.extname(videoPath).toLowerCase();
  if (!videoExtensions.includes(extension)) {
    throw new Error(`不支持的视频格式：${extension}`);
  }
  const sourceSubtitles = subtitlePath
    ? decodeSubtitle(await fs.readFile(subtitlePath))
    : "";

  const id = randomUUID();
  const now = new Date();
  const folderDate = format(now, "yyyy-MM-dd-HH-mm-ss");
  const locationPath = path.join(commandPath, folderDate);
  // 目录已存在时会抛出异常，不会影响其他视频
  await fs.mkdir(locationPath);
  try {
    // 同一个磁盘分区支持时使用写时复制，不会额外占用空间
    await fs.copyFile(
      videoPath,
      path.join(locationPath, `${id}${extension}`),
      fs.constants.COPYFILE_FICLONE
    );
    await insertRecord({
      $Id: id,
      $Title: title.trim() || path.parse(videoPath).name,
      $Path: videoPath,
      $SourceSubtitles: sourceSubtitles,
      $TargetSubtitles: "",
      $CreateTime: format(now, "yyyy-MM-dd HH:mm:ss"),
      $LocationVideoPath: "",
      $FolderDate: folderDate,
      $Env: import.meta.env.MODE,
      $HasVtt: !!subtitlePath,
      $HasVideo: true,
      $CoverImage: "",
    });
  } catch (error) {
    await fs.remove(locationPath);
    throw error;
  }
  return id;
};

/**
 * 删除视频：视频副本和截图所在的目录移到废纸篓，再删除数据库记录。导入时的原视频不受影响
 */
ipcMain.handle("delete-video", async (_event, id: string) => {
  try {
    const record: any = await findRecordById(id);
    // 只处理按时间命名的目录，避免数据异常时误删command下的其他内容
    if (/^\d{4}(-\d{2}){5}$/.test(record?.FolderDate ?? "")) {
      const locationPath = path.join(commandPath, record.FolderDate);
      if (await fs.pathExists(locationPath)) {
        await shell.trashItem(locationPath);
      }
    }
    await deleteRecord(id);
    return {};
  } catch (error) {
    console.error("删除失败", error);
    return { error: `删除失败：${describeError(error)}` };
  }
});

/**
 * 通过folderDate来获取视频的file://地址，不存在则返回空字符串
 */
ipcMain.on("call-videoPath", async (event, folderDate: string) => {
  const videoPath = await getVideoPath(folderDate);
  event.reply("reply-videoPath", folderDate, videoPath ? pathToFileURL(videoPath).href : "");
});

// 获取时间区间的视频帧图片列表（首次会先生成）
ipcMain.on(
  "call-image-ffmpeg",
  async (event, folderDate: string, everyStartTime: string, everyEndTime: string, multiple: number) => {
    const imagePath = getImagePath(folderDate, everyStartTime);
    try {
      const images = await runExclusive(imagePath, async () => {
        const isFirst = !(await fs.pathExists(imagePath));
        if (isFirst) {
          await extractFrames(folderDate, imagePath, everyStartTime, everyEndTime);
        }
        // 首次默认去重复，之后按照指定的倍数去重复
        const threshold = Math.max(multiple, isFirst ? 10 : 0);
        if (threshold > 0) {
          try {
            await runCommand(removeDuplicateImagesPath, [imagePath, String(threshold)]);
          } catch (error) {
            // 去重失败不影响图片的展示
            console.error("图片去重失败", error);
            event.reply("reply-error", `图片去重失败：${describeError(error)}`);
          }
        }
        return await listImages(imagePath);
      });
      event.reply("reply-image-list", folderDate, everyStartTime, images);
    } catch (error) {
      console.error("获取图片失败", error);
      event.reply("reply-error", `获取图片失败：${describeError(error)}`);
    }
  }
);

/**
 * 图片压缩
 */
ipcMain.on("call-image-compress", async (event, folderDate: string, everyStartTime: string, list: string[]) => {
  const imagePath = getImagePath(folderDate, everyStartTime);
  try {
    await runExclusive(imagePath, () =>
      Promise.all(
        list.map(async (item) => {
          const { name, ext } = path.parse(item);
          const sourceImagePath = path.join(imagePath, item);
          await sharp(sourceImagePath)
            .png({ quality: 75 })
            .toFile(path.join(imagePath, `${name}-bak${ext}`));
          await fs.remove(sourceImagePath);
        })
      )
    );
    event.reply("reply-image-compress");
  } catch (error) {
    console.error("图片压缩失败", error);
    event.reply("reply-error", `图片压缩失败：${describeError(error)}`);
  }
});

const tasks = new Map<string, Promise<unknown>>();

/**
 * 命令改为异步后，同一个目录的操作需要排队，避免同时读写
 */
const runExclusive = <T>(key: string, task: () => Promise<T>): Promise<T> => {
  const current = (tasks.get(key) ?? Promise.resolve()).then(task);
  const settled = current.then(() => {}, () => {}).then(() => {
    if (tasks.get(key) === settled) {
      tasks.delete(key);
    }
  });
  tasks.set(key, settled);
  return current;
};

/**
 * 截取时间区间内的视频帧。先写入临时目录，成功后再改名，避免失败后留下不完整的目录
 */
const extractFrames = async (
  folderDate: string,
  imagePath: string,
  startTime: string,
  endTime: string
) => {
  const videoPath = await getVideoPath(folderDate);
  if (!videoPath) {
    throw new Error("本地没有找到该视频文件");
  }
  const start = timeToSeconds(startTime);
  const duration = timeToSeconds(endTime) - start;
  if (!(duration > 0)) {
    throw new Error(`时间区间不正确：${startTime} - ${endTime}`);
  }

  const tempPath = `${imagePath}.tmp`;
  await fs.emptyDir(tempPath);
  try {
    // -ss放在-i之前，直接定位到开始时间，不需要从头解码
    await runCommand(ffmpegPath, [
      "-nostdin",
      "-loglevel", "error",
      "-ss", String(start),
      "-i", videoPath,
      "-t", duration.toFixed(3),
      "-vf", "fps=3/1",
      path.join(tempPath, "%03d.png"),
    ]);
    await fs.move(tempPath, imagePath);
  } catch (error) {
    await fs.remove(tempPath);
    throw error;
  }
};

/**
 * 读取图片列表，只返回地址，由渲染进程按需加载
 */
const listImages = async (imagePath: string) => {
  const files = (await fs.readdir(imagePath)).filter((file) => path.extname(file) === ".png");
  const images = await Promise.all(
    files.map(async (file) => {
      const filePath = path.join(imagePath, file);
      const { size } = await fs.stat(filePath);
      return { file, size, path: filePath, url: pathToFileURL(filePath).href };
    })
  );
  return images.sort((a, b) => parseInt(a.file, 10) - parseInt(b.file, 10));
};

const getImagePath = (folderDate: string, startTime: string) =>
  path.join(commandPath, folderDate, startTime.replace(/[.:,-]/g, ""));


/**
 * 在指定目录下查找第一个符合条件的文件，目录或者文件不存在时返回空字符串
 */
const findFile = async (directoryPath: string, match: (file: string) => boolean) => {
  if (!(await fs.pathExists(directoryPath))) {
    return "";
  }
  return (await fs.readdir(directoryPath)).find(match) ?? "";
};

/**
 * 根据folderDate来获取本地视频的路径
 */
const getVideoPath = async (folderDate: string) => {
  const locationPath = path.join(commandPath, folderDate);
  const fileName = await findFile(locationPath, (file) => videoExtensions.includes(path.extname(file)));
  return fileName ? path.join(locationPath, fileName) : "";
};
