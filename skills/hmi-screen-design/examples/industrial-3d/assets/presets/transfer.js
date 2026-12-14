import * as THREE from 'three';
import { box, entity } from './geometry.js';

export const title = '龙门吊转运';
export function createContent(root) {
  const origin = entity(root, 'IN-01', '接货位', '箱体从此处起吊。', [-4,0,0]);
  const destination = entity(root, 'OUT-01', '交付位', '箱体落稳后计入已交付。', [4,0,0]);
  for (const base of [origin, destination])
    box(base.group, [3.3,.5,2.2], [0,.25,0], 0x748887);
  const crane = entity(root, 'GC-01', '龙门吊', '小车沿横梁行走，吊具在两处承载面之间转运。', [0,0,0]);
  for (const x of [-6,6]) for (const z of [-1.9,1.9]) {
    box(crane.group,[.8,.24,.85],[x,.12,z],0x525f63);
    box(crane.group,[.29,5.1,.29],[x,2.79,z],0x468d8c);
  }
  for (const z of [-1.9,1.9])
    box(crane.group,[12.6,.48,.48],[0,5.53,z],0x35858a);
  const trolley = new THREE.Group();
  crane.group.add(trolley);
  box(trolley,[1.15,.46,4.15],[0,5.83,0],0xf1ae53);
  const spreader = box(trolley,[2.25,.2,1.15],[0,2,0],0xeeb054);
  const cables = [-.78,.78].map(x => box(trolley,[.045,1,.045],[x,3,0],0x4c5656));
  const load = entity(root, 'BOX-01', '周转箱', '同一只箱体随吊具平移，到位后落在交付位。', [-4,.5,0]);
  box(load.group,[2.5,1.2,1.5],[0,.6,0],0xaf6754);
  for (let x=-1.14; x<1.2; x+=.28)
    box(load.group,[.05,1.06,.045],[x,.60,.77],0x975343);
  const phases = [
    {end:2,label:'吊具对位'}, {end:4,label:'起吊'}, {end:8,label:'载箱平移'},
    {end:10,label:'落箱'}, {end:12,label:'吊具脱离'}
  ];
  // Box coordinates stay in the same world frame before, during, and after handoff.
  function sample(time) {
    const mix = (start,end) => THREE.MathUtils.smoothstep(time,start,end);
    const x = -4 + 8 * mix(4,8);
    const bottom = .5 + 2 * (mix(2,4) - mix(8,10));
    const headY = bottom + 1.3 + 1.15 * (1 - mix(0,2) + mix(10,12));
    trolley.position.x = x;
    load.group.position.set(x,bottom,0);
    spreader.position.y = headY;
    const span = 5.6 - (headY+.1);
    for (const cable of cables) {
      cable.scale.y = span;
      cable.position.y = headY+.1+span/2;
    }
    const owner = time < 2 ? origin.id : time < 10 ? crane.id : destination.id;
    const label = phases.find(p => time < p.end)?.label ?? '作业完成';
    return { label, owner, completed: Number(time >= 10) };
  }
  return { objects:[load,crane,origin,destination], job:{ duration:12, sample } };
}
