import { cp, mkdir, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../assets/starter/', import.meta.url));
if (process.argv.length !== 3) throw Error('用法：node create-project.mjs <新项目目录>');
const target = path.resolve(process.argv[2]);
const parent = await realpath(path.dirname(target));
const destination = path.join(parent, path.basename(target));
const template = await realpath(source);
if (destination === template || destination.startsWith(template + path.sep)) throw Error('请选择模板以外的目标目录');
await mkdir(destination);
for (const entry of await readdir(template)) {
  await cp(path.join(template, entry), path.join(destination, entry), { recursive: true, errorOnExist: true, force: false });
}
console.log('已生成 ' + destination);
