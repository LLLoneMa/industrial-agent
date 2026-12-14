import { copyFile, mkdir, readdir, rmdir, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const [preset, destination, ...extra] = process.argv.slice(2);
const usage = 'node create-project.mjs <gravure|transfer|campus> <新项目目录>';

async function createProject() {
  if (!['gravure', 'transfer', 'campus'].includes(preset) || !destination || extra.length) throw new Error(usage);
  const target = path.resolve(destination);
  const source = path.join(assets, preset === 'gravure' ? 'gravure' : 'spatial');
  const relative = path.relative(fileURLToPath(new URL('../', import.meta.url)), target);
  if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)))
    throw new Error('请在技能包以外选择新项目目录。');
  const files = await readdir(source, { withFileTypes: true });
  // Exclusive creation also protects another process creating the same destination.
  await mkdir(path.dirname(target), { recursive: true });
  await mkdir(target);
  const entries = files.filter(file => file.isFile() && !file.name.startsWith('.'))
    .map(file => [path.join(source, file.name), file.name]);
  if (preset !== 'gravure') entries.push([path.join(assets, 'presets', preset + '.js'), 'scene.js']);
  const created = [];
  try {
    for (const [input, name] of entries) {
      const output = path.join(target, name);
      await copyFile(input, output, constants.COPYFILE_EXCL);
      created.push(output);
    }
  } catch (error) {
    for (const output of created) await unlink(output).catch(() => {});
    await rmdir(target).catch(() => {});
    throw error;
  }
  console.log('已创建 ' + target + '\n在项目目录运行 npm ci，然后运行 npm run dev。');
}

createProject().catch(error => {
  console.error(error.code === 'EEXIST' ? '目标目录已存在，请使用新目录。' : error.message);
  process.exitCode = 1;
});
