/**
 * Town animals (cidades vivas §10). One entry per species: the Sketchfab model,
 * its size in metres and which source clips become our clip names.
 * Output clips (lowercase): idle, walk, run, fly, lie, sit, peck, scratch... —
 * the client (town-fauna.ts) plays them by gait and builds the missing ones
 * procedurally (see README).
 */
export const FAUNA = {
  chicken: {
    uid: '6e3b93c078114c52bfe4cfa08b9843eb', // "Chicken - rigged" by blujay, CC-BY 4.0
    size: { h: 0.42 },
    rotY: 180,
    clips: { idle: 'chicken-rig|idle', walk: 'chicken-rig|walking', peck: 'chicken-rig|pecking', sit: 'chicken-rig|sitting-idle' },
  },
  dog: {
    uid: '18d8fbe184c5448283762893b6ea9752', // "Stylized Low Poly German Shepherd" by DreamNoms, CC-BY 4.0
    size: { len: 1.25 },
    rotY: 0,
    clips: { idle: 'Idle1', walk: 'WalkCycle', run: 'RunCycle', lie: 'IdleLieDown', sit: 'IdleSit', scratch: 'SitScratchEar', twitch: 'IdleEarTwitch' },
  },
  cat: {
    uid: '783fcb78b55b4394a212c2b6392e1113', // "Tuxedo Cat Animated 2.0" by DreamNoms, CC-BY 4.0
    size: { h: 0.34 },
    rotY: 0,
    clips: { idle: 'IdleNorm', walk: 'WalkCycle', sit: 'IdleSit', swoosh: 'IdleTailSwoosh', sitdown: 'SitDown', standup: 'StandUp' },
  },
  macaw: {
    uid: '0bb61160866b4811bd79b6d11e3d8907', // "Scarlet Macaw" by Mateus Schwaab, CC-BY 4.0, recoloured blue
    size: { len: 0.8 },
    recolor: 'hyacinth', // Kwaiouá's are araras-azuis (spec §10.2)
    rotY: 0,
    clips: { idle: 'Armature|Iddle', preen: 'Armature|Iddle01', fly: 'Armature|Fly01' },
  },
  monkey: {
    uid: 'c0c8366b35894aafbcde2ee15759a480', // "Macaque Monkey – Toon Animated" by ToonWorks, CC BY-NC (commercial licence to buy: UNLICENSED_ASSETS_README.txt)
    size: { h: 0.5 },
    rotY: 0,
    clips: { idle: 'Idle', walk: 'Walk', run: 'Run', jump: 'Jump', sit: 'Sit', happy: 'Happy', eat: 'Eat' },
  },
};
