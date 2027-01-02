// The slow moving silk colours behind the sign-in form. Without a graphics card the page keeps the still colours from css/app.css.
import { reduced } from './util.js';

const PAINT = `precision highp float;uniform vec2 r;uniform float t;uniform vec2 m;
float n(vec2 p){return sin(p.x)*sin(p.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+1.7;a*=.5;}return s;}
void main(){vec2 u=gl_FragCoord.xy/r;vec2 p=u*vec2(r.x/r.y,1.)*1.15;
float q=fb(p+vec2(t*.16,-t*.1)+m*.25);float w=fb(p*1.3+q*2.1+vec2(-t*.12,t*.15));float f=fb(p+w*1.9);
vec3 o=mix(vec3(.42,.1,.1),vec3(.72,.24,.17),smoothstep(-.5,.15,f));
o=mix(o,vec3(.96,.74,.52),smoothstep(.0,.55,w+f*.4));
o=mix(o,vec3(.98,.93,.84),smoothstep(.32,.8,q+w*.5));gl_FragColor=vec4(o,1.);}`;

// Runs until the canvas leaves the page.
export function silk(c) {
  const g = c.getContext('webgl', { failIfMajorPerformanceCaveat: true });
  if (!g) return;
  const P = g.createProgram();
  for (const [kind, src] of [[g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'], [g.FRAGMENT_SHADER, PAINT]]) {
    const s = g.createShader(kind);
    g.shaderSource(s, src); g.compileShader(s); g.attachShader(P, s);
  }
  g.bindAttribLocation(P, 0, 'a');
  g.linkProgram(P);
  if (!g.getProgramParameter(P, g.LINK_STATUS)) return;
  g.useProgram(P);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  const [r, t, m] = ['r', 't', 'm'].map(n => g.getUniformLocation(P, n));
  const still = reduced();
  let mx = 0, my = 0, x = 0, y = 0;
  c.parentElement.addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; my = 1 - e.clientY / innerHeight * 2; });
  const draw = now => {
    if (!c.isConnected) { g.getExtension('WEBGL_lose_context')?.loseContext(); return; }
    const w = 960, h = Math.round(960 * innerHeight / innerWidth);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; g.viewport(0, 0, w, h); }
    x += (mx - x) * .05; y += (my - y) * .05;
    g.uniform2f(r, w, h); g.uniform1f(t, still ? 4 : now / 700 + 4); g.uniform2f(m, still ? 0 : x, still ? 0 : y);
    g.drawArrays(g.TRIANGLES, 0, 3);
    if (!still) requestAnimationFrame(draw);
  };
  if (still) addEventListener('resize', draw);
  requestAnimationFrame(draw);
}
