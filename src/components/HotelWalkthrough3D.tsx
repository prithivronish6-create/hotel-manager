import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { QrCode } from 'lucide-react';
import type { TableConfig } from '../types/hotel';
import { getZoneTheme } from '../utils/zoneColors';

interface HotelWalkthrough3DProps {
  tables: TableConfig[];
  activeTableIds: string[];
  onOrderAtTable: (tableId: string) => void;
  compactHeightClass?: string;
}

type TakeMode = 'exterior' | 'take1_arrival' | 'take2_table_orbit' | 'dual_auto';

// Built-in default coordinates matching hotel_catalog/tables.json so all 12 tables render immediately on frame 1
const DEFAULT_TABLES: TableConfig[] = [
  { id: 'T01', number: 1, label: 'Table 01', seats: 4, zone: 'Main Hall', position: { x: -4.6, z: -1.5 } },
  { id: 'T02', number: 2, label: 'Table 02', seats: 4, zone: 'Main Hall', position: { x: 0.0, z: -1.5 } },
  { id: 'T03', number: 3, label: 'Table 03', seats: 4, zone: 'Main Hall', position: { x: 4.6, z: -1.5 } },
  { id: 'T04', number: 4, label: 'Table 04', seats: 4, zone: 'Center Row', position: { x: -4.6, z: -5.6 } },
  { id: 'T05', number: 5, label: 'Table 05', seats: 4, zone: 'Center Row', position: { x: 0.0, z: -5.6 } },
  { id: 'T06', number: 6, label: 'Table 06', seats: 4, zone: 'Center Row', position: { x: 4.6, z: -5.6 } },
  { id: 'T07', number: 7, label: 'Table 07', seats: 4, zone: 'Crown Wall', position: { x: -4.6, z: -9.6 } },
  { id: 'T08', number: 8, label: 'Table 08', seats: 4, zone: 'Crown Wall', position: { x: 0.0, z: -9.6 } },
  { id: 'T09', number: 9, label: 'Table 09', seats: 4, zone: 'Crown Wall', position: { x: 4.6, z: -9.6 } },
  { id: 'T10', number: 10, label: 'Table 10', seats: 4, zone: 'Window Bay', position: { x: -8.2, z: -3.5 } },
  { id: 'T11', number: 11, label: 'Table 11', seats: 4, zone: 'Window Bay', position: { x: -8.2, z: -7.6 } },
  { id: 'T12', number: 12, label: 'Table 12', seats: 4, zone: 'Buffet Side', position: { x: 8.0, z: -7.6 } },
];

// Pre-allocated math helpers (zero GC inside animation loop)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _guestGoal = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createMarbleTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F2EBE0';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(130,108,82,0.2)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(176,148,112,0.22)';
  ctx.lineWidth = 1.6;
  for (let v = 0; v < 26; v++) {
    ctx.beginPath();
    let x = (v * 73) % 512;
    let y = (v * 41) % 512;
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += Math.sin(v + s * 1.4) * 44;
      y += 28 + Math.cos(v * 0.7 + s) * 14;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = anisotropy;
  return tex;
}

function createCrownSignTexture(darkBg: boolean, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = darkBg ? '#181412' : '#EFE8DC';
  ctx.fillRect(0, 0, 512, 256);

  const grad = ctx.createRadialGradient(256, 118, 12, 256, 128, 220);
  grad.addColorStop(0, darkBg ? 'rgba(244, 194, 88, 0.36)' : 'rgba(198, 146, 40, 0.25)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = darkBg ? '#F7D77E' : '#8C5E08';
  ctx.beginPath();
  ctx.moveTo(192, 108);
  ctx.lineTo(176, 56);
  ctx.lineTo(222, 84);
  ctx.lineTo(256, 36);
  ctx.lineTo(290, 84);
  ctx.lineTo(336, 56);
  ctx.lineTo(320, 108);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(192, 114, 128, 8);
  [176, 256, 336].forEach((cx, i) => {
    ctx.beginPath();
    ctx.arc(cx, i === 1 ? 31 : 51, 6, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillRect(92, 108, 82, 4);
  ctx.fillRect(338, 108, 82, 4);

  ctx.font = '700 84px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = darkBg ? '#FCE4A2' : '#4A2818';
  ctx.shadowColor = darkBg ? 'rgba(255,204,95,0.7)' : 'rgba(194,138,28,0.45)';
  ctx.shadowBlur = 16;
  ctx.fillText('HOTEL', 256, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createQrTentTexture(label: string, accentHex: number, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  const hexStr = `#${accentHex.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(0, 0, 128, 160);
  ctx.fillStyle = hexStr;
  ctx.fillRect(0, 0, 128, 26);
  ctx.strokeStyle = hexStr;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 154);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label.toUpperCase(), 64, 17);

  ctx.fillStyle = '#181412';
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const border = r === 0 || r === 6 || c === 0 || c === 6;
      const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const hash = ((r * 7 + c * 13 + label.charCodeAt(label.length - 1)) % 3) === 0;
      if ((r < 3 && c < 3) || (r < 3 && c > 3) || (r > 3 && c < 3)) {
        if (border || core || (r % 2 === 0 && c % 2 === 0)) {
          ctx.fillRect(24 + c * 11, 36 + r * 11, 10, 10);
        }
      } else if (hash) {
        ctx.fillRect(24 + c * 11, 36 + r * 11, 10, 10);
      }
    }
  }

  ctx.fillStyle = hexStr;
  ctx.font = '700 13px sans-serif';
  ctx.fillText('SCAN QR', 64, 140);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createTableBadgeSprite(label: string, accentHex: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const hexStr = `#${accentHex.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = hexStr;
  ctx.beginPath();
  ctx.roundRect(6, 8, 148, 48, 16);
  ctx.fill();
  ctx.strokeStyle = '#FCE4A2';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.replace('Table ', 'T-'), 80, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.95, 0.38, 1);
  return sprite;
}

function buildChandelier(brassMat: THREE.Material, glowMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), brassMat);
  rod.position.y = -0.45;
  g.add(rod);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.045, 8, 24), brassMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.9;
  g.add(ring);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), glowMat);
    bulb.position.set(Math.cos(a) * 0.9, -0.78, Math.sin(a) * 0.9);
    g.add(bulb);
  }
  return g;
}

function buildPalmTree(barkMat: THREE.Material, leafMat: THREE.Material, potMat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.65, 10), potMat);
  pot.position.y = 0.325;
  group.add(pot);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 2.3, 8), barkMat);
  trunk.position.y = 1.7;
  group.add(trunk);
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 1.35), leafMat);
    frond.position.set(Math.sin(angle) * 0.6, 2.75, Math.cos(angle) * 0.6);
    frond.rotation.y = angle;
    frond.rotation.x = 0.42;
    group.add(frond);
  }
  return group;
}

// Articulated Guest Avatar with hip & knee pivots so it can genuinely WALK IN and SIT DOWN on a chair!
function buildGuestAvatar() {
  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  const kurtaMat = new THREE.MeshStandardMaterial({ color: 0x1b5e38, roughness: 0.62, metalness: 0.04 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x241d19, roughness: 0.85, metalness: 0.04 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc99672, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x16110e, roughness: 0.9 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.6 });

  const buildLeg = (x: number) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.76, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.38, 10), pantsMat);
    thigh.position.y = -0.19;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.38, 0);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.06, 0.36, 10), pantsMat);
    shin.position.y = -0.18;
    knee.add(shin);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.22), shoeMat);
    shoe.position.set(0, -0.36, 0.05);
    knee.add(shoe);
    hip.add(knee);
    return { hip, knee };
  };

  const leftLeg = buildLeg(-0.11);
  const rightLeg = buildLeg(0.11);
  bodyRoot.add(leftLeg.hip);
  bodyRoot.add(rightLeg.hip);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.68, 12), kurtaMat);
  torso.position.y = 1.1;
  bodyRoot.add(torso);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.28, 1.38, 0);
  const lMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.56, 8), kurtaMat);
  lMesh.position.y = -0.26;
  leftArm.add(lMesh);
  bodyRoot.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 1.38, 0);
  const rMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.56, 8), kurtaMat);
  rMesh.position.y = -0.26;
  rightArm.add(rMesh);

  // Glowing smartphone held while scanning the QR card
  const phone = new THREE.Mesh(
    new THREE.BoxGeometry(0.095, 0.16, 0.022),
    new THREE.MeshStandardMaterial({ color: 0xfde293, emissive: 0xc28a1c, emissiveIntensity: 1.0, roughness: 0.2 })
  );
  phone.position.set(0, -0.54, 0.06);
  rightArm.add(phone);
  bodyRoot.add(rightArm);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 14), skinMat);
  head.position.y = 1.62;
  bodyRoot.add(head);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.178, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hair.position.y = 1.64;
  bodyRoot.add(hair);

  return { group, bodyRoot, leftLeg, rightLeg, leftArm, rightArm };
}

export const HotelWalkthrough3D: React.FC<HotelWalkthrough3DProps> = ({
  tables,
  activeTableIds,
  onOrderAtTable,
  compactHeightClass = 'h-[calc(100vh-148px)] min-h-[430px] max-h-[680px]',
}) => {
  const effectiveTables = tables.length > 0 ? tables : DEFAULT_TABLES;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedTableId, setSelectedTableId] = useState<string>('T02');
  const [contextLost, setContextLost] = useState(false);

  const takeRef = useRef<TakeMode>('dual_auto');
  const selectedTableRef = useRef<string>('T02');
  const tablesRef = useRef<TableConfig[]>(effectiveTables);
  const activeIdsRef = useRef<string[]>(activeTableIds);
  const timerRef = useRef<number>(0);
  const manualOverrideRef = useRef<boolean>(false);
  const orbitAngleRef = useRef<number>(0.7);

  useEffect(() => {
    tablesRef.current = tables.length > 0 ? tables : DEFAULT_TABLES;
  }, [tables]);
  useEffect(() => {
    activeIdsRef.current = activeTableIds;
  }, [activeTableIds]);

  const startTake = (nextTake: TakeMode, tableId?: string) => {
    manualOverrideRef.current = false;
    takeRef.current = nextTake;
    timerRef.current = 0;
    if (tableId) {
      selectedTableRef.current = tableId;
      setSelectedTableId(tableId);
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 960;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x5c89be);
    scene.fog = new THREE.Fog(0x90b0d6, 22, 58);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 4.1, 16.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.4;
    controls.maxDistance = 26;
    controls.target.set(0, 2.0, -1.5);
    controls.addEventListener('start', () => {
      manualOverrideRef.current = true;
    });

    // Warm/Cool Lighting Rig
    scene.add(new THREE.HemisphereLight(0xb5d6f5, 0x6f5236, 1.0));
    const keyLight = new THREE.DirectionalLight(0xffe2ae, 1.9);
    keyLight.position.set(9, 14, 14);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hallWarm1 = new THREE.PointLight(0xffd48b, 26, 26, 1.35);
    hallWarm1.position.set(0, 4.4, -3.0);
    scene.add(hallWarm1);
    const hallWarm2 = new THREE.PointLight(0xffcc78, 24, 24, 1.35);
    hallWarm2.position.set(0, 4.4, -8.8);
    scene.add(hallWarm2);

    const marbleTex = createMarbleTexture(maxAniso);
    const extSignTex = createCrownSignTexture(true, maxAniso);
    const intSignTex = createCrownSignTexture(false, maxAniso);

    const marbleFloorMat = new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.2, metalness: 0.1 });
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0xb7b0a5, roughness: 0.55 });
    const graniteMat = new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 0.25, metalness: 0.35 });
    const creamStoneMat = new THREE.MeshStandardMaterial({ color: 0xdfd5c6, roughness: 0.68 });
    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x4f2e1d, roughness: 0.45, metalness: 0.06 });
    const brassMat = new THREE.MeshPhysicalMaterial({ color: 0xd4a442, roughness: 0.22, metalness: 0.92, clearcoat: 0.4 });
    const steelMat = new THREE.MeshPhysicalMaterial({ color: 0xd7dbe0, roughness: 0.18, metalness: 0.94 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffefd4, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.24, depthWrite: false,
    });
    const warmGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffe6a8, emissive: 0xffbd4f, emissiveIntensity: 1.5, roughness: 0.28,
    });

    // Ground & Interior Marble Floor
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), plazaMat);
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(0, -0.04, 16);
    plaza.receiveShadow = true;
    scene.add(plaza);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 18), marbleFloorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -5.5);
    floor.receiveShadow = true;
    scene.add(floor);

    // Grand Dusk Facade
    const fL = new THREE.Mesh(new THREE.BoxGeometry(7.2, 8.6, 0.9), creamStoneMat);
    fL.position.set(-8.6, 4.3, 3.0);
    scene.add(fL);
    const fR = new THREE.Mesh(new THREE.BoxGeometry(7.2, 8.6, 0.9), creamStoneMat);
    fR.position.set(8.6, 4.3, 3.0);
    scene.add(fR);
    const banner = new THREE.Mesh(new THREE.BoxGeometry(10.4, 3.6, 1.05), graniteMat);
    banner.position.set(0, 7.6, 3.15);
    scene.add(banner);
    const extSign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 3.0), new THREE.MeshBasicMaterial({ map: extSignTex }));
    extSign.position.set(0, 7.6, 3.69);
    scene.add(extSign);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.55, 4.4), graniteMat);
    canopy.position.set(0, 3.9, 5.1);
    scene.add(canopy);
    const canopyGlow = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.08, 3.8), warmGlowMat);
    canopyGlow.position.set(0, 3.6, 5.1);
    scene.add(canopyGlow);
    [-4.8, -1.95, 1.95, 4.8].forEach((px) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.8, 0.55), graniteMat);
      p.position.set(px, 1.9, 6.8);
      scene.add(p);
    });

    const doorLeft = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.4, 0.08), glassMat);
    doorLeft.position.set(-0.88, 1.7, 3.0);
    doorLeft.renderOrder = 2;
    scene.add(doorLeft);
    const doorRight = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.4, 0.08), glassMat);
    doorRight.position.set(0.88, 1.7, 3.0);
    doorRight.renderOrder = 2;
    scene.add(doorRight);

    // Interior Walls + Illuminated Marble Sign + Fluted Walnut Slats
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(24, 6.0, 0.4), new THREE.MeshStandardMaterial({ color: 0xe6dcd0, roughness: 0.72 }));
    backWall.position.set(0, 3.0, -13.2);
    scene.add(backWall);
    const featureWall = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.4, 0.14), marbleFloorMat);
    featureWall.position.set(0, 2.7, -12.92);
    scene.add(featureWall);
    const intSign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.3), new THREE.MeshBasicMaterial({ map: intSignTex }));
    intSign.position.set(0, 2.8, -12.82);
    scene.add(intSign);
    const topWallGlow = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.12, 0.1), warmGlowMat);
    topWallGlow.position.set(0, 4.92, -12.9);
    scene.add(topWallGlow);

    const slatGeo = new THREE.BoxGeometry(0.18, 5.2, 0.22);
    for (let i = 0; i < 10; i++) {
      const sL = new THREE.Mesh(slatGeo, walnutMat);
      sL.position.set(-5.2 - i * 0.34, 2.6, -12.9);
      scene.add(sL);
      const sR = new THREE.Mesh(slatGeo, walnutMat);
      sR.position.set(5.2 + i * 0.34, 2.6, -12.9);
      scene.add(sR);
    }

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(24, 0.4, 17), new THREE.MeshStandardMaterial({ color: 0xf4efe8, roughness: 0.85 }));
    ceiling.position.set(0, 5.8, -5.2);
    scene.add(ceiling);

    const ch1 = buildChandelier(brassMat, warmGlowMat);
    ch1.position.set(0, 5.6, -3.5);
    scene.add(ch1);
    const ch2 = buildChandelier(brassMat, warmGlowMat);
    ch2.position.set(0, 5.6, -8.5);
    scene.add(ch2);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.8, 17), new THREE.MeshStandardMaterial({ color: 0xede5d8, roughness: 0.78 }));
    rightWall.position.set(11.6, 2.9, -5.2);
    scene.add(rightWall);
    const buffetBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.95, 6.4), walnutMat);
    buffetBase.position.set(10.8, 0.475, -5.5);
    scene.add(buffetBase);
    for (let b = 0; b < 4; b++) {
      const chafer = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.32, 16), steelMat);
      chafer.position.set(10.8, 1.18, -7.7 + b * 1.45);
      scene.add(chafer);
    }

    const barkMat = new THREE.MeshStandardMaterial({ color: 0x6e523a, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x266334, roughness: 0.7 });
    const potMat = new THREE.MeshStandardMaterial({ color: 0xf7f2ea, roughness: 0.45 });
    [[-6.8, 6.9], [6.8, 6.9], [-9.8, 1.4], [-6.6, -11.9], [6.6, -11.9]].forEach(([tx, tz]) => {
      const palm = buildPalmTree(barkMat, leafMat, potMat);
      palm.position.set(tx, 0, tz);
      scene.add(palm);
    });

    // ALWAYS BUILD ALL 12 COLOR-CODED DINING TABLES ON FRAME 1!
    const tableHitProxies: THREE.Mesh[] = [];
    const tableRings = new Map<string, THREE.Mesh>();
    const frontChairs = new Map<string, THREE.Group>();
    const vaseMat = new THREE.MeshStandardMaterial({ color: 0xfcf9f4, roughness: 0.25 });
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xfff3d1, roughness: 0.65 });

    DEFAULT_TABLES.forEach((tbl) => {
      const zTheme = getZoneTheme(tbl.zone);
      const tGroup = new THREE.Group();
      tGroup.position.set(tbl.position.x, 0, tbl.position.z);

      const runnerMat = new THREE.MeshStandardMaterial({ color: zTheme.hex, roughness: 0.76 });
      const cushionMat = new THREE.MeshStandardMaterial({ color: zTheme.hex, roughness: 0.86 });

      const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.04, 16), steelMat);
      basePlate.position.y = 0.02;
      tGroup.add(basePlate);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.74, 10), walnutMat);
      stem.position.y = 0.39;
      tGroup.add(stem);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 1.62), walnutMat);
      top.position.y = 0.78;
      top.castShadow = true;
      top.receiveShadow = true;
      tGroup.add(top);

      // Rich silk zone-colored table runner across center
      const runner = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.025, 1.64), runnerMat);
      runner.position.y = 0.83;
      tGroup.add(runner);

      // Two warm brass plates on the table for realistic dining ambiance
      [-0.45, 0.45].forEach((px) => {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.02, 16), steelMat);
        plate.position.set(px, 0.835, 0.36);
        tGroup.add(plate);
      });

      // Center vase with flowers
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.22, 10), vaseMat);
      vase.position.set(0, 0.94, 0);
      tGroup.add(vase);
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), petalMat);
      bloom.position.set(0, 1.09, 0);
      tGroup.add(bloom);

      // Color-coded Table QR Stand
      const qrTex = createQrTentTexture(tbl.label, zTheme.hex, maxAniso);
      const qrStand = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.36, 0.045),
        [brassMat, brassMat, brassMat, brassMat, new THREE.MeshBasicMaterial({ map: qrTex }), brassMat]
      );
      qrStand.position.set(0.32, 1.02, 0.18);
      qrStand.rotation.y = -0.3;
      tGroup.add(qrStand);

      // Floating Table Number Badge (T-01 .. T-12) so every table is unmistakably visible!
      const badge = createTableBadgeSprite(tbl.label, zTheme.hex);
      badge.position.set(0, 1.78, 0);
      tGroup.add(badge);

      // 4 Chairs with rich zone-colored upholstery
      const chairConfigs: [number, number, number, boolean][] = [
        [0, 1.02, Math.PI, true],   // Front chair where guest sits!
        [0, -1.02, 0, false],
        [1.02, 0, -Math.PI / 2, false],
        [-1.02, 0, Math.PI / 2, false],
      ];
      chairConfigs.forEach(([cx, cz, ry, isFront]) => {
        const chair = new THREE.Group();
        chair.position.set(cx, 0, cz);
        chair.rotation.y = ry;
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.085, 0.5), cushionMat);
        seat.position.y = 0.45;
        chair.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.085), cushionMat);
        back.position.set(0, 0.74, -0.21);
        back.rotation.x = -0.08;
        chair.add(back);
        [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.45, 6), walnutMat);
          leg.position.set(lx, 0.225, lz);
          chair.add(leg);
        });
        tGroup.add(chair);
        if (isFront) frontChairs.set(tbl.id, chair);
      });

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.22, 1.38, 32),
        new THREE.MeshBasicMaterial({ color: zTheme.hex, transparent: true, opacity: 0.32, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      tGroup.add(ring);
      tableRings.set(tbl.id, ring);

      const proxy = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.9, 2.2), new THREE.MeshBasicMaterial({ visible: false }));
      proxy.position.set(0, 0.9, 0);
      proxy.layers.set(1);
      proxy.userData = { tableId: tbl.id };
      tGroup.add(proxy);
      tableHitProxies.push(proxy);

      scene.add(tGroup);
    });

    const guest = buildGuestAvatar();
    guest.group.position.set(0, 0, 10.6);
    guest.group.rotation.y = Math.PI;
    scene.add(guest.group);

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();

    const onClick = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(tableHitProxies, false);
      if (hits.length > 0) {
        const id = String(hits[0].object.userData.tableId || '');
        if (id) startTake('take2_table_orbit', id);
      }
    };
    renderer.domElement.addEventListener('pointerup', onClick);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) renderer.compile(scene, camera);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let walkPhase = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) frameId = window.setTimeout(poll, 8);
        else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 8);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      const mode = takeRef.current;
      const targetTable =
        DEFAULT_TABLES.find((t) => t.id === selectedTableRef.current) || DEFAULT_TABLES[1];

      // Automated walkthrough cycle
      let activeSubTake: 'exterior' | 'arrival' | 'sit_orbit' = 'exterior';
      if (mode === 'dual_auto') {
        timerRef.current = (timerRef.current + dt) % 13;
        activeSubTake = timerRef.current < 4.8 ? 'arrival' : 'sit_orbit';
      } else if (mode === 'take1_arrival') {
        activeSubTake = 'arrival';
        timerRef.current = Math.min(timerRef.current + dt, 4.8);
      } else if (mode === 'take2_table_orbit') {
        activeSubTake = 'sit_orbit';
      }

      // Guest Avatar Target (walks around front tables, pulls up to the chosen chair & SITS DOWN!)
      const seatZ = targetTable.position.z + 1.12;
      if (activeSubTake === 'exterior') {
        _guestGoal.set(0, 0, 10.6);
      } else if (activeSubTake === 'arrival') {
        _guestGoal.set(0, 0, 0.8);
      } else {
        const headingBehindFrontCenter =
          targetTable.position.z < -2.6 && Math.abs(targetTable.position.x) < 1.2;
        const needsAisleBypass =
          headingBehindFrontCenter &&
          guest.group.position.z > -2.8 &&
          guest.group.position.x < 1.95;
        if (needsAisleBypass) {
          _guestGoal.set(2.35, 0, -3.2);
        } else {
          _guestGoal.set(targetTable.position.x, 0, seatZ);
        }
      }

      const finalSeatDist = Math.hypot(
        guest.group.position.x - targetTable.position.x,
        guest.group.position.z - seatZ
      );
      const dist = guest.group.position.distanceTo(_guestGoal);
      const isSeated = activeSubTake === 'sit_orbit' && finalSeatDist < 0.16;

      if (dist > 0.08 && !isSeated) {
        const step = Math.min(dist, dt * 3.8);
        _tmpVec.subVectors(_guestGoal, guest.group.position).normalize();
        guest.group.position.addScaledVector(_tmpVec, step);
        const yaw = Math.atan2(_tmpVec.x, _tmpVec.z);
        guest.group.rotation.y = THREE.MathUtils.damp(guest.group.rotation.y, yaw, 7, dt);

        walkPhase += dt * 10.5;
        guest.bodyRoot.position.y = THREE.MathUtils.damp(guest.bodyRoot.position.y, 0, 8, dt);
        guest.leftLeg.hip.rotation.x = Math.sin(walkPhase) * 0.45;
        guest.rightLeg.hip.rotation.x = -Math.sin(walkPhase) * 0.45;
        guest.leftLeg.knee.rotation.x = Math.max(0, -Math.sin(walkPhase) * 0.35);
        guest.rightLeg.knee.rotation.x = Math.max(0, Math.sin(walkPhase) * 0.35);
        guest.rightArm.rotation.x = THREE.MathUtils.damp(guest.rightArm.rotation.x, -0.15, 7, dt);
        guest.leftArm.rotation.x = THREE.MathUtils.damp(guest.leftArm.rotation.x, 0.15, 7, dt);
      } else if (isSeated) {
        // Face forward toward the dining table & QR tent!
        guest.group.rotation.y = THREE.MathUtils.damp(guest.group.rotation.y, Math.PI, 6, dt);
        // Smoothly rest hips on top of chair cushion (seat top = 0.49m) and bend hips & knees 90°!
        guest.bodyRoot.position.y = THREE.MathUtils.damp(guest.bodyRoot.position.y, -0.19, 6, dt);
        guest.leftLeg.hip.rotation.x = THREE.MathUtils.damp(guest.leftLeg.hip.rotation.x, -1.48, 6, dt);
        guest.rightLeg.hip.rotation.x = THREE.MathUtils.damp(guest.rightLeg.hip.rotation.x, -1.48, 6, dt);
        guest.leftLeg.knee.rotation.x = THREE.MathUtils.damp(guest.leftLeg.knee.rotation.x, 1.48, 6, dt);
        guest.rightLeg.knee.rotation.x = THREE.MathUtils.damp(guest.rightLeg.knee.rotation.x, 1.48, 6, dt);
        // Raise right arm holding glowing phone toward the QR tent card on the table!
        guest.rightArm.rotation.x = THREE.MathUtils.damp(guest.rightArm.rotation.x, -1.18, 6, dt);
        guest.leftArm.rotation.x = THREE.MathUtils.damp(guest.leftArm.rotation.x, -0.65, 6, dt);
      } else {
        guest.bodyRoot.position.y = THREE.MathUtils.damp(guest.bodyRoot.position.y, 0, 8, dt);
        guest.leftLeg.hip.rotation.x = THREE.MathUtils.damp(guest.leftLeg.hip.rotation.x, 0, 8, dt);
        guest.rightLeg.hip.rotation.x = THREE.MathUtils.damp(guest.rightLeg.hip.rotation.x, 0, 8, dt);
        guest.leftLeg.knee.rotation.x = THREE.MathUtils.damp(guest.leftLeg.knee.rotation.x, 0, 8, dt);
        guest.rightLeg.knee.rotation.x = THREE.MathUtils.damp(guest.rightLeg.knee.rotation.x, 0, 8, dt);
        guest.rightArm.rotation.x = THREE.MathUtils.damp(guest.rightArm.rotation.x, 0, 8, dt);
        guest.leftArm.rotation.x = THREE.MathUtils.damp(guest.leftArm.rotation.x, 0, 8, dt);
      }

      // Gently slide the front chair back slightly as guest sits in it
      frontChairs.forEach((chair, id) => {
        const pullBack = id === targetTable.id && activeSubTake === 'sit_orbit';
        chair.position.z = THREE.MathUtils.damp(chair.position.z, pullBack ? 1.12 : 1.02, 5, dt);
      });

      const doorOpen = guest.group.position.z < 7.6 && guest.group.position.z > -1.0;
      doorLeft.position.x = THREE.MathUtils.damp(doorLeft.position.x, doorOpen ? -2.3 : -0.88, 5, dt);
      doorRight.position.x = THREE.MathUtils.damp(doorRight.position.x, doorOpen ? 2.3 : 0.88, 5, dt);

      // Highlight selected & occupied tables
      tableRings.forEach((ring, id) => {
        const mat = ring.material as THREE.MeshBasicMaterial;
        const isSel = id === selectedTableRef.current;
        const isOcc = activeIdsRef.current.includes(id);
        mat.opacity = isSel ? 0.92 : isOcc ? 0.65 : 0.25;
      });

      // Dual-Take 35mm Steadicam Choreography (with subtle organic camera breathing)
      if (!manualOverrideRef.current) {
        const breatheX = Math.sin(now * 0.0011) * 0.08;
        const breatheY = Math.cos(now * 0.0014) * 0.045;
        if (activeSubTake === 'exterior') {
          _camGoalPos.set(breatheX, 4.1 + breatheY, 16.5);
          _camGoalTarget.set(0, 2.2, -1.0);
        } else if (activeSubTake === 'arrival') {
          const p = Math.min(timerRef.current / 4.8, 1);
          _camGoalPos.set(Math.sin(p * Math.PI) * 1.15 + breatheX, 2.85 + (1 - p) * 0.8 + breatheY, 13.0 - p * 11.2);
          _camGoalTarget.set(0, 1.48, -5.8);
        } else {
          orbitAngleRef.current += dt * 0.28;
          const r = 3.65;
          _camGoalPos.set(
            targetTable.position.x + Math.cos(orbitAngleRef.current) * r + breatheX,
            1.95 + breatheY,
            targetTable.position.z + 0.4 + Math.sin(orbitAngleRef.current) * r
          );
          _camGoalTarget.set(targetTable.position.x, 0.95, targetTable.position.z + 0.35);
        }
        camera.position.lerp(_camGoalPos, 1 - Math.exp(-3.0 * dt));
        controls.target.lerp(_camGoalTarget, 1 - Math.exp(-3.4 * dt));
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerup', onClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      marbleTex.dispose();
      extSignTex.dispose();
      intSignTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className={`relative w-full ${compactHeightClass} rounded-2xl overflow-hidden bg-[#181412] border border-[#3B2C22]`}>
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {contextLost && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#181412] text-[#F8F5F0] p-6 text-center">
          <img
            src="/assets/aistudio/Grand_Hotel_Facade_at_Dusk_e02cbc88.png"
            alt="Crown Hotel"
            className="w-full max-w-sm rounded-xl mb-3"
            referrerPolicy="no-referrer"
          />
          <p className="font-display text-xl">3D Tour Paused</p>
        </div>
      )}

      {/* Compact Bottom Table Number & Order Control */}
      <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-xl bg-[#181412]/90 border border-[#C28A1C]/40 p-1.5 text-[#FAF5EB] shadow-lg">
        <select
          aria-label="Choose table in 3D"
          value={selectedTableId}
          onChange={(e) => startTake('take2_table_orbit', e.target.value)}
          className="rounded-lg bg-[#2C241E] text-[#FAF5EB] border border-[#524336] px-2.5 py-1.5 text-xs font-mono cursor-pointer"
        >
          {effectiveTables.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onOrderAtTable(selectedTableId)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFDF9] text-[#1A1410] font-bold px-3 py-1.5 text-xs hover:bg-[#EFE7DA] transition-colors whitespace-nowrap cursor-pointer"
        >
          <QrCode className="w-3.5 h-3.5 text-[#1B5E38]" />
          Order
        </button>
      </div>
    </div>
  );
};
