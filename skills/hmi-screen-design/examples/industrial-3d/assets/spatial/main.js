import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createContent, title } from './scene.js';
import './style.css';

const find = selector => document.querySelector(selector);
document.title = title;
find('h1').textContent = title;
const viewport = find('#viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe1e9e6);
const content = new THREE.Group();
scene.add(content);
const { objects, job } = createContent(content);
find('#source').textContent = job ? '本地模拟' : '示例布局';
const byId = new Map(objects.map(o => [o.id, o]));
const nav = find('nav');
for (const item of objects) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.id = item.id;
  button.textContent = item.id + ' · ' + item.name;
  nav.append(button);
}
const outline = new THREE.BoxHelper(objects[0].group, 0x00786e);
outline.material.depthTest = false;
outline.renderOrder = 2;
scene.add(outline);
let selected;
function select(id) {
  selected = byId.get(id);
  if (!selected) return;
  outline.setFromObject(selected.group);
  find('#name').textContent = selected.id + ' · ' + selected.name;
  find('#detail').textContent = selected.detail;
  for (const button of nav.children)
    button.setAttribute('aria-pressed', String(button.dataset.id === id));
}
nav.onclick = event => { if (event.target.dataset.id) select(event.target.dataset.id); };

let elapsed = 0;
let running = false;
const status = find('#status');
let lastReadout = '';
function updateJob() {
  if (!job) return;
  const state = job.sample(elapsed);
  const readout = state.label + ' · 归属 ' + state.owner + ' · 已交付 ' + state.completed;
  const clock = elapsed.toFixed(1) + ' s';
  if (find('#clock').textContent !== clock) find('#clock').textContent = clock;
  if (lastReadout !== readout) status.textContent = lastReadout = readout;
  find('#toggle').textContent = running ? '暂停' : elapsed === job.duration ? '再次运行' : elapsed ? '继续' : '运行';
}
if (job) {
  find('#job').hidden = false;
  find('#toggle').onclick = () => {
    if (elapsed === job.duration) elapsed = 0;
    running = !running;
    updateJob();
  };
  find('#reset').onclick = () => { running = false; elapsed = 0; updateJob(); };
  updateJob();
}
select(objects[0].id);
const bounds = new THREE.Box3().setFromObject(content);
const sphere = bounds.getBoundingSphere(new THREE.Sphere());
const center = sphere.center;
const camera = new THREE.PerspectiveCamera(38, 1, .05, 1000);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(sphere.radius*5, sphere.radius*5),
  new THREE.MeshStandardMaterial({ color: 0xcbd4c7, roughness: .95 }));
floor.rotation.x = -Math.PI/2;
floor.position.set(center.x,bounds.min.y-.015,center.z);
floor.receiveShadow = true;
scene.add(floor, new THREE.HemisphereLight(0xfff8e9,0xa2b9b4,2.1));
const sun = new THREE.DirectionalLight(0xfff0d9,2.7);
sun.position.copy(center).add(new THREE.Vector3(-8,18,12));
sun.target.position.copy(center); scene.add(sun,sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(1024,1024);
const extent = sphere.radius*1.4;
Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent});
sun.shadow.normalBias = .025;

let renderer, controls, observer;
function fit() {
  const angle = THREE.MathUtils.degToRad(camera.fov/2);
  const limiting = Math.min(angle, Math.atan(Math.tan(angle)*camera.aspect));
  const distance = 1.06*sphere.radius/Math.sin(limiting);
  camera.position.copy(center).addScaledVector(new THREE.Vector3(1,.9,1.35).normalize(),distance);
  controls.target.copy(center);
  controls.update();
}
function fallback() {
  find('#fallback').hidden = false;
  find('#home').disabled = true;
  if (renderer) renderer.domElement.hidden = true;
}
let graphicsReady = false;
try {
  renderer = new THREE.WebGLRenderer({antialias:true});
  renderer.domElement.setAttribute('aria-label', title + '三维视图');
  viewport.prepend(renderer.domElement);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  controls = new OrbitControls(camera,renderer.domElement);
  controls.maxPolarAngle = Math.PI * .485;
  controls.minDistance = Math.max(.5,sphere.radius*.13);
  controls.maxDistance = sphere.radius*12;
  let limitingAngle;
  function resize() {
    const w = viewport.clientWidth, h = viewport.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w,h,false);
    camera.aspect = w/h; camera.updateProjectionMatrix();
    const vertical = THREE.MathUtils.degToRad(camera.fov/2);
    const next = Math.min(vertical, Math.atan(Math.tan(vertical)*camera.aspect));
    if (limitingAngle !== undefined) {
      camera.position.sub(controls.target).multiplyScalar(Math.sin(limitingAngle)/Math.sin(next)).add(controls.target);
      controls.update();
    }
    limitingAngle = next;
  }
  resize(); fit();
  observer = new ResizeObserver(resize); observer.observe(viewport);
  find('#home').onclick = fit;
  let down;
  const ray = new THREE.Raycaster();
  renderer.domElement.onpointerdown = e => { down = [e.clientX,e.clientY]; };
  renderer.domElement.onpointercancel = () => { down = undefined; };
  renderer.domElement.onpointerup = e => {
    const start = down; down = undefined;
    if (!start || Math.hypot(e.clientX-start[0],e.clientY-start[1])>5) return;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    let hit = ray.intersectObjects(content.children,true)[0]?.object;
    while (hit && !hit.userData.id) hit = hit.parent;
    if (hit) select(hit.userData.id);
  };
  renderer.domElement.addEventListener('webglcontextlost', e => {
    e.preventDefault(); graphicsReady = false; fallback();
  });
  graphicsReady = true;
} catch { fallback(); }
let frame, prev;
function draw(now) {
  const dt = prev === undefined ? 0 : Math.min((now-prev)/1000,.1);
  prev = now;
  if (running && !document.hidden) {
    elapsed = Math.min(job.duration,elapsed+dt);
    if (elapsed === job.duration) running = false;
    updateJob();
  }
  if (graphicsReady) {
    outline.update();
    renderer.render(scene,camera);
  }
  frame = requestAnimationFrame(draw);
}
frame = requestAnimationFrame(draw);
function dispose() {
  cancelAnimationFrame(frame);
  observer?.disconnect(); controls?.dispose();
  scene.traverse(o => {
    o.geometry?.dispose();
    if (o.material) for (const mat of [].concat(o.material)) mat.dispose();
  });
  sun.shadow.dispose(); renderer?.dispose();
}
window.addEventListener('pagehide', e => { if (!e.persisted) dispose(); });
if (import.meta.hot) import.meta.hot.dispose(dispose);
