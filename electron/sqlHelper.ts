import { connect, get, run } from "./sqlite3";

/**
 * 链接sqlite3数据库
 * @param path 
 */
export const connectDataBase = async (path: string) => {
  await connect(path);
}

/**
 * 通过视频来源（本地路径）查找数据库记录
 * @param sourcePath
 */
export const findRecord = async (sourcePath: string) => {
  const record = await get(
    `select * from ParsingVideo s where s.Path = ? and s.Env = ?`,
    [sourcePath, import.meta.env.MODE]
  );
  return record;
};

/**
 * 通过id查找数据库记录
 * @param id
 */
export const findRecordById = async (id: string) =>
  await get(`select * from ParsingVideo where Id = ? and Env = ?`, [id, import.meta.env.MODE]);

/**
 * 删除数据库记录
 * @param id
 */
export const deleteRecord = async (id: string) =>
  await run(`delete from ParsingVideo where Id = ? and Env = ?`, [id, import.meta.env.MODE]);

/**
 * 插入数据库记录
 * @param data
 */
export const insertRecord = async (data: any) => {
  const insertSql = `insert into ParsingVideo (Id, Title, Path, SourceSubtitles, TargetSubtitles, CreateTime, LocationVideoPath, FolderDate, Env, HasVtt, HasVideo, CoverImage) 
                     values ($Id, $Title, $Path, $SourceSubtitles, $TargetSubtitles, $CreateTime, $LocationVideoPath, $FolderDate, $Env, $HasVtt, $HasVideo, $CoverImage)`;
  return await run(insertSql, data);
};
