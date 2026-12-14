import { box, entity } from './geometry.js';

export const title = '园区楼栋';
const buildings = [
  { id: 'B-01', name: '装配车间', use: '整机装配与出厂检验', position: [-5, 0, -2], size: [6.8, 2.6, 4.4], color: 0x74999b },
  { id: 'B-02', name: '研发楼', use: '实验室与工程办公室', position: [4, 0, -2], size: [4, 4.5, 3.5], color: 0xb28e70 },
  { id: 'B-03', name: '仓储中心', use: '物料入库与周转', position: [1, 0, 4], size: [6.2, 2.1, 3.2], color: 0x809c82 },
];
export function createContent(root) {
  const objects = buildings.map(b => {
    const item = entity(root, b.id, b.name, b.use, b.position);
    const [w, h, d] = b.size;
    box(item.group, [w+.3,.16,d+.3], [0,.08,0], 0x99a59e);
    box(item.group, [w,h,d], [0,h/2+.16,0], b.color);
    box(item.group, [w+.2,.16,d+.2], [0,h+.24,0], 0xe3e4d7);
    for (let y = .86; y < h; y += 1.05)
      box(item.group, [w*.87,.42,.08], [0,y,d/2+.045], 0x3f6570);
    return item;
  });
  return { objects };
}
