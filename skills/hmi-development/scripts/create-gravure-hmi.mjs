import { randomUUID } from 'node:crypto';
import { access, cp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const skill = fileURLToPath(new URL('../', import.meta.url));
const overlay = path.join(skill, 'assets/gravure-hmi');
const usage = 'node create-gravure-hmi.mjs <新工程目录> [--units 3..14] [--unwind 1|2] [--rewind 1|2] [--recipe PU1,PU2,...] [--primary #RRGGBB]';

function parse(args) {
  const [destination, ...flags] = args;
  if (!destination || destination.startsWith('-') || flags.length % 2) throw new Error(usage);
  const structure = { units: 8, unwind: 2, rewind: 2 };
  let recipe = ['PU1', 'PU2', 'PU3'];
  let primary;
  const seen = new Set();
  for (let i = 0; i < flags.length; i += 2) {
    const flag = flags[i];
    const key = flag.slice(2);
    if (seen.has(key)) throw new Error(usage);
    seen.add(key);
    if (flag === '--recipe') {
      recipe = flags[i + 1].split(',');
      continue;
    }
    if (flag === '--primary') {
      if (!/^#[0-9a-f]{6}$/i.test(flags[i + 1])) throw new Error(usage);
      primary = flags[i + 1].toLowerCase();
      continue;
    }
    const value = Number(flags[i + 1]);
    if (!['--units', '--unwind', '--rewind'].includes(flag)) throw new Error(usage);
    if (!/^\d+$/.test(flags[i + 1]) || (key === 'units' ? value < 3 || value > 14 : ![1, 2].includes(value))) {
      throw new Error(usage);
    }
    structure[key] = value;
  }
  if (new Set(recipe).size !== recipe.length ||
      recipe.some(id => !/^PU[1-9]\d*$/.test(id) || Number(id.slice(2)) > structure.units)) throw new Error(usage);
  return { destination: path.resolve(destination), structure, recipe, primary };
}

async function generate({ destination, structure, recipe, primary }) {
  let resources = path.join(skill, 'context/skills');
  try {
    await access(resources);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    resources = path.dirname(path.resolve(skill));
  }
  const starter = path.join(resources, 'gravure-production-preparation-ui/assets/starter');
  const model = path.join(resources, 'hmi-screen-design/examples/industrial-3d/assets/gravure');
  const modelFiles = JSON.parse(await readFile(path.join(skill, 'assets/gravure-model-files.json'), 'utf8'));
  const parent = await realpath(path.dirname(destination));
  const target = path.join(parent, path.basename(destination));
  for (const dir of [skill, starter, model]) {
    const relative = path.relative(await realpath(dir), target);
    if (relative === '' || !(relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))) {
      throw new Error('请在技能资源目录之外选择新工程目录。');
    }
  }
  await mkdir(target); // Exclusive creation keeps existing projects intact.
  try {
    const replaced = new Set(['App.vue', 'main.ts', 'entry.ts'].map(name => path.join(starter, 'src', name)));
    const copyOptions = {
      recursive: true,
      filter: file => !replaced.has(file) && !['node_modules', 'dist', '.git', '.DS_Store'].includes(path.basename(file)),
    };
    for (const input of ['src', 'tsconfig.json', '.npmrc']) {
      await cp(path.join(starter, input), path.join(target, input), copyOptions);
    }
    await cp(overlay, target, copyOptions);
    const models = path.join(target, 'src/components/gravure');
    await mkdir(models, { recursive: true });
    for (const file of modelFiles) await cp(path.join(model, file), path.join(models, file));
    const defaults = [
      "import type { Structure } from './config';", '',
      'export const defaultStructure: Structure = ' + JSON.stringify(structure) + ';',
      'export const firstRecipeUnits = ' + JSON.stringify(recipe) + ';',
      "export const demoDeviceId = 'SIM-" + randomUUID().slice(0, 8) + "';", '',
    ];
    await writeFile(path.join(target, 'src/domain/machineDefaults.ts'), defaults.join('\n'));
    if (primary) {
      const palette = path.join(target, 'src/palette.css');
      const theme = [
        '', '.unified-console.press-shell[data-background] { --ui-primary: ' + primary + '; --ui-accent: ' + primary + '; }',
        '.unified-console.press-shell .brand > span { background: var(--ui-primary); }', '',
      ].join('\n');
      await writeFile(palette, (await readFile(palette, 'utf8')) + theme);
    }
  } catch (error) {
    await rm(target, { recursive: true, force: true });
    throw error;
  }
  console.log('已生成凹版印刷机 HMI（本地模拟） ' + target);
  console.log('进入工程后运行 npm ci 和 npm run dev。生产构建使用 npm run build。');
}

try {
  await generate(parse(process.argv.slice(2)));
} catch (error) {
  console.error(error.code === 'EEXIST' ? '目标目录已存在，请使用新目录。' : error.message);
  process.exitCode = 1;
}
