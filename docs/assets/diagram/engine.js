// WebGL2 line-art renderer: geometry pass, light + ink pass (cached), composite.
const GL_HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
const SHADERS = {
  geoV: GL_HEAD + `
layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm; layout(location=2) in vec2 uv; layout(location=3) in vec3 off;
layout(location=4) in vec4 ids; layout(location=5) in vec4 look;
uniform mat4 VP; uniform vec4 A[24];
out vec3 vN; out vec2 vUV; flat out vec4 vI; flat out vec4 vL;
void main(){ int a=int(ids.x), b=int(ids.y); vec3 p = pos + off*A[a].w + mix(A[a].xyz, A[b].xyz, ids.z); vN=nrm; vUV=uv; vI=ids; vL=look; gl_Position = VP*vec4(p,1.); }`,
  geoF: GL_HEAD + `
in vec3 vN; in vec2 vUV; flat in vec4 vI; flat in vec4 vL; uniform sampler2D atlas; uniform vec3 eyeDir;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
void main(){
  float ink = (vL.x==5.||vL.x==8.) ? texture(atlas,vUV).r : 0.;
  vec3 n = normalize(vN); if(!gl_FrontFacing) n=-n;
  float u = (vL.x==5.||vL.x==8.) ? 0. : vUV.x/64., v = vUV.y;
  float q = floor(clamp(u,0.,.9999)*65535.);
  o0 = vec4(n*.5+.5, ink);
  o1 = vec4(floor(vI.w/256.)/255., mod(vI.w,256.)/255., (vI.x+1.)/255., vL.x/255.);
  o2 = vec4(floor(q/256.)/255., mod(q,256.)/255., v, (floor(vL.y*15.+.5)*16.+floor(vL.z*15.+.5))/255.);
}`,
  depthF: GL_HEAD + `void main(){}`,
  quadV: GL_HEAD + `out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`,
  common: `
uniform sampler2D g0,g1,g2,gd; uniform mat4 iVP; uniform vec2 px; uniform vec3 eye; uniform float near, far;
float lwt(vec4 c){ return float(int(c.a*255.+.5)&15)/15.; }
float lin(vec2 p){ float d=texture(gd,p).r; return near*far/(far-d*(far-near)); }
vec3 world(vec2 p){ vec4 w=iVP*vec4(vec3(p,texture(gd,p).r)*2.-1.,1.); return w.xyz/w.w; }
`,
  // Ambient occlusion at half size
  aoF: `in vec2 uv; out vec4 o; uniform mat4 VP; uniform float focal;
void main(){
  if(texture(gd,uv).r>=1.){ o=vec4(1.); return; }
  vec3 p=world(uv), n=normalize(texture(g0,uv).xyz*2.-1.); float z=lin(uv), occ=0.;
  float ph=fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))*6.2832;
  for(int i=0;i<14;i++){ float k=(float(i)+.5)/14., a=ph+float(i)*2.39996; vec2 d=vec2(cos(a),sin(a))*k*k*1.1*focal/z;
    vec2 q=uv+d*vec2(px.x/px.y,1.); vec3 v=world(q)-p; float l=length(v)+1e-4; occ+=max(0.,dot(v/l,n)-.12)*smoothstep(1.5,.2,l); }
  o=vec4(clamp(1.-occ/14.*2.3,0.,1.));
}`,
  inkF: `in vec2 uv; out vec4 o; uniform sampler2D ao; uniform highp sampler2DShadow sm; uniform mat4 LVP; uniform vec3 L; uniform float lineR; uniform vec2 apx;
int id(vec4 c){ return int(c.r*255.+.5)*256+int(c.g*255.+.5); }
float shadow(vec3 p, vec3 n){ vec4 q=LVP*vec4(p+n*.06,1.); vec3 s=q.xyz/q.w*.5+.5; float t=0.; float ph=fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))*6.28;
  for(int i=0;i<8;i++){ float a=ph+float(i)*2.4; t+=texture(sm,vec3(s.xy+vec2(cos(a),sin(a))*sqrt((float(i)+.5)/8.)*.0022,s.z-.0012)); } return t/8.; }
void main(){
  vec4 c1=texture(g1,uv); vec4 c0=texture(g0,uv); vec4 c2=texture(g2,uv); int ic=id(c1); float zc=lin(uv); vec3 nc=c0.xyz*2.-1.; int mc=int(c1.a*255.+.5);
  float edge=0.; float lw=lwt(c2);
  vec2 D[4]=vec2[4](vec2(1.,0.),vec2(0.,1.),vec2(.7,.7),vec2(.7,-.7));
  for(int k=0;k<4;k++){ vec2 d=D[k]*px*lineR; vec2 pa=uv+d,pb=uv-d; vec4 a1=texture(g1,pa),b1=texture(g1,pb); float za=lin(pa),zb=lin(pb);
    float lap=abs(za+zb-2.*zc); bool ob=id(a1)!=ic||id(b1)!=ic; float s=0.;
    if(ob) s = lap>.25 ? .95 : .42; else if(lap>.12) s=.62;
    else if(mc!=1&&mc!=2){ vec3 na=texture(g0,pa).xyz*2.-1., nb=texture(g0,pb).xyz*2.-1.; float t=min(dot(nc,na),dot(nc,nb)); s=smoothstep(.93,.75,t)*.3; }
    float w=max(lw,max(lwt(texture(g2,pa)),lwt(texture(g2,pb))));
    edge+=s*mix(.35,1.,w); }
  edge=min(1.,edge*.36);
  float sil=0.; for(int k=0;k<4;k++){ vec2 d=D[k]*px*lineR*1.9; if(max(abs(lin(uv+d)-zc),abs(lin(uv-d)-zc))>1.3) sil+=.25; }
  edge=max(edge,min(1.,sil*1.25));
  float lit=0., occ=1.;
  if(ic>0){ vec3 p=world(uv); occ=0.; float ws=0.; for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){ vec2 q=uv+(vec2(x,y)-.5)*apx; float w=exp(-abs(lin(q)-zc)*6.); occ+=texture(ao,q).r*w; ws+=w; } occ=ws>0.?occ/ws:1.;
    float nl=dot(nc,L); lit=smoothstep(-.35,.95,nl)*mix(.62,1.,nl>0.?shadow(p,nc):0.); }
  o=vec4(edge,lit,occ,1.);
}`,
  outF: `in vec2 uv; out vec4 o; uniform sampler2D ink; uniform vec3 paper, body, shade, line, red; uniform float time, fill, dark, sel, ghost, bank; uniform vec4 fireP; uniform vec4 slab[24]; uniform float slabN, driveOn; uniform float cw;
float seg(vec2 p, vec2 b){ float h=clamp(dot(p,b)/dot(b,b),0.,1.); return length(p-b*h); }
void main(){
  vec4 I=texture(ink,uv), G1=texture(g1,uv), G2=texture(g2,uv); int m=int(G1.a*255.+.5), asmId=int(G1.b*255.+.5)-1; vec4 col=vec4(0.);
  bool isSel=float(asmId)==sel||(sel==bank&&asmId==23); // the block belongs to the memory bank
 float g=isSel?0.:ghost;
  if(asmId>=0){
    vec4 G0=texture(g0,uv); vec3 n=normalize(G0.xyz*2.-1.), p=world(uv), v=normalize(eye-p); float tone=float(int(G2.a*255.+.5)>>4)/15.; float k=mix(I.g,1.,.12*(1.-dark))*mix(.42,1.,I.b)*mix(.75,1.,I.b);
    vec3 c=mix(shade,body,clamp(k*1.08,0.,1.)); c*=mix(mix(.30,.34,dark),1.,tone);
    float u=(floor(G2.r*255.+.5)*256.+floor(G2.g*255.+.5))/65535.; float face=dot(n,v);
    if(m==2){ // glass pipe with traffic inside
      float w=u*64., fl=G2.b; vec3 gl=mix(paper,body,fl<.4?.6:.2)*mix(.86,1.,smoothstep(0.,.9,face)); float core=smoothstep(.3,.55,face), lvl; vec3 hue=red;
      if(fl<.15){ float ph=fract(w*.42-time*.55); lvl=smoothstep(.0,.72,ph)*smoothstep(1.,.93,ph); lvl=lvl*lvl; }
      else if(fl<.4){ float q=w*.3-time*.4, ph=fract(q); lvl=step(.36,ph)*step(ph,.94)*step(.3,fract(ph*8.6)); lvl*=.95; }
      else if(fl<.7){ float ph=abs(fract(w*.5-time*.5)-.5)*2.; lvl=smoothstep(.72,.8,ph); hue=body; core=smoothstep(.2,.4,face)*.9; }
      else if(fl<.9){ lvl=smoothstep(.5,.56,fract(w*1.9-time*.7)); hue=body; core=smoothstep(.2,.32,face); }
      else { float ph=fract(w*.42-time*.45); lvl=smoothstep(.25,.8,ph)*smoothstep(1.,.93,ph)*.92; hue=body; }
      if(fl<.4) gl=mix(gl,red,core*(.16+.12*dark));
      c=mix(gl,hue+(dark*.25)*(1.-hue)*lvl,lvl*core); c=mix(c,vec3(1.),smoothstep(.93,1.,dot(n,normalize(v+vec3(-.5,.9,.2))))*.55*(1.-dark*.4)); tone=1.; }
    if(m==3){ float on=smoothstep(G2.b-.02,G2.b+.01,fill); c=mix(c,red*mix(.92,1.08,n.z),on); }
    if(m==9) c=mix(c,red,driveOn);
    if(m==5) c=mix(c,line,G0.a*.92);
    if(m==6||m==7) c=red*(.82+.24*max(0.,n.y));
    if(m==8) c=mix(vec3(.13,.145,.155),vec3(.96),G0.a);
    vec3 ld=fireP.xyz-p; float dl=length(ld); float rl=fireP.w*max(0.,dot(n,ld/dl)*.8+.2)*exp(-dl*dl*.07)*mix(.35,1.,I.b); c=mix(c,mix(red,c*red*2.,.35),rl*mix(.34,.0,dark)); c+=red*rl*dark*.75;
    c=mix(c,paper,g*.8); float ln=I.r; c=mix(c,mix(line,paper,g*.72),ln*mix(.92,.8,dark)); 
    col=vec4(c,1.);
  } else {
    vec4 f=iVP*vec4(uv*2.-1.,1.,1.); vec3 rd=normalize(f.xyz/f.w-eye); float s=0.;
    if(rd.y<0.){ vec3 p=eye-rd*(eye.y/rd.y); for(int i=0;i<24;i++){ if(float(i)>=slabN) break; vec2 q=abs(p.xz-slab[i].xy-vec2(.25,.3))-slab[i].zw; float d=length(max(q,0.))+min(max(q.x,q.y),0.); s=max(s,smoothstep(.9,-.35,d)*mix(.24,.55,dark)); } }
    s*=1.-ghost*.5; vec3 sc=mix(vec3(.12,.11,.10),vec3(0.),dark); col=vec4(sc*s,s); float ln=I.r*mix(1.,.35,ghost); col=vec4(line*ln,ln)+col*(1.-ln);
  }
  o=col;
}`,
};

const M4 = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  persp(t, asp, n, f, sx, sy) { return new Float32Array([1 / (t * asp), 0, 0, 0, 0, 1 / t, 0, 0, sx, sy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  ortho(w, h, n, f) { return new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]); },
  look(e, t) { const z = V.norm(V.sub(e, t)), x = V.norm(V.cross([0, 1, 0], z)), y = V.cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1]); },
  inv(m) { // general inverse
    const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], +(r === 0), +(r === 1), +(r === 2), +(r === 3)]);
    for (let c = 0; c < 4; c++) { let p = c; for (let r = c; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r; [a[c], a[p]] = [a[p], a[c]]; const d = a[c][c]; a[c] = a[c].map(x => x / d); for (let r = 0; r < 4; r++) if (r !== c) { const k = a[r][c]; a[r] = a[r].map((x, i) => x - k * a[c][i]); } }
    const o = new Float32Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c]; return o;
  },
  pt(m, p) { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w]; },
};

const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const colour = name => getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim().match(/[\da-f]{2}/gi).map(h => parseInt(h, 16) / 255);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

class Engine {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.cv = canvas; this.A = new Float32Array(96); this.quality = 1;
    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let k = 0; k < n; k++) { const i = gl.getActiveUniform(p, k), nm = i.name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, i.name); }
      return { p, u };
    };
    const full = f => prog(SHADERS.quadV, GL_HEAD + SHADERS.common + f);
    this.P = { geo: prog(SHADERS.geoV, SHADERS.geoF), dep: prog(SHADERS.geoV, SHADERS.depthF), ao: full(SHADERS.aoF), ink: full(SHADERS.inkF), out: full(SHADERS.outF) };
    this.empty = gl.createVertexArray();
    this.sm = this.target(2048, 2048, [], true); gl.enable(gl.DEPTH_TEST);
  }
  // Upload one arrangement of machines, replacing the last.
  load(mesh) {
    const gl = this.gl; if (this.vao) { gl.deleteVertexArray(this.vao); this.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteTexture(this.atlas); }
    const d = mesh.data(); this.count = d.i.length; this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.bufs = [gl.createBuffer(), gl.createBuffer()]; gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, d.v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufs[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.i, gl.STATIC_DRAW);
    let o = 0; [3, 3, 2, 3, 4, 4].forEach((n, k) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, STRIDE * 4, o * 4); o += n; });
    this.atlas = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.atlas); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, ATLAS.cv); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  target(w, h, fmts, depth, linear) {
    const gl = this.gl, fb = gl.createFramebuffer(), t = { fb, w, h, tex: [] }; gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const mk = (i, f, ty, filt) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, ty, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return x; };
    fmts.forEach((f, k) => { const x = mk(f, f === gl.R8 ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, linear ? gl.LINEAR : gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, x, 0); t.tex.push(x); });
    if (depth) { const sh = !fmts.length; t.depth = mk(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, sh ? gl.LINEAR : gl.NEAREST); if (sh) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.depth, 0); }
    gl.drawBuffers(fmts.length ? fmts.map((_, k) => gl.COLOR_ATTACHMENT0 + k) : [gl.NONE]); return t;
  }
  drop(t) { if (!t) return; const gl = this.gl; t.tex.forEach(x => gl.deleteTexture(x)); if (t.depth) gl.deleteTexture(t.depth); gl.deleteFramebuffer(t.fb); }
  resize(cssW, cssH) {
    const want = Math.max(1.6, Math.min(2, devicePixelRatio || 1)) * this.quality, cap = Math.sqrt(5.4e6 / (cssW * cssH)), s = this.scale = Math.min(want, cap);
    const w = Math.max(2, Math.round(cssW * s)), h = Math.max(2, Math.round(cssH * s)); if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.cv.width = w; this.cv.height = h;
    const gl = this.gl; [this.g, this.ao, this.ink].forEach(t => this.drop(t));
    this.g = this.target(w, h, [gl.RGBA8, gl.RGBA8, gl.RGBA8], true); this.ao = this.target(w >> 1, h >> 1, [gl.R8]); this.ink = this.target(w, h, [gl.RGBA8]);
  }
  camera(c) {
    const asp = this.w / this.h, t = Math.tan(c.fov / 2), dist = c.span / 2 / t, d = [Math.sin(c.az) * Math.cos(c.el), Math.sin(c.el), Math.cos(c.az) * Math.cos(c.el)];
    this.eye = V.add(c.at, V.mul(d, dist)); this.near = Math.max(4, dist - 60); this.far = dist + 60; this.reach = c.reach;
    this.VP = M4.mul(M4.persp(t, asp, this.near, this.far, -c.sx * 2, -c.sy * 2), M4.look(this.eye, c.at)); this.iVP = M4.inv(this.VP); this.focal = 1 / (2 * t); this.at = c.at;
  }
  use(P, target) {
    const gl = this.gl; gl.useProgram(P.p); gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null); gl.viewport(0, 0, target ? target.w : this.w, target ? target.h : this.h);
    const u = P.u; if (u.iVP) gl.uniformMatrix4fv(u.iVP, false, this.iVP); if (u.VP) gl.uniformMatrix4fv(u.VP, false, this.VP); if (u.eye) gl.uniform3fv(u.eye, this.eye); if (u.near) gl.uniform1f(u.near, this.near); if (u.far) gl.uniform1f(u.far, this.far); if (u.px) gl.uniform2f(u.px, 1 / this.w, 1 / this.h);
    this.unit = 0; if (u.g0) this.tex(u.g0, this.g.tex[0]); if (u.g1) this.tex(u.g1, this.g.tex[1]); if (u.g2) this.tex(u.g2, this.g.tex[2]); if (u.gd) this.tex(u.gd, this.g.depth); return u;
  }
  tex(loc, t, kind) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + this.unit); gl.bindTexture(kind || gl.TEXTURE_2D, t); gl.uniform1i(loc, this.unit++); }
  quad() { const gl = this.gl; gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); }
  // Redraw geometry, shadows and ink. Only needed when the camera or the parts move.
  drawMachine(L) {
    const gl = this.gl, geo = (P, t, vp) => { const u = this.use(P, t); gl.uniformMatrix4fv(u.VP, false, vp); gl.uniform4fv(u.A, this.A); if (u.atlas) this.tex(u.atlas, this.atlas); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0); };
    const c = V.add(this.at, [0, 0, 0]), LVP = M4.mul(M4.ortho(this.reach, this.reach, 1, 120), M4.look(V.add(c, V.mul(L, 60)), c));
    geo(this.P.dep, this.sm, LVP); geo(this.P.geo, this.g, this.VP);
    let u = this.use(this.P.ao, this.ao); gl.uniform1f(u.focal, this.focal); this.quad();
    u = this.use(this.P.ink, this.ink); this.tex(u.ao, this.ao.tex[0]); this.tex(u.sm, this.sm.depth); gl.uniformMatrix4fv(u.LVP, false, LVP); gl.uniform3fv(u.L, L); gl.uniform1f(u.lineR, .5 * this.scale); gl.uniform2f(u.apx, 1 / this.ao.w, 1 / this.ao.h); this.quad();
  }
  drawFrame(s) {
    const gl = this.gl, u = this.use(this.P.out, null); this.tex(u.ink, this.ink.tex[0]);
    for (const k of ['paper', 'body', 'shade', 'line', 'red']) gl.uniform3fv(u[k], s[k]); for (const k of ['time', 'fill', 'dark', 'sel', 'ghost', 'driveOn', 'bank']) gl.uniform1f(u[k], s[k]); gl.uniform4fv(u.fireP, s.fireP); gl.uniform4fv(u.slab, s.slabs); gl.uniform1f(u.slabN, s.slabs.length / 4); this.quad();
  }
  // Which assembly is under a point (CSS pixels)?
  // What covers a point of the page, for the whole picture at once: the number of a machine, or -1.
  map() { const gl = this.gl, w = this.w, h = this.h, k = this.scale, b = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, this.g.fb); gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return (x, y) => (b[((h - Math.round(y * k)) * w + Math.round(x * k)) * 4 + 2] || 0) - 1; }
  pick(x, y) { const gl = this.gl, b = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, this.g.fb); gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(Math.round(x * this.scale), this.h - Math.round(y * this.scale), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return b[2] - 1; }
}
