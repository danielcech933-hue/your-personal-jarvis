import type { StudioPart } from './studio-layout';

/** Builds a real editable Three.js model from a bounded, declarative geometry recipe. */
export function buildCustomStudioModel(T: any, parts: StudioPart[]) {
  const group = new T.Group();
  for (const part of parts) {
    const geometry = part.shape === 'box'
      ? new T.BoxGeometry(part.width, part.height, part.depth)
      : part.shape === 'sphere'
        ? new T.SphereGeometry(0.5, 24, 16)
        : new T.CylinderGeometry(part.width / 2, part.depth / 2, part.height, 24);
    const isGlass = part.material === 'glass';
    const material = new T.MeshStandardMaterial({
      color: part.color,
      roughness: part.material === 'wood' ? 0.86 : isGlass ? 0.16 : 0.52,
      metalness: part.material === 'metal' ? 0.78 : 0.03,
      transparent: isGlass,
      opacity: isGlass ? 0.56 : 1,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(part.x, part.y, part.z);
    mesh.rotation.set(
      (part.rotationX ?? 0) * Math.PI / 180,
      (part.rotationY ?? 0) * Math.PI / 180,
      (part.rotationZ ?? 0) * Math.PI / 180,
    );
    if (part.shape === 'sphere') mesh.scale.set(part.width, part.height, part.depth);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
