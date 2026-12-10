import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";

const canvas = document.querySelector("#c");
const statusEl = document.querySelector("#status");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#cfe4d4");
scene.fog = new THREE.Fog("#cfe4d4", 30, 120);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 2, 6);

const controls = new PointerLockControls(camera, document.body);

const hemi = new THREE.HemisphereLight("#f8ffe8", "#5f7f66", 1.1);
scene.add(hemi);

const sun = new THREE.DirectionalLight("#fff4d6", 1.2);
sun.position.set(18, 24, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);

const floorMat = new THREE.MeshStandardMaterial({ color: "#7fa36f" });
const platformMat = new THREE.MeshStandardMaterial({ color: "#d8c39a" });
const accentMat = new THREE.MeshStandardMaterial({ color: "#7d9ad6" });
const goalMat = new THREE.MeshStandardMaterial({ color: "#8dff5a", emissive: "#3f9f22", emissiveIntensity: 0.45 });
const playerMat = new THREE.MeshStandardMaterial({ color: "#efefef" });

const colliders = [];

function addBox({ x, y, z, w, h, d, material, shadow = true }) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  scene.add(mesh);
  colliders.push(new THREE.Box3().setFromObject(mesh));
  return mesh;
}

// Ground
addBox({ x: 0, y: -0.5, z: 0, w: 40, h: 1, d: 40, material: floorMat });

// Parkour course
addBox({ x: 0, y: 0.6, z: -8, w: 4, h: 1.2, d: 4, material: platformMat });
addBox({ x: 4.5, y: 1.4, z: -13, w: 3.5, h: 1.2, d: 3.5, material: accentMat });
addBox({ x: -1.5, y: 2.2, z: -18, w: 3, h: 1.2, d: 4, material: platformMat });
addBox({ x: 3, y: 3.0, z: -23, w: 4, h: 1.2, d: 3, material: accentMat });
const goal = addBox({ x: 0, y: 4.0, z: -29, w: 4.5, h: 1.2, d: 4.5, material: goalMat });

const player = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.9), playerMat);
const BASE_LEVEL_Y = 0;
const PLAYER_HALF = new THREE.Vector3(0.45, 0.85, 0.45);
// spawn with feet 2 units above base ground level (ground top is y=0)
const PLAYER_SPAWN = new THREE.Vector3(0, BASE_LEVEL_Y + 2 + PLAYER_HALF.y, 2);
player.position.copy(PLAYER_SPAWN);
player.castShadow = true;
scene.add(player);

const playerBox = new THREE.Box3();
const blockBox = new THREE.Box3();

const keys = new Set();
let velocityY = 0;
let onGround = false;
let won = false;

const gravity = -22;
const moveSpeed = 6.5;
const jumpSpeed = 8.5;

document.addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (e.code === "Space") e.preventDefault();
});
document.addEventListener("keyup", (e) => keys.delete(e.code));

canvas.addEventListener("click", () => {
  if (!won) controls.lock();
});

controls.addEventListener("lock", () => {
  statusEl.textContent = "Reach the glowing platform";
});

controls.addEventListener("unlock", () => {
  if (!won) statusEl.textContent = "Click to play";
});

// Live-reload (dev server): refresh on file changes
if (location.protocol.startsWith("http")) {
  try {
    const es = new EventSource("/__livereload");
    es.onmessage = (e) => {
      if (e.data === "reload") location.reload();
    };
    es.onerror = () => {
      // server may be restarting; browser will retry automatically
    };
  } catch {
    // no live reload available
  }
}

function resolveCollisionsX(pos) {
  playerBox.setFromCenterAndSize(pos, PLAYER_HALF.clone().multiplyScalar(2));
  for (const box of colliders) {
    if (!playerBox.intersectsBox(box)) continue;
    blockBox.copy(box);
    const penX1 = playerBox.max.x - blockBox.min.x;
    const penX2 = blockBox.max.x - playerBox.min.x;
    if (penX1 < penX2) pos.x -= penX1;
    else pos.x += penX2;
    playerBox.setFromCenterAndSize(pos, PLAYER_HALF.clone().multiplyScalar(2));
  }
}

function resolveCollisionsZ(pos) {
  playerBox.setFromCenterAndSize(pos, PLAYER_HALF.clone().multiplyScalar(2));
  for (const box of colliders) {
    if (!playerBox.intersectsBox(box)) continue;
    blockBox.copy(box);
    const penZ1 = playerBox.max.z - blockBox.min.z;
    const penZ2 = blockBox.max.z - playerBox.min.z;
    if (penZ1 < penZ2) pos.z -= penZ1;
    else pos.z += penZ2;
    playerBox.setFromCenterAndSize(pos, PLAYER_HALF.clone().multiplyScalar(2));
  }
}

function resolveCollisionsY(pos) {
  playerBox.setFromCenterAndSize(pos, PLAYER_HALF.clone().multiplyScalar(2));
  for (const box of colliders) {
    if (!playerBox.intersectsBox(box)) continue;
    blockBox.copy(box);
    const penFromBelow = playerBox.max.y - blockBox.min.y;
    const penFromAbove = blockBox.max.y - playerBox.min.y;
    if (velocityY <= 0 && penFromBelow > 0 && penFromAbove > 0) {
      pos.y = blockBox.max.y + PLAYER_HALF.y;
      velocityY = 0;
      onGround = true;
    } else if (velocityY > 0 && penFromBelow > 0 && penFromAbove > 0) {
      pos.y = blockBox.min.y - PLAYER_HALF.y;
      velocityY = 0;
    } else {
      if (penFromBelow < penFromAbove) {
        pos.y = blockBox.min.y - PLAYER_HALF.y;
        velocityY = 0;
      } else {
        pos.y = blockBox.max.y + PLAYER_HALF.y;
        velocityY = 0;
        onGround = true;
      }
    }
    playerBox.setFromCenterAndSize(pos, PLAYER_HALF.clone().multiplyScalar(2));
  }
}

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  goal.rotation.y += dt * 1.2;

  if (controls.isLocked && !won) {
    const move = new THREE.Vector3();
    if (keys.has("KeyW")) move.z -= 1;
    if (keys.has("KeyS")) move.z += 1;
    if (keys.has("KeyA")) move.x -= 1;
    if (keys.has("KeyD")) move.x += 1;
    if (move.lengthSq() > 0) move.normalize();

    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).negate();

    const nextPos = player.position.clone();

    // Horizontal X
    nextPos.addScaledVector(forward, move.z * moveSpeed * dt);
    nextPos.addScaledVector(right, move.x * moveSpeed * dt);
    resolveCollisionsX(nextPos);

    // Vertical
    onGround = false;
    velocityY += gravity * dt;
    nextPos.y += velocityY * dt;
    resolveCollisionsY(nextPos);
    if (velocityY === 0) {
      // check if still supported: test small downward probe not needed; onGround set when landing
    }
    // Recheck X/Z after vertical correction to reduce sticking
    resolveCollisionsX(nextPos);
    resolveCollisionsZ(nextPos);

    if (nextPos.y < -12) {
      nextPos.copy(PLAYER_SPAWN);
      velocityY = 0;
    }

    if (keys.has("Space") && onGround) {
      velocityY = jumpSpeed;
      onGround = false;
    }

    player.position.copy(nextPos);
    camera.position.set(player.position.x, player.position.y + 0.55, player.position.z);

    const goalDist = player.position.distanceTo(goal.position.clone().add(new THREE.Vector3(0, 0.8, 0)));
    if (goalDist < 2.2) {
      won = true;
      controls.unlock();
      statusEl.textContent = "You made it. Refresh to run it again.";
    }
  } else if (!won) {
    camera.position.set(player.position.x, player.position.y + 0.55, player.position.z);
  }

  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
