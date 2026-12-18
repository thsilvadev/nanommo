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
};
