// Soft "3D animated film" materials: no outlines, wrapped light, warm shadow side, gentle rim light.
import * as THREE from 'three';
export function soft(color, { rim = 0.28, wrap = 0.35, map = null, side = THREE.FrontSide, gloss = 0, transparent = false, opacity = 1, vertexColors = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ color, map, side, transparent, opacity, vertexColors });
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: rim }; s.uniforms.uWrap = { value: wrap }; s.uniforms.uGloss = { value: gloss };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRim, uWrap, uGloss;')
      // wrapped diffuse: the light reaches a little around the form, so shapes read as soft volumes
      .replace('#include <lights_lambert_pars_fragment>', `varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float nl = dot( geometryNormal, directLight.direction ); float w = clamp( ( nl + uWrap ) / ( 1.0 + uWrap ), 0.0, 1.0 ); w = w * w * ( 3.0 - 2.0 * w );
  reflectedLight.directDiffuse += w * directLight.color * BRDF_Lambert( material.diffuseColor );
  vec3 h = normalize( directLight.direction + geometryViewDir ); reflectedLight.directSpecular += uGloss * pow( max( dot( geometryNormal, h ), 0.0 ), 40.0 ) * directLight.color * step( 0.0, nl ) * 0.12;
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert`)
      .replace('#include <opaque_fragment>', `outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + totalEmissiveRadiance;
  { float f = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 3.0 ); outgoingLight += uRim * f * ( diffuseColor.rgb * 0.6 + vec3( 0.32, 0.36, 0.42 ) ) * ( 0.55 + 0.45 * normal.y ); }
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'soft1';
  return m;
}
export const shade = (hex, k) => { const c = new THREE.Color(hex), h = {}; c.getHSL(h); c.setHSL(h.h, Math.min(1, h.s * (k < 1 ? 1.08 : 0.95)), Math.max(0, Math.min(1, h.l * k))); return '#' + c.getHexString(); };
