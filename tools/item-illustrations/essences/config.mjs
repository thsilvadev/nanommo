/**
 * The 29 essences: `drop` = [light, main, deep] colours of the liquid, `view` = how the monster's face is framed
 * (see renderFace in page.js: x/y/z where to look inside the body's box, span how much of it fits, yaw, pitch, pan),
 * `bright` = lift for dark models, which would be a blot at the bag's size.
 * The key is the monster's manifest key; the item is `essence_<key>`.
 */
export const ESSENCES = {
  slime: { drop: ['#ff9be6', '#c92c9f', '#560b4a'], view: { x: 0.5, y: 0.46, span: 1.05, yaw: -10 }, bright: 1.15 },
  fieldbat: { drop: ['#c9a6ff', '#7a45c9', '#2f1463'], view: { y: 0.82, z: 0.75, span: 0.3, yaw: -8 }, bright: 1.6 },
  mutantbee: { drop: ['#fff2a0', '#f2b90c', '#8a5200'], view: { x: 0.46, y: 0.44, z: 0.85, span: 0.33, yaw: -20, pan: [0.02, -0.04] } },
  thornsprout: { drop: ['#ffe2d2', '#f38c68', '#8c2f1c'], view: { x: 0.55, y: 0.85, span: 0.46, yaw: -30 } },
  mudcrawler: { drop: ['#d9b583', '#8f6233', '#40250d'], view: { x: 0.52, y: 0.5, z: 0.9, span: 0.42, yaw: -15 }, bright: 1.3 },
  direwolf: { drop: ['#e4f1ff', '#7fa9dc', '#2b4d80'], view: { x: 0.52, y: 0.74, z: 0.95, span: 0.3, yaw: -20, pan: [-0.01, -0.02] } },
  gravelhorn: { drop: ['#f5e7c4', '#bfa069', '#5e4520'], view: { x: 0.5, y: 0.52, z: 0.95, span: 0.27, yaw: -25, pan: [-0.02, 0.03] } },
  mudflatcrocodile: { drop: ['#a8f0cf', '#2f9d78', '#0b4a3a'], view: { x: 0.5, y: 0.55, z: 0.95, span: 0.25, yaw: -35, pan: [-0.03, 0] } },
  sandscorpion: { drop: ['#ffdf9e', '#e08a1e', '#7a3b05'], view: { y: 0.3, z: 0.7, span: 0.45, yaw: 0 }, bright: 1.7 },
  ridgebreaker: { drop: ['#ffffff', '#a9c3dc', '#3d5670'], view: { y: 0.84, z: 0.7, span: 0.42, yaw: 0, pitch: 0 }, bright: 1.15 },
  saltfangcrab: { drop: ['#ffc0a8', '#ef4b34', '#7d130c'], view: { x: 0.5, y: 0.48, z: 0.9, span: 0.48, yaw: -10 }, bright: 1.3 },
  needlebackstalker: { drop: ['#a9fff4', '#12b5a8', '#045450'], view: { x: 0.5, y: 0.78, z: 0.95, span: 0.28, yaw: -20, pan: [-0.02, 0.03] }, bright: 1.3 },
  giantspider: { drop: ['#c79aa8', '#6e2f45', '#260a16'], view: { y: 0.5, z: 0.65, span: 0.3, yaw: -10 }, bright: 1.8 },
  venomviper: { drop: ['#e8ff70', '#9adf0f', '#3b6a00'], view: { x: 0.45, y: 0.9, z: 0.75, span: 0.36, yaw: -15, pan: [-0.11, 0] }, bright: 1.5 },
  bandit: { drop: ['#ff9a9a', '#b8202c', '#4d060d'], view: {} },
  giantmosquito: { drop: ['#ff9cc0', '#d01f62', '#5e0529'], view: { x: 0.5, y: 0.82, z: 0.8, span: 0.24, yaw: -10 } },
  rootboundbrute: { drop: ['#e6c39a', '#a8632d', '#4c2609'], view: { y: 0.92, z: 0.6, span: 0.26, yaw: -15 }, bright: 1.2 },
  unicorn: { drop: ['#fbe3ff', '#c48ce0', '#58308a'], view: { x: 0.5, y: 0.7, z: 0.95, span: 0.38, yaw: -35, pan: [-0.07, 0.06] } },
  kwaiouaranger: { drop: ['#f6ffe0', '#a3bb7c', '#3d4d25'], view: { y: 0.895, span: 0.18, yaw: -5, pitch: -18 }, bright: 1.25 },
  giantmantis: { drop: ['#b8ffb0', '#35c94a', '#0b5a20'], view: { y: 0.5, z: 0.8, span: 0.21, yaw: -15, pan: [0.02, 0.05] }, bright: 1.25 },
  flamingtreant: { drop: ['#ffe27a', '#ff6a14', '#8e1c00'], view: { y: 0.78, z: 0.8, span: 0.2, yaw: 0, pitch: -5, pan: [-0.01, -0.02] }, bright: 1.4 },
  moonleafarcanist: { drop: ['#bcc6ff', '#4a5ce6', '#161f73'], view: { x: 0.5, y: 0.89, z: 0.62, span: 0.22, yaw: -20, pan: [0.03, -0.01] } },
  arcanewisp: { drop: ['#bff4ff', '#23b4f0', '#07457d'], view: { x: 0.5, y: 0.76, z: 0.95, span: 0.34, yaw: -30, pan: [-0.02, 0] }, bright: 1.2 },
  sacredforestguardian: { drop: ['#fff7b8', '#c9c22b', '#5d6207'], view: { span: 0.36, yaw: -25, pan: [0.22, -0.02] } },
  aramaianwarden: { drop: ['#b9e6f0', '#3b8fb0', '#123f55'], view: { y: 0.78, span: 0.72, yaw: -40 }, bright: 1.15 },
  ruinsguardian: { drop: ['#fff0c2', '#e8a83a', '#6b3a08'], view: { y: 0.8, span: 0.72, yaw: 0 }, bright: 1.25 },
  boneknight: { drop: ['#ffffff', '#cfc6ae', '#6a604a'], view: { span: 0.27, yaw: 62, pan: [0.13, 0.345] }, bright: 1.6 },
  brokensentinel: { drop: ['#f3b0ff', '#a83bd0', '#430a5e'], view: { y: 0.9, span: 0.26, yaw: 0 } },
  wraith: { drop: ['#9cc6da', '#3f6076', '#0f1c29'], view: { y: 0.86, span: 0.4, yaw: 15 } },
};
