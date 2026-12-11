import * as THREE from 'three';

export function box(parent, size, xyz, color) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.64, metalness: 0.18 }));
  mesh.position.set(...xyz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function entity(root, id, name, detail, position) {
  const group = new THREE.Group();
  group.position.set(...position);
  group.userData.id = id;
  root.add(group);
  return { id, name, detail, group };
}
