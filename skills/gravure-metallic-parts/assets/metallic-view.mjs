import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// These r178 renderer settings travel in glTF extras alongside the portable PBR materials.
export function applyGravureMeshSettings(root) {
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = node.userData.castShadow === true;
    node.receiveShadow = node.userData.receiveShadow === true;
    node.renderOrder = node.userData.renderOrder ?? 0;
    if (node.material.userData.envMapIntensity !== undefined) {
      node.material.envMapIntensity = node.material.userData.envMapIntensity;
    }
    if (node.material.userData.forceSinglePass !== undefined) {
      node.material.forceSinglePass = node.material.userData.forceSinglePass;
    }
  });
}

// Use a dedicated scene and alpha-enabled, antialiased renderer for the HMI view.
// The caller owns the model, renderer and canvas. Call fit again when the canvas resizes.
export function setupGravureView(renderer, scene, model) {
  applyGravureMeshSettings(model);
  scene.add(model);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const room = new RoomEnvironment();
  for (const [x, y, z, width, height] of [[-4, 5, 3, 2, 7], [4, 4, -2, 1, 6]]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 6, 7), side: THREE.DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 1, 0);
    room.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const reflections = pmrem.fromScene(room, 0.04);
  scene.environment = reflections.texture;
  scene.environmentIntensity = 1.15;
  room.dispose();
  pmrem.dispose();

  const sky = new THREE.HemisphereLight('#ffffff', '#a1b8c6', 1.5);
  const key = new THREE.DirectionalLight('#f2f8ff', 2.4);
  key.position.set(-3, 18, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -20, right: 20, top: 10, bottom: -10 });
  const rim = new THREE.DirectionalLight('#9eeaff', 2);
  rim.position.set(8, 5, -5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 40),
    new THREE.ShadowMaterial({ opacity: 0.09 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.01;
  floor.receiveShadow = true;
  scene.add(sky, key, rim, floor);

  const camera = new THREE.OrthographicCamera(-20, 20, 5, -5, 0.1, 150);
  camera.position.set(0, 6, 26);
  camera.lookAt(0, 1.3, 0);
  const rollerRadius = model.userData.rollerRadius;
  if (rollerRadius) {
    // A loose roller has its own axle as origin. Keep the reference viewing angle.
    camera.position.y -= 1.3;
    camera.lookAt(0, 0, 0);
    floor.visible = false;
  }
  const span = model.getObjectByName('web') ? 24.96 : 3.2;
  function fit(width, height) {
    if (width <= 0 || height <= 0) return;
    renderer.setSize(width, height, false);
    const aspect = width / height;
    const halfHeight = rollerRadius
      ? Math.max(rollerRadius + 0.35, (rollerRadius + 0.2) / aspect)
      : Math.max(2.4, span / aspect / 2);
    Object.assign(camera, { left: -halfHeight * aspect, right: halfHeight * aspect,
      top: halfHeight, bottom: -halfHeight });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function dispose() {
    scene.remove(sky, key, rim, floor);
    scene.environment = null;
    reflections.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    key.dispose();
  }
  return { camera, fit, dispose };
}
