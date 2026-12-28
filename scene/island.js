// Lantern Isle in 3D, for Huddle's landing page: a little island diorama with the three
// sellers' businesses (the ferry, Driftwood Stays and Sea Sprite's scooters), a ferry that
// sails out and back, a scooter that loops the island road, and paper lanterns that
// drift up into the sky. Built from simple shapes, no models or textures.
//
// scripts/bundle-scene.mjs bundles this file with the parts of three.js it uses into
// sites/huddle/js/island.bundle.js. The page calls mountIsland(canvas).
import {
  ACESFilmicToneMapping, AmbientLight, BoxGeometry, CatmullRomCurve3, Clock, Color, ConeGeometry, CylinderGeometry,
  DirectionalLight, DodecahedronGeometry, ExtrudeGeometry, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial,
  PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Scene, Shape, SphereGeometry, SRGBColorSpace,
  TorusGeometry, TubeGeometry, Vector3, WebGLRenderer,
} from "three";

const PALETTE = {
  clay: "#b9532c", clayDark: "#8f3d1f", sand: "#e9c08f", sandDark: "#d4a26c", grass: "#a7b265", grassDark: "#8c9a4f",
  sea: "#3f8f94", seaDeep: "#2a6d73", cream: "#f6eee2", roof: "#c75a32", wood: "#8a5a3c", lantern: "#f6a53a",
  ferry: "#f4efe6", ferryStripe: "#c4502c", scooter: "#d1473a", rock: "#b49478", trunk: "#7a5236", leaf: "#6f8f3e",
};

/**
 * A material in the diorama's soft clay look.
 *
 * :param color: The color.
 * :param extra: Other material options.
 * :return: The material.
 */
function clay(color, extra = {}) {
  return new MeshStandardMaterial({ color: new Color(color), roughness: 0.85, metalness: 0, flatShading: true, ...extra });
}

/**
 * A mesh that casts and receives shadows.
 *
 * :param geometry: The geometry.
 * :param material: The material.
 * :return: The mesh.
 */
function solid(geometry, material) {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * A rounded rectangle slab, as thick as depth, lying flat.
 *
 * :param width: Its width.
 * :param length: Its length.
 * :param radius: The corner radius.
 * :param depth: Its thickness.
 * :param material: Its material.
 * :return: The mesh, its top at y = 0.
 */
function slab(width, length, radius, depth, material) {
  const shape = new Shape();
  const x = -width / 2;
  const y = -length / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + length - radius);
  shape.quadraticCurveTo(x + width, y + length, x + width - radius, y + length);
  shape.lineTo(x + radius, y + length);
  shape.quadraticCurveTo(x, y + length, x, y + length - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  const geometry = new ExtrudeGeometry(shape, { depth: depth, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.18, bevelSegments: 3, curveSegments: 10 });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -depth, 0);
  return solid(geometry, material);
}

/**
 * Driftwood Stays: a cottage with a clay roof, a door and two windows.
 *
 * :return: The group.
 */
function cottage() {
  const group = new Group();
  const body = solid(new BoxGeometry(2.2, 1.3, 1.6), clay(PALETTE.cream));
  body.position.y = 0.65;
  const roof = solid(new CylinderGeometry(0.01, 1.55, 0.95, 4, 1), clay(PALETTE.roof));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.05, 1, 0.78);
  roof.position.y = 1.78;
  const door = solid(new BoxGeometry(0.42, 0.7, 0.06), clay(PALETTE.wood));
  door.position.set(0, 0.35, 0.82);
  group.add(body, roof, door);
  for (const x of [-0.68, 0.68]) {
    const glow = new Mesh(new BoxGeometry(0.36, 0.34, 0.05), new MeshStandardMaterial({ color: "#ffd38a", emissive: "#f6a53a", emissiveIntensity: 0.9 }));
    glow.position.set(x, 0.78, 0.81);
    group.add(glow);
  }
  const chimney = solid(new BoxGeometry(0.25, 0.6, 0.25), clay(PALETTE.clayDark));
  chimney.position.set(0.55, 1.95, -0.2);
  group.add(chimney);
  return group;
}

/**
 * A palm tree with a leaning trunk and drooping leaves.
 *
 * :param height: The trunk's height.
 * :return: The group.
 */
function palm(height = 1.8) {
  const group = new Group();
  const trunk = solid(new CylinderGeometry(0.07, 0.12, height, 6), clay(PALETTE.trunk));
  trunk.position.y = height / 2;
  trunk.rotation.z = 0.12;
  group.add(trunk);
  for (let i = 0; i < 6; i += 1) {
    const leaf = solid(new ConeGeometry(0.16, 1.1, 4), clay(i % 2 ? PALETTE.leaf : PALETTE.grassDark));
    leaf.position.set(0.12, height, 0);
    leaf.rotation.set(0, (i / 6) * Math.PI * 2, 1.9);
    leaf.translateY(0.45);
    group.add(leaf);
  }
  return group;
}

/**
 * The lighthouse that stands for Huddle: striped, with a warm light on top.
 *
 * :return: {group, light}.
 */
function lighthouse() {
  const group = new Group();
  const stripes = [PALETTE.cream, PALETTE.clay, PALETTE.cream, PALETTE.clay];
  stripes.forEach((color, index) => {
    const part = solid(new CylinderGeometry(0.42 - index * 0.05, 0.47 - index * 0.05, 0.6, 10), clay(color));
    part.position.y = 0.3 + index * 0.6;
    group.add(part);
  });
  const lamp = new Mesh(new CylinderGeometry(0.26, 0.26, 0.38, 10), new MeshStandardMaterial({ color: "#ffe2a8", emissive: "#f6a53a", emissiveIntensity: 1.6 }));
  lamp.position.y = 2.6;
  const cap = solid(new ConeGeometry(0.34, 0.4, 10), clay(PALETTE.clayDark));
  cap.position.y = 3;
  const light = new PointLight("#ffb347", 6, 7, 1.6);
  light.position.y = 2.6;
  group.add(lamp, cap, light);
  return { group: group, light: light };
}

/**
 * Lantern Ferry's boat: a hull, a cabin and a stripe.
 *
 * :return: The group.
 */
function ferryBoat() {
  const group = new Group();
  const hull = solid(new BoxGeometry(1.5, 0.36, 0.7), clay(PALETTE.ferry));
  hull.position.y = 0.12;
  const stripe = solid(new BoxGeometry(1.52, 0.1, 0.72), clay(PALETTE.ferryStripe));
  stripe.position.y = 0.02;
  const cabin = solid(new BoxGeometry(0.7, 0.36, 0.55), clay(PALETTE.cream));
  cabin.position.set(-0.15, 0.48, 0);
  const funnel = solid(new CylinderGeometry(0.09, 0.11, 0.32, 8), clay(PALETTE.ferryStripe));
  funnel.position.set(-0.2, 0.82, 0);
  group.add(hull, stripe, cabin, funnel);
  return group;
}

/**
 * Sea Sprite's scooter with its rider.
 *
 * :return: The group.
 */
function scooter() {
  const group = new Group();
  const body = solid(new BoxGeometry(0.55, 0.18, 0.2), clay(PALETTE.scooter));
  body.position.y = 0.2;
  const wheel = new TorusGeometry(0.08, 0.04, 6, 12);
  for (const x of [-0.22, 0.22]) {
    const each = solid(wheel, clay("#2b2522"));
    each.position.set(x, 0.1, 0);
    group.add(each);
  }
  const rider = solid(new CylinderGeometry(0.09, 0.11, 0.34, 8), clay("#3f8f94"));
  rider.position.set(-0.05, 0.45, 0);
  const head = solid(new SphereGeometry(0.1, 10, 8), clay("#f2c27a"));
  head.position.set(-0.05, 0.7, 0);
  group.add(body, rider, head);
  return group;
}

/**
 * One paper lantern that glows.
 *
 * :return: The mesh.
 */
function paperLantern() {
  const mesh = new Mesh(new CylinderGeometry(0.11, 0.09, 0.22, 8), new MeshStandardMaterial({ color: "#ffd18a", emissive: PALETTE.lantern, emissiveIntensity: 1.4, transparent: true }));
  return mesh;
}

/**
 * Draw the island in a canvas and animate it until the page leaves.
 *
 * :param canvas: The canvas.
 * :param options: {still: true to draw one frame and not animate}.
 * :return: {stop}.
 */
export function mountIsland(canvas, options = {}) {
  const renderer = new WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 0.1, 200);
  const target = new Vector3(0, 0.2, 0);

  scene.add(new HemisphereLight("#fff4e6", "#b06a45", 1.4));
  scene.add(new AmbientLight("#ffffff", 0.25));
  const sun = new DirectionalLight("#fff1dc", 2.6);
  sun.position.set(8, 14, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const world = new Group();
  scene.add(world);

  // The diorama: a clay base, the sea in it, and the island on the sea.
  const base = slab(15, 11, 1.6, 1.4, clay(PALETTE.clay));
  base.position.y = -0.62;
  world.add(base);
  const seaGeometry = new PlaneGeometry(14.2, 10.2, 48, 36);
  seaGeometry.rotateX(-Math.PI / 2);
  const sea = new Mesh(seaGeometry, new MeshStandardMaterial({ color: PALETTE.sea, roughness: 0.35, metalness: 0.05, flatShading: true }));
  sea.position.y = -0.25;
  sea.receiveShadow = true;
  world.add(sea);
  const seaBase = sea.geometry.attributes.position.array.slice();

  const island = new Group();
  island.position.set(-1.2, 0, 0.2);
  world.add(island);
  const beach = slab(8.6, 6.4, 2.4, 0.5, clay(PALETTE.sand));
  beach.position.y = 0.05;
  const meadow = slab(6.4, 4.4, 1.9, 0.3, clay(PALETTE.grass));
  meadow.position.y = 0.32;
  island.add(beach, meadow);

  // The island road and the scooter on it.
  const roadPath = new CatmullRomCurve3([
    new Vector3(-2.4, 0.34, -1.2), new Vector3(0, 0.34, -1.6), new Vector3(2.3, 0.34, -1), new Vector3(2.5, 0.34, 0.9),
    new Vector3(0.4, 0.34, 1.5), new Vector3(-2.2, 0.34, 1.2), new Vector3(-2.8, 0.34, 0),
  ], true);
  const road = new Mesh(new TubeGeometry(roadPath, 120, 0.2, 6, true), clay(PALETTE.sandDark));
  road.scale.y = 0.15;
  road.position.y = 0.3;
  road.receiveShadow = true;
  island.add(road);
  const rider = scooter();
  island.add(rider);

  const house = cottage();
  house.position.set(0.3, 0.32, -0.1);
  house.rotation.y = -0.35;
  island.add(house);
  const tower = lighthouse();
  tower.group.position.set(-2.6, 0.32, -1.7);
  island.add(tower.group);
  for (const [x, z, h, r] of [[2.6, -1.9, 1.9, 0.2], [3.2, 0.2, 1.5, 1.2], [-3.3, 1.6, 1.7, 2.4], [1.6, 2.1, 1.4, 3.6], [-1.4, 2.1, 1.6, 0.8]]) {
    const tree = palm(h);
    tree.position.set(x, 0.05, z);
    tree.rotation.y = r;
    island.add(tree);
  }
  for (const [x, z, s] of [[3.8, -2.3, 0.35], [-3.9, -0.5, 0.28], [3.6, 2.2, 0.3], [-0.8, -2.8, 0.22]]) {
    const rock = solid(new DodecahedronGeometry(s, 0), clay(PALETTE.rock));
    rock.position.set(x, 0.12, z);
    island.add(rock);
  }

  // The ferry pier, and the ferry's route out to sea and back.
  const pier = solid(new BoxGeometry(2.2, 0.12, 0.6), clay(PALETTE.wood));
  pier.position.set(3.9, 0.1, 0.4);
  world.add(pier);
  const route = new CatmullRomCurve3([
    new Vector3(5.2, -0.15, 0.4), new Vector3(6.2, -0.15, 2.6), new Vector3(4.2, -0.15, 4.2), new Vector3(1, -0.15, 4.3),
    new Vector3(-3, -0.15, 4.2), new Vector3(-5.6, -0.15, 3), new Vector3(-6.2, -0.15, 0), new Vector3(-5.5, -0.15, -3.6),
    new Vector3(-1, -0.15, -4.3), new Vector3(4, -0.15, -4.1), new Vector3(6.1, -0.15, -2.2),
  ], true);
  const boat = ferryBoat();
  world.add(boat);

  // Paper lanterns drift up from the island and fade, then start again.
  const lanterns = [];
  for (let i = 0; i < 14; i += 1) {
    const mesh = paperLantern();
    const start = new Vector3(MathUtils.randFloat(-3.2, 2.6), 0.6, MathUtils.randFloat(-1.8, 1.8));
    lanterns.push({ mesh: mesh, start: start, phase: i / 14, sway: MathUtils.randFloat(0.4, 1) });
    island.add(mesh);
  }

  // Follow the pointer a little, so the diorama feels in the hand.
  const pointer = { x: 0, y: 0 };
  const onPointer = (event) => {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });

  const resize = () => {
    const width = canvas.clientWidth || 600;
    const height = canvas.clientHeight || 500;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Pull back on narrow screens so the whole diorama stays in view.
    const distance = camera.aspect < 1 ? 46 : 36;
    camera.position.set(distance * 0.62, distance * 0.56, distance * 0.62);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const clock = new Clock();
  let visible = true;
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  });
  seen.observe(canvas);

  const frame = (time) => {
    const point = new Vector3();
    // The sea's small waves.
    const positions = sea.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      const x = seaBase[i * 3];
      const z = seaBase[i * 3 + 2];
      positions.array[i * 3 + 1] = Math.sin(x * 0.9 + time * 1.4) * 0.06 + Math.cos(z * 1.1 + time * 1.1) * 0.05;
    }
    positions.needsUpdate = true;
    sea.geometry.computeVertexNormals();
    // The ferry, facing where it goes, bobbing.
    const t = (time * 0.025) % 1;
    route.getPointAt(t, point);
    boat.position.copy(point);
    boat.position.y += Math.sin(time * 2.2) * 0.05;
    const ahead = route.getPointAt((t + 0.004) % 1);
    boat.lookAt(ahead.x, boat.position.y, ahead.z);
    boat.rotateY(-Math.PI / 2);
    boat.rotation.z = Math.sin(time * 1.6) * 0.04;
    // The scooter on its loop.
    const s = (time * 0.06) % 1;
    roadPath.getPointAt(s, point);
    rider.position.set(point.x, 0.36, point.z);
    const next = roadPath.getPointAt((s + 0.01) % 1);
    rider.lookAt(next.x, 0.36, next.z);
    rider.rotateY(-Math.PI / 2);
    // The lanterns rise and fade.
    for (const lantern of lanterns) {
      const life = (time * 0.06 + lantern.phase) % 1;
      lantern.mesh.position.set(lantern.start.x + Math.sin(time * lantern.sway + lantern.phase * 9) * 0.4 * life, lantern.start.y + life * 6.5, lantern.start.z + Math.cos(time * lantern.sway) * 0.3 * life);
      lantern.mesh.material.opacity = life < 0.1 ? life * 10 : life > 0.75 ? (1 - life) * 4 : 1;
      lantern.mesh.visible = life > 0.02;
    }
    tower.light.intensity = 5 + Math.sin(time * 3) * 1.5;
    // The camera eases toward the pointer and breathes a little.
    world.rotation.y = MathUtils.lerp(world.rotation.y, pointer.x * 0.18 + Math.sin(time * 0.15) * 0.06, 0.04);
    world.position.y = Math.sin(time * 0.8) * 0.08;
    camera.lookAt(target.x, target.y - pointer.y * 0.6, target.z);
    renderer.render(scene, camera);
  };

  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (visible) {
      frame(clock.getElapsedTime());
    }
  };
  if (options.still) {
    frame(4);
  } else {
    loop();
  }
  canvas.classList.add("ready");
  return {
    stop() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onPointer);
      renderer.dispose();
    },
  };
}
