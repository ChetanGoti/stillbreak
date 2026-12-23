// ch: which part of the rig the trick owns. One trick per channel, so channels combine freely.
// dur: natural length, min: shortest believable version. The sim compresses a trick to fit the
// air that is left, so every one is back at neutral before the tyres touch.
export const TRICKS = {
  backflip: { ch: 'flip', dir: 1, dur: 1.05, min: 0.62, label: 'Backflip', auto: true },
  frontflip: { ch: 'flip', dir: -1, dur: 1.1, min: 0.66, label: 'Frontflip', auto: true },
  spinR: { ch: 'spin', dir: -1, dur: 0.95, min: 0.55, label: 'Spin', spin: true, auto: true },
  spinL: { ch: 'spin', dir: 1, dur: 0.95, min: 0.55, label: 'Spin', spin: true, auto: true },
  barspin: { ch: 'bars', dir: 1, dur: 0.62, min: 0.40, label: 'Barspin', pose: 'barspin' },
  tailwhip: { ch: 'whip', dir: 1, dur: 0.85, min: 0.58, label: 'Tailwhip', pose: 'whip' },
  tabletop: { ch: 'pose', dur: 0.95, min: 0.46, label: 'Tabletop', pose: 'table' },
  nofooter: { ch: 'pose', dur: 0.85, min: 0.42, label: 'No-footer', pose: 'nofoot' },
  cancan: { ch: 'pose', dur: 0.90, min: 0.46, label: 'Can-can', pose: 'cancan' },
  nohander: { ch: 'pose', dur: 0.85, min: 0.42, label: 'No-hander', pose: 'nohand' },
  onehander: { ch: 'pose', dur: 0.80, min: 0.38, label: 'One-hander', pose: 'onehand' },
  superman: { ch: 'pose', dur: 1.10, min: 0.62, label: 'Superman', pose: 'superman' },
  xup: { ch: 'pose', dur: 0.80, min: 0.40, label: 'X-up', pose: 'xup' },
};
