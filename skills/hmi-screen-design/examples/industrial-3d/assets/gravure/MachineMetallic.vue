<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
import MachineStateBadge from "./MachineStateBadge.vue";
import { machineObjectStatus, machineObjectMoving } from "./unitPresentation";
import * as THREE from "three";
import { metallicWebPath } from "./metallicWeb";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Structure } from "./types";
import type { Snapshot } from "./types";
const props = defineProps<{
  structure: Structure;
  snapshot: Snapshot;
  selected: string;
  markerStyle?: "arrow" | "pointer";
}>();
const emit = defineEmits<{ select: [id: string]; failure: [reason: string] }>();
const host = ref<HTMLDivElement>();
const targets = ref<
  {
    id: string;
    label: string;
    left: string;
    top: string;
    width: string;
    height: string;
  }[]
>([]);
const statuses = computed(() =>
  Object.fromEntries(
    targets.value.map((target) => [
      target.id,
      machineObjectStatus(props.snapshot, target.id),
    ]),
  ),
);
let renderer: THREE.WebGLRenderer | undefined;
let scene: THREE.Scene;
let camera: THREE.OrthographicCamera;
let assembly: THREE.Group;
let resize: ResizeObserver;
let frame = 0;
let last = 0;
let rotors: THREE.Group[] = [];
let selectable: THREE.Mesh[] = [];
let halos = new Map<string, THREE.Mesh>();
let moving: THREE.Mesh[] = [];
let failed = false;
let webPath = metallicWebPath(props.structure.units);
let environment: THREE.WebGLRenderTarget | undefined;
let markerSets: { arrow: THREE.Group; pointer: THREE.Group }[] = [];
const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const mat = (color: string, metalness = 0.25, roughness = 0.4) =>
  new THREE.MeshPhysicalMaterial({
    color,
    metalness,
    roughness,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.5,
  });
function release(group: THREE.Object3D) {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) =>
        m.dispose(),
      );
    }
  });
}
function box(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    mat(color, 0.68, 0.28),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function roller(
  parent: THREE.Object3D,
  x: number,
  y: number,
  radius: number,
  id: string,
  direction = 1,
  active = true,
) {
  const group = new THREE.Group();
  group.position.set(x, y, 0);
  parent.add(group);
  // Beveled cylinder profile; the front is toward the camera (+Z).
  const profile = [
    new THREE.Vector2(0, -0.9),
    new THREE.Vector2(radius * 0.94, -0.9),
    new THREE.Vector2(radius, -0.86),
    new THREE.Vector2(radius, 0.86),
    new THREE.Vector2(radius * 0.94, 0.9),
    new THREE.Vector2(0, 0.9),
  ];
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 64),
    mat("#d4e2ec", 1, 0.12),
  );
  body.rotation.x = Math.PI / 2;
  body.castShadow = true;
  group.add(body);
  const cap = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.93, 64),
    mat("#a9becd", 0.98, 0.23),
  );
  cap.position.z = 0.905;
  group.add(cap);
  // Fine concentric machining stays separate from the moving direction marks.
  for (const ratio of [0.38, 0.55, 0.72, 0.89, 0.96]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius * ratio, radius * 0.0035, 4, 64),
      mat("#dceaf1", 1, 0.18),
    );
    ring.position.z = 0.911;
    group.add(ring);
  }
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.96, radius * 0.025, 8, 64),
    mat("#eefaff", 1, 0.09),
  );
  rim.position.z = 0.886;
  group.add(rim);
  const accent = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.9, 0.008, 6, 64),
    new THREE.MeshStandardMaterial({
      color: "#14aacb",
      metalness: 0.6,
      roughness: 0.18,
      emissive: "#087f9c",
      emissiveIntensity: 0.25,
    }),
  );
  accent.position.z = 0.922;
  group.add(accent);
  const hub = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.145, 24, 12),
    mat("#c0d6e5", 1, 0.1),
  );
  hub.scale.z = 0.45;
  hub.position.z = 0.935;
  group.add(hub);
  const marks = new THREE.Group();
  marks.position.z = 0.925;
  marks.userData.direction = direction;
  marks.userData.radius = radius;
  marks.userData.active = active;
  marks.userData.id = id;
  group.add(marks);
  const arrow = new THREE.Group();
  const pointerMark = new THREE.Group();
  marks.add(arrow, pointerMark);
  const markingMaterial = () =>
    new THREE.MeshBasicMaterial({
      color: active ? "#4d819b" : "#97aab5",
      side: THREE.DoubleSide,
    });
  const arc = new THREE.Mesh(
    new THREE.RingGeometry(
      radius * 0.7,
      radius * 0.73,
      40,
      1,
      0,
      Math.PI * 0.65,
    ),
    markingMaterial(),
  );
  arrow.add(arc);
  const end = Math.PI * 0.65;
  const tip = new THREE.Shape();
  tip.moveTo(-radius * 0.07, -radius * 0.09);
  tip.lineTo(0, 0);
  tip.lineTo(radius * 0.07, -radius * 0.09);
  tip.lineTo(-radius * 0.07, -radius * 0.09);
  const head = new THREE.Mesh(new THREE.ShapeGeometry(tip), markingMaterial());
  head.position.set(
    Math.cos(end) * radius * 0.715,
    Math.sin(end) * radius * 0.715,
    0.001,
  );
  head.rotation.z = end;
  arrow.add(head);
  for (const angle of [Math.PI * 1.15, Math.PI * 1.3]) {
    const tick = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 0.1, radius * 0.025),
      markingMaterial(),
    );
    tick.position.set(
      Math.cos(angle) * radius * 0.78,
      Math.sin(angle) * radius * 0.78,
      0,
    );
    tick.rotation.z = angle;
    arrow.add(tick);
  }
  if (direction < 0) arrow.scale.y = -1;
  const needle = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 0.6, radius * 0.035),
    markingMaterial(),
  );
  needle.position.x = radius * 0.4;
  pointerMark.add(needle);
  markerSets.push({ arrow, pointer: pointerMark });
  rotors.push(marks);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.userData.id = id;
      selectable.push(o);
    }
  });
}
function updateMarkerStyle() {
  markerSets.forEach((m) => {
    m.arrow.visible = props.markerStyle !== "pointer";
    m.pointer.visible = props.markerStyle === "pointer";
  });
}
function build() {
  if (!scene) return;
  if (assembly) {
    scene.remove(assembly);
    release(assembly);
  }
  assembly = new THREE.Group();
  scene.add(assembly);
  rotors = [];
  markerSets = [];
  selectable = [];
  halos = new Map();
  moving = [];
  const count = props.structure.units;
  const spacing = 2.28;
  const start = (-(count - 1) * spacing) / 2;
  const makeStand = (x: number, id: string, width = 1.8) => {
    const base = box(assembly, x, 0.12, 0, width, 0.2, 2.45, "#a1b7c3");
    base.userData.id = id;
    selectable.push(base);
    for (const z of [-0.84, 0.84])
      box(assembly, x, 1.25, z, 0.16, 2.25, 0.16, "#8faab9");
    const halo = box(
      assembly,
      x,
      0.015,
      0,
      width + 0.15,
      0.025,
      2.65,
      "#21a6a0",
    );
    halo.visible = false;
    halos.set(id, halo);
  };
  for (let i = 0; i < count; i++) {
    const x = start + i * spacing;
    const id = `PU${i + 1}`;
    const color =
      props.snapshot.units.find((unit) => unit.id === `PU${i + 1}`)?.color ??
      "#899eac";
    makeStand(x, id);
    roller(assembly, x, 2.25, 0.53, id);
    roller(assembly, x, 1.25, 0.47, id, -1);
    box(assembly, x, 0.62, 0.2, 1.6, 0.27, 1.95, "#7895a6");
    const ink = box(assembly, x, 0.77, 0.2, 1.42, 0.035, 1.78, color);
    // Pale tray lips keep the ink color inside a distinct metal container.
    for (const z of [-0.72, 1.12])
      box(assembly, x, 0.8, z, 1.6, 0.08, 0.07, "#c3d5df");
    for (const side of [-0.77, 0.77])
      box(assembly, x + side, 0.8, 0.2, 0.06, 0.08, 1.85, "#b0c7d5");
    ink.userData.id = id;
    selectable.push(ink);
  }
  const ends: [number, string, number][] = [
    [start - 3, "unwinder", props.structure.unwind],
    [-start + 3, "rewinder", props.structure.rewind],
  ];
  for (const [x, id, axes] of ends) {
    makeStand(x, id, 2.25);
    roller(assembly, x, 2.36, 0.88, id, -1);
    if (axes === 2) roller(assembly, x, 0.85, 0.6, id, 1, false);
  }
  // Illustrative fixed threading template: wide web at the nip, no invented standby branch.
  webPath = metallicWebPath(count);
  const points = Array.from({ length: 241 }, (_, i) => {
    const x = webPath.min + (i / 240) * (webPath.max - webPath.min);
    return new THREE.Vector3(x, webPath.sample(x).y, 0);
  });
  const vertices: number[] = [];
  const indices: number[] = [];
  points.forEach((p) => vertices.push(p.x, p.y, -0.86, p.x, p.y, 0.86));
  for (let i = 0; i < points.length - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  assembly.add(
    new THREE.Mesh(
      geo,
      new THREE.MeshPhysicalMaterial({
        color: "#80dcef",
        metalness: 0.25,
        roughness: 0.22,
        clearcoat: 0.8,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  // Fine edge rails make the full material width legible on light and dark themes.
  for (const z of [-0.86, 0.86]) {
    const edge = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]!;
      const b = points[i + 1]!;
      edge.add(
        new THREE.LineCurve3(
          new THREE.Vector3(a.x, a.y + 0.008, z),
          new THREE.Vector3(b.x, b.y + 0.008, z),
        ),
      );
    }
    assembly.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(edge, 240, 0.012, 6, false),
        new THREE.MeshBasicMaterial({ color: z > 0 ? "#3295ac" : "#d8f8ff" }),
      ),
    );
  }
  for (let i = 0; i < 16; i++) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.15, -0.14);
    shape.lineTo(0.05, 0);
    shape.lineTo(-0.15, 0.14);
    shape.lineTo(-0.07, 0.14);
    shape.lineTo(0.14, 0);
    shape.lineTo(-0.07, -0.14);
    shape.closePath();
    const m = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({
        color: "#096c88",
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      }),
    );
    // Draw after the translucent material, while keeping rollers in front.
    m.renderOrder = 2;
    m.scale.setScalar(1.4);
    positionFlowMarker(m, webPath.min + (i / 16) * (webPath.max - webPath.min));
    assembly.add(m);
    moving.push(m);
  }
  updateMarkerStyle();
  highlight();
  fit();
}
function positionFlowMarker(marker: THREE.Mesh, x: number) {
  const { y, slope } = webPath.sample(x);
  const normal = new THREE.Vector3(-slope, 1, 0).normalize();
  marker.userData.pathX = x;
  marker.position.set(x + normal.x * 0.015, y + normal.y * 0.015, 0.3);
  marker.rotation.set(-Math.PI / 2, 0, Math.atan(slope), "ZXY");
}
function highlight() {
  halos.forEach((h, id) => {
    h.visible = id === props.selected;
  });
}
function fit() {
  if (!renderer || !host.value) return;
  const width = host.value.clientWidth;
  const height = host.value.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height);
  const span = (props.structure.units - 1) * 2.28 + 9;
  const halfHeight = Math.max(2.4, span / (width / height) / 2);
  camera.left = (-halfHeight * width) / height;
  camera.right = -camera.left;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const start = -((props.structure.units - 1) * 2.28) / 2;
  const objects = [
    { id: "unwinder", label: "放卷", x: start - 3 },
    ...Array.from({ length: props.structure.units }, (_, i) => ({
      id: `PU${i + 1}`,
      label: `PU${i + 1}`,
      x: start + i * 2.28,
    })),
    { id: "rewinder", label: "收卷", x: -start + 3 },
  ];
  targets.value = objects.map(({ id, label, x }) => {
    const center = new THREE.Vector3(x, 1.5, 0).project(camera);
    const top = new THREE.Vector3(x, 3.4, 0).project(camera);
    const bottom = new THREE.Vector3(x, 0, 1.3).project(camera);
    const targetWidth = (2.05 / (camera.right - camera.left)) * 100;
    return {
      id,
      label,
      left: `${(center.x + 1) * 50 - targetWidth / 2}%`,
      top: `${(1 - top.y) * 50}%`,
      width: `${targetWidth}%`,
      height: `${(top.y - bottom.y) * 50}%`,
    };
  });
}
function fail(reason: string) {
  if (!failed) {
    failed = true;
    cancelAnimationFrame(frame);
    emit("failure", reason);
  }
}
function lost(event: Event) {
  event.preventDefault();
  fail("WebGL 上下文丢失，已切换兼容视图");
}
function select(event: PointerEvent) {
  if (!host.value || !camera) return;
  const r = host.value.getBoundingClientRect();
  pointer.set(
    ((event.clientX - r.left) / r.width) * 2 - 1,
    (-(event.clientY - r.top) / r.height) * 2 + 1,
  );
  ray.setFromCamera(pointer, camera);
  const hit = ray.intersectObjects(selectable)[0];
  if (hit) emit("select", hit.object.userData.id);
}
onMounted(() => {
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute(
      "aria-label",
      "金属光泽实时三维整机，点击设备单元查看详情",
    );
    renderer.domElement.addEventListener("webglcontextlost", lost);
    host.value!.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.OrthographicCamera(-20, 20, 5, -5, 0.1, 150);
    // Keep the printing-line X axis horizontal on screen; elevation preserves depth.
    camera.position.set(0, 6, 26);
    camera.lookAt(0, 1.3, 0);
    const room = new RoomEnvironment();
    // Real emissive softboxes in the reflection environment create crisp metallic bands.
    for (const [x, y, z, width, height] of [
      [-4, 5, 3, 2, 7],
      [4, 4, -2, 1, 6],
    ]) {
      const softbox = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(5, 6, 7),
          side: THREE.DoubleSide,
        }),
      );
      softbox.position.set(x!, y!, z!);
      softbox.lookAt(0, 1, 0);
      room.add(softbox);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    scene.environmentIntensity = 1.15;
    room.dispose();
    pmrem.dispose();
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    scene.add(new THREE.HemisphereLight("#ffffff", "#a1b8c6", 1.5));
    const light = new THREE.DirectionalLight("#f2f8ff", 2.4);
    light.position.set(-3, 18, 10);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    Object.assign(light.shadow.camera, {
      left: -20,
      right: 20,
      top: 10,
      bottom: -10,
    });
    scene.add(light);
    const rimLight = new THREE.DirectionalLight("#9eeaff", 2);
    rimLight.position.set(8, 5, -5);
    scene.add(rimLight);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(100, 40),
      new THREE.ShadowMaterial({ opacity: 0.09 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    floor.receiveShadow = true;
    scene.add(floor);
    build();
    resize = new ResizeObserver(fit);
    resize.observe(host.value!);
    const animate = (time: number) => {
      if (failed) return;
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      if (
        !document.hidden &&
        !reduced.matches &&
        machineObjectMoving(props.snapshot, "unwinder")
      ) {
        // Display units along the web. The same displacement drives the contact surfaces.
        const distance = dt * 1.2 * (props.snapshot.speed / 120);
        rotors.forEach((r) => {
          if (r.userData.active && machineObjectMoving(props.snapshot, r.userData.id))
            r.rotation.z +=
              (distance / r.userData.radius) * r.userData.direction;
        });
        const path = webPath;
        const span = path.max - path.min;
        moving.forEach((m) => {
          const startX = m.userData.pathX;
          const tangentScale = Math.hypot(1, path.sample(startX).slope);
          const x = path.min + ((startX - path.min + distance / tangentScale) % span);
          positionFlowMarker(m, x);
        });
      }
      try {
        renderer!.render(scene, camera);
      } catch {
        fail("3D 绘制异常，已切换兼容视图");
        return;
      }
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
  } catch {
    fail("当前环境无法初始化 WebGL，已切换兼容视图");
  }
});
watch(
  [() => props.structure.units, () => props.structure.unwind, () => props.structure.rewind,
   () => props.snapshot.units.map((unit) => unit.id + "=" + unit.color).join("|")],
  build,
);
watch(() => props.selected, highlight);
watch(() => props.markerStyle, updateMarkerStyle);
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  resize?.disconnect();
  renderer?.domElement.removeEventListener("webglcontextlost", lost);
  if (scene) release(scene);
  environment?.dispose();
  renderer?.dispose();
  renderer?.domElement.remove();
});
</script>
<template>
  <div ref="host" class="three-host" @pointerup="select">
    <button
      v-for="target in targets"
      :key="target.id"
      class="machine-unit-target"
      :data-object-id="target.id"
      :data-state="statuses[target.id].kind"
      :aria-description="statuses[target.id].description"
      :class="{ selected: selected === target.id }"
      :style="{
        left: target.left,
        top: target.top,
        width: target.width,
        height: target.height,
      }"
      :aria-label="`${target.label}，查看详情`"
      :aria-pressed="selected === target.id"
      @pointerup.stop
      @click.stop="emit('select', target.id)"
    >
      <span class="target-label"
        >{{ target.label }}<b v-if="selected === target.id">✓</b></span
      >
      <MachineStateBadge class="target-state" :status="statuses[target.id]" />
    </button>
  </div>
</template>
<style scoped>
.machine-unit-target {
  position: absolute;
  z-index: 2;
  padding: 8px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: var(--ui-muted, #426478);
  cursor: pointer;
  text-align: left;
  transition:
    background 0.15s,
    border-color 0.15s,
    box-shadow 0.15s;
}
.machine-unit-target > .target-label {
  position: absolute;
  inset: 8px 8px auto;
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
}
.machine-unit-target > .target-state {
  position: absolute;
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
}
.machine-unit-target[data-state="alarm"]:not(.selected) {
  border-color: var(--ui-warning-border);
}
.machine-unit-target:hover {
  border-color: var(--ui-accent, #087d9c);
  background: #48b5ce0d;
}
.machine-unit-target.selected {
  border: 3px solid var(--ui-accent, #087d9c);
  background: #48b5ce18;
  box-shadow:
    0 0 0 3px #48b5ce25,
    inset 0 0 22px #48b5ce15;
  color: var(--ui-accent, #087d9c);
}
.machine-unit-target:focus-visible {
  outline: 3px solid var(--ui-accent, #087d9c);
  outline-offset: 4px;
}
</style>
