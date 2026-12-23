import * as THREE from 'three';

/** The shared palette of Port Aurelia. Vertex colour carries the tint, textures carry the wear. */
export function makeMats(T) {
  const S = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), nv = (x) => new THREE.Vector2(x, x);
  const rep = (t, s) => { const c = t.clone(); c.repeat.set(s, s); c.needsUpdate = true; return c; };
  const M = {
    plaster: S({ map: rep(T.plaster, 0.22), normalMap: rep(T.plasterN, 0.22), normalScale: nv(0.7), roughness: 0.92 }),
    stone: S({ map: rep(T.stone, 0.30), normalMap: rep(T.stoneN, 0.30), normalScale: nv(0.9), roughness: 0.86 }),
    ashlar: S({ map: rep(T.stone, 0.30), normalMap: rep(T.stoneN, 0.30), normalScale: nv(0.8), roughness: 0.80, envMapIntensity: 0.55 }),
    paving: S({ map: rep(T.paving, 0.26), normalMap: rep(T.pavingN, 0.26), normalScale: nv(1.0), roughness: 0.62 }),
    wet: S({ map: rep(T.paving, 0.26), normalMap: rep(T.pavingN, 0.26), normalScale: nv(0.9), roughness: 0.24, envMapIntensity: 1.25 }),
    roof: S({ map: rep(T.roof, 0.55), normalMap: rep(T.roofN, 0.55), normalScale: nv(1.1), roughness: 0.80 }),
    tile: S({ map: T.plaster, roughness: 0.62 }),
    wood: S({ map: rep(T.wood, 1.0), normalMap: rep(T.woodN, 1.0), normalScale: nv(0.6), roughness: 0.72 }),
    paint: S({ map: rep(T.metal, 0.7), roughness: 0.42, metalness: 0.15 }),
    iron: S({ map: rep(T.metal, 1.0), roughness: 0.55, metalness: 0.65 }),
    brass: S({ map: rep(T.metal, 1.0), roughness: 0.26, metalness: 1.0 }),
    chrome: S({ roughness: 0.14, metalness: 1.0 }),
    glass: S({ roughness: 0.05, metalness: 0.55, envMapIntensity: 1.4 }),
    pane: S({ roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.10, envMapIntensity: 1.3, depthWrite: false }),
    cloth: S({ normalMap: rep(T.clothN, 0.35), normalScale: nv(0.5), roughness: 0.9, side: THREE.DoubleSide }),
    leaf: S({ roughness: 0.75, side: THREE.DoubleSide }),
    bark: S({ map: T.wood, normalMap: T.woodN, normalScale: nv(1.2), roughness: 0.95 }),
    rubber: S({ roughness: 0.85 }),
    facade: S({ map: rep2(T.facade, 1 / 12, 1 / 13.2), emissiveMap: rep2(T.facadeE, 1 / 12, 1 / 13.2), emissive: '#ffffff', emissiveIntensity: 1.1, roughness: 0.9 }),
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(5.2, 5.2, 5.2) }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }),
    inner: lit(S({ map: rep(T.plaster, 0.4), roughness: 0.9, emissive: '#ffb873', emissiveIntensity: 2.1, envMapIntensity: 0.25 })),
    goods: lit(S({ roughness: 0.7, emissive: '#ffc58a', emissiveIntensity: 2.0, envMapIntensity: 0.3 })),
    hull: S({ map: rep(T.hull, 0.05), normalMap: rep(T.hullN, 0.05), roughness: 0.55, metalness: 0.2, side: THREE.DoubleSide }),
    corr: S({ map: rep(T.hull, 0.2), normalMap: rep(T.corrN, 0.33), normalScale: nv(1.0), roughness: 0.6, metalness: 0.2 }),
    clock: new THREE.MeshStandardMaterial({ map: T.clock, roughness: 0.6, emissive: '#ffffff', emissiveMap: T.clock, emissiveIntensity: 0.22, transparent: true }),
    clockLit: new THREE.MeshBasicMaterial({ map: T.clockLit, color: new THREE.Color(1.5, 1.4, 1.2), transparent: true }),
    terrain: S({ map: rep(T.plaster, 0.02), roughness: 1 }),
  };
  for (const k in M) M[k].name = k; for (const k of ['lamp', 'glow', 'pane', 'clockLit']) { M[k].userData.noCast = true; M[k].userData.noReceive = true; }
  M.leaf.userData.noReceive = false; return M;
}
// Lamplit interiors: the glow takes the colour of whatever it lands on.
function lit(m) { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance*=diffuseColor.rgb;'); }; m.customProgramCacheKey = () => 'lit'; return m; }
function rep2(t, a, b) { const c = t.clone(); c.repeat.set(a, b); c.needsUpdate = true; return c; }
