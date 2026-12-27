// Єдиний матеріал світу. Світло рахує один шейдер: холодне небо, місяць, до трьох
// ліхтарів, туман над водою, товща під водою та сяйво ліхтаря в повітрі.
// Піксельний вигляд є тим самим шейдером із малою палітрою й сіткою Баєра.
import * as THREE from 'three'
import type { Palette } from '../theme.ts'
import { RIPPLES, SEA, SWELL, WAVES, glsl, omega } from '../tide.ts'

export const LAMPS = 3
const PAL = 32
const WAVE = `float wave(vec2 p){ return uWave*(${glsl(WAVES, (w) => `${w.amp}*sin(${w.arg})`)}); }`
/** Рух, який рахує сама відеокарта: шейдер один, що ворушити, каже uMove. */
export const MOVE = { none: 0, weed: 1, pine: 2, fish: 3, idea: 4, smoke: 5 } as const

const COMMON = /* glsl */ `
precision highp float;
uniform vec3 uSkyA, uSkyB, uAmbUp, uAmbDn, uMoonDir, uDisc, uMoon, uFog, uShal, uDeep, uWarm;
uniform vec4 uLamp[${LAMPS}];      // xyz і дальність
uniform vec3 uLampC[${LAMPS}];
uniform float uLampH[${LAMPS}];    // чи світиться повітря довкола: 0 для світла без видимого вогню
uniform float uFogD, uCut, uTime, uWave, uPixel, uHaze, uNight, uVeil;
uniform vec3 uPal[${PAL}];
uniform int uPalN;

float hash(vec3 p){ p = fract(p*vec3(.1031,.11369,.13787)); p += dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }
float noise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
${WAVE}
// Поверхня є лінзою: під гребенем промені сходяться, під западиною розходяться. Яскравість обернена до того,
// наскільки розтягнуто пляму: 1/|det(1+q·H)|, де H є кривиною хвиль над точкою, а q росте з глибиною.
float focus(vec3 v){
  float q = uWave*min(-v.y,3.2)*.62, a=0., b=0., c=0., s; vec2 p = v.xz-vec2(.34,.16)*v.y;
  ${glsl([...WAVES, ...RIPPLES], (w) => `s=${w.amp}*sin(${w.arg}); a-=${w.kx}*${w.kx}*s; b-=${w.kx}*${w.kz}*s; c-=${w.kz}*${w.kz}*s;`, '\n  ')}
  return 1./max(.2,abs((1.+q*a)*(1.+q*c)-q*q*b*b));
}
vec3 waterAt(float y){ return mix(uShal, uDeep, 1.-exp(y*.42)); }

// Скільки світла ліхтаря розсіяно між оком і точкою: туман світиться довкола вогню
vec3 haze(vec3 eye, vec3 p){
  vec3 r = p-eye; float d = length(r); r /= d; vec3 sum = vec3(0.);
  for(int i=0;i<${LAMPS};i++){
    vec3 q = eye-uLamp[i].xyz; float b = dot(r,q); float s = 1./sqrt(max(.004, dot(q,q)-b*b));
    float g = s*(atan((d+b)*s)-atan(b*s)); // хвіст гасимо, інакше туман забарвлює весь екран
    sum += uLampC[i]*uLampH[i]*g*g/(g+1.9);
  }
  return sum*uHaze*mix(1.,.42,uPixel);
}
// Плями замість плавних переходів, межа плями рвана, як мазок
vec3 paint(vec3 c, vec3 p, float n){
  float l = lum(c); if(l<1e-4) return c;
  float g = pow(l,.4545); float k = noise(p*vec3(3.,6.,3.))*.3+noise(p*13.)*.12+.29;
  float q = (floor(g*n+k))/n; return c*mix(1., pow(max(q,.02),2.2)/l, .62);
}
vec3 toS(vec3 c){ return mix(12.92*c, 1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055, step(.0031308,c)); }
float bayer(vec2 p){ ivec2 q = ivec2(p)&3; int x=q.x^q.y; int v=((x&1)<<3)|((q.y&1)<<2)|((x&2))|((q.y&2)>>1); return float(v)/16.-.47; }
vec4 finish(vec3 c){
  c = mix(c, uFog*.8, uVeil);
  c = c/(1.+max(0.,lum(c)-.55)*.6);
  vec3 s = clamp(toS(c),0.,1.);
  if(uPixel>.5){
    s = clamp((s-.5*lum(s)-.04)*1.36+.5*lum(s),0.,1.); // більше контрасту, бо кольорів лише тридцять
    s += bayer(gl_FragCoord.xy)*.034;
    float best=9.; vec3 r=s;
    for(int i=0;i<uPalN;i++){ vec3 d=(s-uPal[i])*vec3(.9,1.15,.8); float e=dot(d,d); if(e<best){best=e;r=uPal[i];} }
    s=r;
  }
  return vec4(s,1.);
}
// Повітря або вода між оком і предметом
vec3 medium(vec3 col, vec3 eye, vec3 p){
  float d = distance(eye,p);
  if(p.y < wave(p.xz)){
    float inside = max(0., min(d, (uCut-p.z)*d/max(.001,abs(eye.z-p.z))));
    if(eye.z < uCut) inside = d;
    vec3 w = waterAt(p.y);
    col = mix(col*mix(vec3(1.),vec3(.55,.86,.92),min(1.,-p.y*.35+.25)), w, 1.-exp(-inside*.13+p.y*.05));
  } else {
    float f = 1.-exp(-max(0.,d-9.)*uFogD*(.45+.55*exp(-max(0.,p.y)*.22)));
    col = mix(col, uFog, f);
  }
  return col + haze(eye,p);
}`

const VERT = /* glsl */ `
attribute vec3 color; attribute vec2 aux;
varying vec3 vP, vC; varying vec2 vX; varying float vK;
uniform vec4 uSwim; // амплітуда, фаза, довжина хвилі, початок
uniform float uTime; uniform int uMove;
void main(){
  vec3 q = position; vK = 1.;
  #ifdef SWIM
    float s = (q.x-uSwim.w); q.z += uSwim.x*sin(s*uSwim.z-uSwim.y)*(.25+.55*max(0.,s));
  #endif
  vec4 w = vec4(q,1.);
  vC = color;
  #ifdef USE_INSTANCING
    float size = length(instanceMatrix[1].xyz);
    if(uMove==${MOVE.fish}){ // хвиля біжить тілом від голови до хвоста й дужчає; розмах хвоста п'ята частина довжини
      float f = (q.x+.11)/.24; w.z += .024*(.12+.88*f*f)*sin(5.6*f-uTime*5.2+size*40.);
    }
    w = instanceMatrix*w;
    vec2 p = instanceMatrix[3].xz; float h = max(0.,q.y)*size;
    if(uMove==${MOVE.weed}){ // довга хвиля з моря, верхівка запізнюється за коренем
      float a = ${glsl([SWELL], (w) => w.arg)}-h*.55, b = ${glsl([WAVES[0]], (w) => w.arg)}-h*.9;
      w.x += h*h*.05*(sin(a)+.3*sin(b)+.35); w.z += h*h*.02*sin(a+1.3);
    }
    if(uMove==${MOVE.pine}){ // вітер находить поривами, дерево хитається у своєму ритмі й ледь хилиться за ним
      float g = .55+.45*sin(uTime*.23+p.x*.12); w.x += h*h*.0042*g*(.7+sin(uTime*1.45+p.x*.7+p.y*.5)); w.z += h*h*.0016*g*sin(uTime*1.1+p.x);
    }
    if(uMove==${MOVE.idea}) w.y += .016*sin(uTime*${omega(WAVES[0]).toFixed(3)}+dot(instanceMatrix[3].xyz,vec3(5.,3.,4.)));
    #ifdef USE_INSTANCING_COLOR
      if(uMove==${MOVE.smoke}) vK = instanceColor.x; else vC *= instanceColor; // дим несе в кольорі свою густину
    #endif
  #endif
  w = modelMatrix*w; vP = w.xyz; vX = aux;
  gl_Position = projectionMatrix*viewMatrix*w;
}`

const FRAG = COMMON + /* glsl */ `
varying vec3 vP, vC; varying vec2 vX; varying float vK;
uniform vec3 uGlow; // ліхтар, вікно, маяк
uniform vec4 uMul;  // приглушення кольору та власне світіння
void main(){
  vec3 n = normalize(cross(dFdx(vP),dFdy(vP)));
  vec3 eye = cameraPosition; float ao = vX.x;
  float under = step(vP.y, wave(vP.xz));
  float sink = mix(1., exp(min(0.,vP.y)*.35), under);
  vec3 amb = mix(uAmbDn,uAmbUp,n.y*.5+.5)*(ao*ao)*mix(1.,.8,under);
  float lens = under>.5 ? mix(1.,focus(vP),1.9*exp(vP.y*.22)*min(1.,-vP.y*2.)) : 1.;
  vec3 L = amb + uMoon*max(0.,dot(n,uMoonDir)*.92+.08)*sink*mix(ao,1.,.4)*max(.25,lens);
  for(int i=0;i<${LAMPS};i++){
    vec3 d = uLamp[i].xyz-vP; float r = length(d);
    float a = 1./(1.+pow(r/uLamp[i].w,2.)*3.2); a *= smoothstep(1.,0.,r/(uLamp[i].w*5.));
    L += uLampC[i]*a*max(0.,dot(n,d/max(r,.001))*.85+.15)*mix(ao,1.,.25);
  }
  float grain = noise(vP*vec3(3.,14.,3.)+7.)*.16+.92;
  vec3 col = paint(vC*L*grain, vP, 7.)*uMul.rgb;
  int k = int(vX.y+.5);
  if(k==1) col = uWarm*(.35+uGlow.x*2.2);
  if(k==2) col = mix(vC*L, uWarm*1.15, uGlow.y);
  if(k==3) col = mix(vC*L, uWarm*1.6, uGlow.z);
  col += vC*uMul.a;
  // мокра й тепла смужка при самій воді
  float line = vP.y-wave(vP.xz);
  if(line>0.&&line<.07) col *= .62;
  gl_FragColor = finish(medium(col,eye,vP)); gl_FragColor.a = vK;
}`

const WATER_VERT = /* glsl */ `
varying vec3 vP;
uniform float uTime, uWave;
${WAVE}
void main(){ vec4 w = modelMatrix*vec4(position,1.); w.y += wave(w.xz)*(1.-smoothstep(12.,30.,-w.z)); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`

const WATER_FRAG = COMMON + /* glsl */ `
varying vec3 vP;
void main(){
  vec3 n = normalize(cross(dFdx(vP),dFdy(vP)));
  vec3 eye = cameraPosition; vec3 v = normalize(eye-vP); float dist = distance(eye,vP);
  if(!gl_FrontFacing && eye.y<.1){ // дивимось знизу: світла пляма неба
    float s = pow(max(0.,-v.y),1.5); vec3 c = mix(waterAt(-1.),uShal*2.2+uMoon*.25,s);
    gl_FragColor = finish(mix(paint(c,vP*1.4,6.),waterAt(-.25),1.-exp(-dist*dist*.012))+haze(eye,vP)); return; }
  vec3 m = normalize(mix(vec3(0,1,0),n,exp(-dist*.02)*.9+.1));
  float f = pow(1.-max(0.,dot(m,v)),3.);
  vec3 R = reflect(-v,m);
  vec3 col = mix(uShal*.62, mix(uSkyB,uSkyA,clamp(R.y*1.8,0.,1.))*.9, .18+.72*f);
  col += uMoon*pow(max(0.,dot(R,uMoonDir)),90.)*2.4;
  for(int i=0;i<${LAMPS};i++){
    if(uLamp[i].y<0.) continue;
    vec3 d = uLamp[i].xyz-vP; float r = length(d); d/=r;
    float k = mix(.34,1.,clamp(R.y*1.4,0.,1.)); vec3 h = normalize(vec3(R.x,max(R.y,.02)*k,R.z)); vec3 g = normalize(vec3(d.x,d.y*k,d.z)); // відблиск витягнуто до ока
    col += uLampC[i]*(pow(max(0.,dot(h,g)),110.)*.85/(1.+r*.16)+.05*max(0.,d.y)/(1.+r*r*.25));
  }
  col = paint(col, vec3(vP.x*.55,dist*.02,vP.z*1.3), 9.);
  float edge = uCut-vP.z; if(edge<.05) col += uShal*.8+uMoon*.10;
  gl_FragColor = finish(medium(col,eye,vec3(vP.x,wave(vP.xz)+.02,vP.z)));
}`

const BACK_VERT = /* glsl */ `varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`
const SKY_FRAG = COMMON + /* glsl */ `
varying vec3 vP;
float oct(vec2 p){ p=abs(p); return max(max(p.x,p.y),(p.x+p.y)*.7071); }
void main(){
  vec3 eye=cameraPosition; vec3 r=normalize(vP-eye); float h=r.y;
  float n = noise(vec3(r.x*7.,r.y*22.,3.))*.055+noise(vec3(r.x*23.,r.y*60.,9.))*.02;
  float t = clamp((h+n)/.62,0.,1.); t = mix(t,floor(t*8.)/8.,.75);
  vec3 col = mix(mix(uFog,uSkyB,smoothstep(0.,.18,t)),uSkyA,smoothstep(.08,1.,t));
  // кутасті хмари смугами
  float x = r.x+uTime*.003; // хмари пливуть поволі
  float c = noise(vec3(x*4.+1.3,r.y*15.,1.))*.65+noise(vec3(x*11.,r.y*34.,5.))*.35;
  float cl = step(.60,c)*smoothstep(.03,.12,h)*smoothstep(.55,.25,h); col = mix(col, mix(uFog,uSkyB,.35)*1.12, cl*.55);
  // зорі ромбами
  vec2 g=vec2(atan(r.x,-r.z),r.y)*34.; vec2 id=floor(g); float s=hash(vec3(id,4.));
  vec2 o=fract(g)-.5-(vec2(hash(vec3(id,7.)),hash(vec3(id,9.)))-.5)*.6; float star=step(abs(o.x)+abs(o.y),.035+.05*fract(s*77.));
  col += uMoon*star*step(.80,s)*smoothstep(.10,.4,h)*uNight*(1.-cl)*1.3;
  // місяць восьмикутний, з відкушеним краєм
  vec3 md=uDisc; vec3 mx=normalize(cross(vec3(0,1,0),md)); vec3 my=cross(md,mx); vec2 mp=vec2(dot(r,mx),dot(r,my));
  if(dot(r,md)>0.){ float m=step(oct(mp),.043)*step(.036,oct(mp-vec2(.026,.016)));
    col=mix(col,uMoon*1.9+.12,m*(1.-cl*.7)); col+=uMoon*.10*step(oct(mp),.105)+uMoon*.05*step(oct(mp),.19); }
  gl_FragColor = finish(col+haze(eye,eye+r*40.));
}`
const DEEP_FRAG = COMMON + /* glsl */ `
varying vec3 vP;
void main(){
  float y=vP.y; float n=noise(vec3(vP.x*.35,y*.9,2.))*1.1; float b=y+n-.5; b=mix(b,floor(b*1.4)/1.4,.7);
  vec3 col=waterAt(b);
  // промені світла, зрізані сходинками: нахил хвилі над ними гойдає їх, і що глибше, то ширше; кожен дихає на своєму місці й не зникає
  vec2 p=vec2(vP.x+y*.42,0.); float tip=${glsl([SWELL, ...WAVES.slice(0, 2)], (w) => `${w.amp}*sin(${w.arg})`)};
  float a=p.x+y*.05*tip; float s=noise(vec3(a*.55,0.,.4*sin(uTime*.09)))*.7+noise(vec3(a*1.7,1.,.4*sin(uTime*.14)))*.3+.018*tip; s=smoothstep(.56,.62,s)*exp(y*.30);
  col+=(uShal*.55+uMoon*.05)*s;
  gl_FragColor=finish(col+haze(cameraPosition,vP));
}`

export type Uniforms = Record<string, THREE.IUniform>

export class Shade {
  readonly u: Uniforms
  private made: THREE.ShaderMaterial[] = []

  constructor() {
    const c = () => ({ value: new THREE.Color() })
    this.u = {
      uSkyA: c(), uSkyB: c(), uAmbUp: c(), uAmbDn: c(), uMoon: c(), uFog: c(), uShal: c(), uDeep: c(), uWarm: c(),
      uMoonDir: { value: new THREE.Vector3(-0.45, 0.62, 0.35).normalize() },
      uDisc: { value: new THREE.Vector3(0, 0.3, -1).normalize() },
      uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 1)) },
      uLampC: { value: Array.from({ length: LAMPS }, () => new THREE.Color(0)) },
      uLampH: { value: new Float32Array(LAMPS).fill(1) },
      uFogD: { value: 0.045 }, uCut: { value: 2.2 }, uTime: { value: 0 }, uWave: { value: SEA }, uPixel: { value: 0 }, uHaze: { value: 0.017 }, uNight: { value: 1 }, uVeil: { value: 0 },
      uPal: { value: Array.from({ length: PAL }, () => new THREE.Vector3()) }, uPalN: { value: PAL },
      uGlow: { value: new THREE.Vector3(1, 1, 1) },
    }
  }

  private make(vertexShader: string, fragmentShader: string, extra: Uniforms = {}, opt: THREE.ShaderMaterialParameters = {}) {
    const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...this.u, ...extra }, ...opt })
    this.made.push(m)
    return m
  }

  /** Матеріал предметів. mul приглушує колір, його четверта частка додає власне світіння. */
  solid(o: { swim?: THREE.IUniform; double?: boolean; move?: keyof typeof MOVE } = {}) {
    const m = this.make(VERT, FRAG, { uMove: { value: MOVE[o.move ?? 'none'] }, uMul: { value: new THREE.Vector4(1, 1, 1, 0) }, uSwim: o.swim ?? { value: new THREE.Vector4() } }, { side: o.double ? THREE.DoubleSide : THREE.FrontSide, ...(o.move === 'smoke' ? { transparent: true, depthWrite: false } : {}) })
    if (o.swim) m.defines = { SWIM: 1 }
    return m
  }
  water() { return this.make(WATER_VERT, WATER_FRAG, {}, { side: THREE.DoubleSide }) }
  sky() { return this.make(BACK_VERT, SKY_FRAG, {}, { depthWrite: false }) }
  deep() { return this.make(BACK_VERT, DEEP_FRAG) }

  apply(p: Palette) {
    const s = (k: string, v: string, m = 1) => (this.u[k].value as THREE.Color).set(v).multiplyScalar(m)
    s('uSkyA', p.skyTop); s('uSkyB', p.skyLow); s('uFog', p.fog); s('uShal', p.shallow); s('uDeep', p.deep); s('uWarm', p.lamp)
    s('uMoon', p.moon, p.moonPower); s('uAmbUp', p.ambientUp, p.ambient); s('uAmbDn', p.ambientDown, p.ambient)
    this.u.uFogD.value = p.fogDensity
    this.u.uNight.value = p.night
    const pal = this.u.uPal.value as THREE.Vector3[]
    const c = new THREE.Color()
    p.pixels.slice(0, PAL).forEach((h, i) => { c.set(h).convertLinearToSRGB(); pal[i].set(c.r, c.g, c.b) })
    this.u.uPalN.value = Math.min(PAL, p.pixels.length)
  }

  dispose() { this.made.forEach((m) => m.dispose()); this.made = [] }
}
