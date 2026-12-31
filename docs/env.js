// 森林環境光：img/env.webp 上半是顏色、下半是亮度級數，還原成高動態範圍，做成反射用的環境
import * as THREE from './vendor/three.module.min.js';

export function quad(frag, uniforms = {}, o = {}) {                         // 全螢幕畫一次的小工具，後製也用它
  const m = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: frag, ...o });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const q = new THREE.Mesh(g, m), c = new THREE.Camera(); q.frustumCulled = false;
  return { m, u: m.uniforms, draw(r, to = null) { r.setRenderTarget(to); r.render(q, c); } };
}
// 讀圖片。失敗會再試一次，還是不行就用灰色代替：畫面差一點，但遊戲照樣能玩
export const load = (url, o = {}) => new Promise(ok => {
  const L = new THREE.TextureLoader(), done = t => { Object.assign(t, o); t.needsUpdate = true; ok(t); };
  L.load(url, done, undefined, () => L.load(url + '?r', done, undefined, () => { const c = document.createElement('canvas'); c.width = c.height = 4; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 4, 4); done(new THREE.CanvasTexture(c)); }));
});

export async function makeEnv(renderer) {
  const src = await load('img/env.webp', { generateMipmaps: false, minFilter: THREE.LinearFilter });
  const rt = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  const q = quad(`uniform sampler2D t; varying vec2 vUv; void main() {
    float y = clamp(vUv.y, .002, .998); vec3 c = texture2D(t, vec2(vUv.x, .5 + y * .5)).rgb;
    gl_FragColor = vec4(mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)) * exp2(texture2D(t, vec2(vUv.x, y * .5)).g * 6.) / 1.6, 1.); }`, { t: { value: src } });
  const old = renderer.getRenderTarget(); q.draw(renderer, rt); renderer.setRenderTarget(old);
  rt.texture.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(rt.texture).texture; pm.dispose(); rt.dispose(); src.dispose(); q.m.dispose();
  return env;
}
