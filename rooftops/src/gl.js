// Klunker renderer. Meshes and animated rigs share one interleaved vertex layout.
// A batch holds object transforms on the CPU. Each view uses one camera basis in GLSL.
const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 color;
layout(location=2) in vec3 normal;
layout(location=3) in vec3 material;
uniform vec3 eye;
uniform mat3 basis;
uniform vec2 lens;
out vec3 pos, rgb, n, mat;
void main(){
  vec3 v=(point-eye)*basis;
  gl_Position=vec4(v.xy*lens,1.001*v.z-.2001,v.z);
  pos=point;rgb=color;n=normal;mat=material;
}`
const panorama = `
uniform sampler2D skyline;
uniform float day;
vec3 sky(vec3 d){
  vec2 uv=vec2(atan(d.x,-d.z)*.31831+.57, .735-asin(clamp(d.y,-1.,1.))*.81);
  vec3 c=texture(skyline,vec2(uv.x,clamp(uv.y,.001,.999))).rgb;
  vec3 sun=vec3(.16+.87*c.r+.28*c.b, .12+.68*c.r+.21*c.g,.23+.51*c.b-.15*c.r);
  return mix(c,sun,day);
}
`
const fragment = `#version 300 es
precision highp float;
in vec3 pos,rgb,n,mat;
uniform vec3 eye;
uniform sampler2D atlas,groundMap,noiseMap;
uniform float viewModel;
out vec4 pixel;
${panorama}
void main(){
  vec3 dir=pos-eye;
  float dist=length(dir);
  vec3 d=dir/max(.01,dist);
  vec3 sun=mix(vec3(.97,.71,1.),vec3(1.,.8,.58),day);
  float light=dot(n,normalize(vec3(-.47,.84,-.3)));
  vec3 base=rgb*(vec3(.52,.52,.74)+sun*(.26+.38*light)+.1*n.y);
  base+=vec3(.12,.047,.16)*max(0.,n.x)*(1.-day*.74);
  base+=vec3(.01,.048,.12)*max(0.,n.z);
  vec3 c=base;
  float m=mat.z;
  if (m<-.5){
    vec2 t=pos.xz;
    vec2 uv=(t+26.)/52.;
    vec3 lights=texture(groundMap,uv).rgb;
    vec2 grain=texture(noiseMap,t*.048).rg-.5;
    vec2 tile=abs(fract(t*.5)-.5);
    float line=smoothstep(.49,.5,max(tile.x,tile.y));
    float shine=pow(1.-abs(d.y),3.);
    vec3 bounce=texture(groundMap,uv+d.xz*(.034+grain.x*.022)).rgb;
    c=base*(.4+lights.b*.8)+lights*.52+bounce*shine*.7;
    c+=sky(normalize(vec3(d.x,-d.y,d.z)+grain.xyx*.12))*shine*.2;
    c+=grain.x*.052+grain.y*.028;
    c*=1.-.49*line;
  }else if(m>=10.){
    vec2 uv=vec2(mat.x,(floor(m-10.+.01)+clamp(mat.y,.003,.997))/16.);
    vec4 decal=texture(atlas,uv);
    if(decal.a<.4)discard;
    c=rgb*decal.rgb*1.18;
  }else if(m>3.5){
    vec2 grid=vec2(pos.x+pos.z,pos.y);
    vec2 pane=fract(grid*vec2(1.5,.65));
    vec2 cell=floor(grid*vec2(1.5,.65));
    float r=texture(noiseMap,(cell+.5)/128.).r;
    c=mix(base,vec3(.5,.37,.99)+r*.48,step(.545,r)*step(.16,pane.x)*step(.59,pane.y));
  }else if(m>2.5){
    c=vec3(.057,.047,.125);
  }else if(m>1.5){
    c=base+pow(1.-abs(dot(d,n)),3.)*vec3(.21,.18,.39);
    c+=sun*pow(max(0.,dot(normalize(vec3(.46,-.8,.35)),reflect(d,n))),9.)*.24;
  }else if(m>.5){
    c=rgb*1.13;
  }else{
    c*=.74+.26*smoothstep(0.,1.65,pos.y);
    c+=.035*(texture(noiseMap,mat.xy*vec2(.7,.4)).r-.5);
  }
  float fog=1.-exp(-max(0.,dist-8.)*mix(.011,.009,day));
  c=mix(c,mix(vec3(.49,.31,.87),vec3(1.,.62,.41),day),fog*(1.-viewModel));
  pixel=vec4(c,1.);
}`
const skyVertex = `#version 300 es
out vec2 screen;
void main(){
  screen=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
  gl_Position=vec4(screen,1.,1.);
}`
const skyFragment = `#version 300 es
precision highp float;
uniform mat3 basis;
uniform vec2 lens;
in vec2 screen;
out vec4 pixel;
${panorama}
void main(){
  pixel=vec4(sky(normalize(basis*vec3(screen/lens,1.))),1.);
}`
// Software devices shade the flat surfaces per vertex, and sample a baked
// light map on the ground. Keep sky and sign artwork at the selected resolution.
const liteVertex = vertex.replace('out vec3 pos', 'uniform float day;out vec3 pos').replace(
  'rgb=color;',
  `
  float key=dot(normal,vec3(-.47,.84,-.3));
  vec3 sun=mix(vec3(.97,.71,1.),vec3(1.,.8,.58),day);
  rgb=color*(vec3(.52,.52,.74)+sun*(.26+.38*key)+.1*normal.y);
  rgb+=vec3(.12,.047,.16)*max(0.,normal.x)*(1.-day*.74)+vec3(.01,.048,.12)*max(0.,normal.z);
  if(material.z>1.5&&material.z<2.5)rgb+=vec3(.05,.035,.075);
  if(material.z>9.5||abs(material.z-1.)<.1)rgb=color*1.12;
  if(material.z==3.)rgb=vec3(.057,.047,.125);
  `,
)
const liteFragment = `#version 300 es
precision highp float;
in vec3 pos,rgb,n,mat;
uniform vec3 eye;
uniform sampler2D atlas,groundMap,noiseMap;
uniform float viewModel,day;
out vec4 pixel;
void main(){
  vec3 c=rgb;
  float m=mat.z;
  if(m<-.5){
    vec2 uv=(pos.xz+26.)/52.;
    vec3 lights=texture(groundMap,uv).rgb;
    vec2 tile=abs(fract(pos.xz*.5)-.5);
    c=c*(.62+lights.b*.55)+lights*.73;
    c*=1.-.44*smoothstep(.486,.5,max(tile.x,tile.y));
  }else if(m>9.5){
    vec4 decal=texture(atlas,vec2(mat.x,(floor(m-10.+.01)+clamp(mat.y,.003,.997))/16.));
    if(decal.a<.4)discard;
    c*=decal.rgb;
  }else if(m>3.5){
    vec2 grid=vec2((pos.x+pos.z)*1.5,pos.y*.65);
    vec2 pane=fract(grid);
    float r=textureLod(noiseMap,(floor(grid)+.5)/128.,0.).r;
    c=mix(c,vec3(.6,.52,1.)+r*.36,step(.57,r)*step(.14,pane.x)*step(.6,pane.y));
  }else if(m<.5)c*=.72+.28*min(1.,max(0.,pos.y)*.72);
  vec3 dir=pos-eye;
  float fog=min(.92,max(0.,length(dir)-8.)*.0085)*(1.-viewModel);
  pixel=vec4(mix(c,mix(vec3(.49,.31,.87),vec3(1.,.62,.41),day),fog),1.);
}`
function program(gl, vert, frag) {
  let id = gl.createProgram()
  for (let [type, src] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(id, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(id)
  if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(id))
  gl.useProgram(id)
  const u = { id }
  for (let key of ['basis', 'lens', 'eye', 'day', 'viewModel']) u[key] = gl.getUniformLocation(id, key)
  ;['skyline', 'atlas', 'groundMap', 'noiseMap'].forEach((key, i) =>
    gl.uniform1i(gl.getUniformLocation(id, key), i),
  )
  return u
}
// Column-major affine transforms, in Y-X-Z order.
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
function pose(m, x, y, z, yaw, pitch, roll) {
  let s = Math.sin(yaw),
    c = Math.cos(yaw),
    a = Math.sin(pitch),
    b = Math.cos(pitch),
    r = Math.sin(roll),
    t = Math.cos(roll)
  let local = [
    c * t + s * a * r,
    b * r,
    -s * t + c * a * r,
    -c * r + s * a * t,
    b * t,
    s * r + c * a * t,
    s * b,
    -a,
    c * b,
    x,
    y,
    z,
  ]
  let out = []
  for (let i = 0; i < 12; i += 3)
    for (let j = 0; j < 3; j++)
      out.push(m[j] * local[i] + m[j + 3] * local[i + 1] + m[j + 6] * local[i + 2] + (i === 9 ? m[j + 9] : 0))
  return out
}
const faces = [
  [0, 1, 2, 3, 6, -1],
  [0, 4, 5, 1, 3, -1],
  [1, 5, 6, 2, 0, 1],
  [3, 2, 6, 7, 3, 1],
  [4, 7, 6, 5, 6, 1],
  [0, 3, 7, 4, 0, -1],
]
export class Batch {
  constructor(size = 8192) {
    this.data = new Float32Array(size * 12)
    this.reset()
    this.corners = new Float32Array(24)
  }
  reset() {
    this.cursor = 0
    this.m = identity
    this.stack = []
  }
  push(x, y, z, yaw = 0, pitch = 0, roll = 0) {
    this.stack.push(this.m)
    this.m = pose(this.m, x, y, z, yaw, pitch, roll)
  }
  pop() {
    this.m = this.stack.pop()
  }
  box(x, y, z, w, h, d, color, mat = 0, frontOnly = false) {
    const m = this.m,
      c = this.corners
    const cx = x * m[0] + y * m[3] + z * m[6] + m[9],
      cy = x * m[1] + y * m[4] + z * m[7] + m[10],
      cz = x * m[2] + y * m[5] + z * m[8] + m[11]
    for (let i = 0; i < 8; i++) {
      let a = (i === 1 || i === 2 || i === 5 || i === 6 ? w : -w) * 0.5,
        b = (i & 2 ? h : -h) * 0.5,
        f = (i & 4 ? d : -d) * 0.5
      c[3 * i] = cx + a * m[0] + b * m[3] + f * m[6]
      c[3 * i + 1] = cy + a * m[1] + b * m[4] + f * m[7]
      c[3 * i + 2] = cz + a * m[2] + b * m[5] + f * m[8]
    }
    if (this.cursor + 432 > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2)
      bigger.set(this.data)
      this.data = bigger
    }
    let data = this.data,
      k = this.cursor,
      red = (color >> 16) / 255,
      green = ((color >> 8) & 255) / 255,
      blue = (color & 255) / 255
    for (let f = 0; f < 6; f++) {
      if (frontOnly && f !== 4) continue
      let face = faces[f],
        a = face[4],
        s = face[5]
      for (let j = 0; j < 6; j++) {
        const i = [0, 1, 2, 2, 3, 0][j],
          n = face[i] * 3
        data[k++] = c[n]
        data[k++] = c[n + 1]
        data[k++] = c[n + 2]
        data[k++] = red
        data[k++] = green
        data[k++] = blue
        data[k++] = s * m[a]
        data[k++] = s * m[a + 1]
        data[k++] = s * m[a + 2]
        data[k++] = i >= 2 ? 1 : 0
        data[k++] = i === 1 || i === 2 ? 0 : 1
        data[k++] = mat
      }
    }
    this.cursor = k
  }
  sign(x, y, z, w, h, color, slot) {
    this.box(x, y, z, w, h, 0.006, color, 10 + slot, true)
  }
  beam(a, b, width, color, mat = 1) {
    let x = b[0] - a[0],
      y = b[1] - a[1],
      z = b[2] - a[2]
    this.push(
      a[0] + x * 0.5,
      a[1] + y * 0.5,
      a[2] + z * 0.5,
      Math.atan2(x, z),
      -Math.atan2(y, Math.hypot(x, z)),
    )
    this.box(0, 0, 0, width, width, Math.hypot(x, y, z), color, mat)
    this.pop()
  }
}
// Keep the static vertex buffer resident. Reject back-facing and offscreen
// quads before submission on software devices, where triangle setup is costly.
class Visibility {
  constructor(gl, batch) {
    this.gl = gl
    const v = batch.data
    this.quads = new Float32Array((batch.cursor / 72) * 8)
    this.indices = new Uint32Array(batch.cursor / 12)
    this.buffer = gl.createBuffer()
    for (let i = 0, k = 0; i < batch.cursor; i += 72) {
      let x = (v[i] + v[i + 24]) * 0.5,
        y = (v[i + 1] + v[i + 25]) * 0.5,
        z = (v[i + 2] + v[i + 26]) * 0.5
      this.quads.set(
        [x, y, z, Math.hypot(x - v[i], y - v[i + 1], z - v[i + 2]), v[i + 6], v[i + 7], v[i + 8], i / 12],
        k,
      )
      k += 8
    }
  }
  draw(eye, basis, lens, aspect) {
    const [x, y, z] = eye,
      gl = this.gl,
      b = basis,
      q = this.quads,
      a = this.indices
    const lx = lens / aspect,
      rx = Math.hypot(1, lx),
      ry = Math.hypot(1, lens)
    let count = 0
    for (let i = 0; i < q.length; i += 8) {
      const u = q[i] - x,
        v = q[i + 1] - y,
        w = q[i + 2] - z,
        r = q[i + 3]
      if (u * q[i + 4] + v * q[i + 5] + w * q[i + 6] > 0.01) continue
      const d = u * b[6] + v * b[7] + w * b[8]
      if (
        d < -r ||
        Math.abs(u * b[0] + v * b[1] + w * b[2]) * lx > d + r * rx ||
        Math.abs(u * b[3] + v * b[4] + w * b[5]) * lens > d + r * ry
      )
        continue
      let j = q[i + 7]
      a[count++] = j
      a[count++] = j + 1
      a[count++] = j + 2
      a[count++] = j + 2
      a[count++] = j + 4
      a[count++] = j
    }
    if (count) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffer)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STREAM_DRAW, 0, count)
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0)
    }
  }
}
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas
    const gl = (this.gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    }))
    if (!gl) throw Error('WebGL 2 is unavailable. Enable hardware acceleration to play.')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    this.software =
      info && /llvmpipe|swiftshader|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
    gl.frontFace(gl.CW)
    this.solid = this.software ? program(gl, liteVertex, liteFragment) : program(gl, vertex, fragment)
    this.background = program(gl, skyVertex, skyFragment)
    this.buffers = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()]
    this.textures = Array.from({ length: 4 }, () => gl.createTexture())
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    for (let i = 0; i < 4; i++) {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, this.textures[i])
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([94, 44, 184, 255]),
      )
    }
    const sky = new Image()
    sky.onload = () => this.texture(0, sky)
    sky.src = '/sky.webp'
    let noise = document.createElement('canvas')
    noise.width = noise.height = 128
    const ctx = noise.getContext('2d'),
      img = ctx.createImageData(128, 128)
    for (let i = 0; i < img.data.length; i++) img.data[i] = i % 4 === 3 ? 255 : Math.random() * 255
    ctx.putImageData(img, 0, 0)
    this.texture(3, noise)
  }
  texture(slot, source) {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0 + slot)
    gl.bindTexture(gl.TEXTURE_2D, this.textures[slot])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
  }
  setWorld(batch, map, atlas, ground) {
    const gl = this.gl
    this.day = map
    this.count = batch.cursor / 12
    if (this.software) {
      if (this.visibility) gl.deleteBuffer(this.visibility.buffer)
      this.visibility = new Visibility(gl, batch)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[0])
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.cursor), gl.STATIC_DRAW)
    this.texture(1, atlas)
    this.texture(2, ground)
  }
  camera(cam, ratio) {
    let { x, y, z, yaw, pitch, fov, roll } = cam,
      canvas = this.canvas,
      gl = this.gl
    const w = Math.max(1, Math.round(innerWidth * ratio)),
      h = Math.max(1, Math.round(innerHeight * ratio))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
    }
    let m = pose(identity, 0, 0, 0, -yaw, pitch, roll)
    this.basis = [...m.slice(0, 6), -m[6], -m[7], -m[8]]
    this.eye = [x, y, z]
    this.lens = 1 / Math.tan(fov / 2)
    this.cam = cam
    gl.clear(gl.DEPTH_BUFFER_BIT)
  }
  project(x, y, z) {
    let m = this.basis
    x -= this.eye[0]
    y -= this.eye[1]
    z -= this.eye[2]
    const d = x * m[6] + y * m[7] + z * m[8]
    if (d < 0.1) return
    const f = (innerHeight * 0.5 * this.lens) / d
    return [
      innerWidth * 0.5 + (x * m[0] + y * m[1] + z * m[2]) * f,
      innerHeight * 0.5 - (x * m[3] + y * m[4] + z * m[5]) * f,
      d,
    ]
  }
  render(dynamic, gun) {
    let gl = this.gl,
      s = this.solid,
      aspect = this.canvas.width / this.canvas.height
    const draw = (buffer, vertices, world = false) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      for (let j = 0; j < 4; j++) {
        gl.enableVertexAttribArray(j)
        gl.vertexAttribPointer(j, 3, gl.FLOAT, false, 48, j * 12)
      }
      if (world && this.visibility) this.visibility.draw(this.eye, this.basis, this.lens, aspect)
      else gl.drawArrays(gl.TRIANGLES, 0, vertices)
    }
    const stream = (index, batch) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[index])
      gl.bufferData(gl.ARRAY_BUFFER, batch.data, gl.STREAM_DRAW, 0, batch.cursor)
      draw(this.buffers[index], batch.cursor / 12)
    }
    gl.enable(gl.CULL_FACE)
    gl.useProgram(s.id)
    gl.uniform3fv(s.eye, this.eye)
    gl.uniformMatrix3fv(s.basis, false, this.basis)
    gl.uniform2f(s.lens, this.lens / aspect, this.lens)
    gl.uniform1f(s.day, this.day)
    gl.uniform1f(s.viewModel, 0)
    draw(this.buffers[0], this.count, true)
    if (dynamic.cursor) stream(1, dynamic)
    const bg = this.background
    gl.disable(gl.CULL_FACE)
    gl.useProgram(bg.id)
    gl.uniformMatrix3fv(bg.basis, false, this.basis)
    gl.uniform2f(bg.lens, this.lens / aspect, this.lens)
    gl.uniform1f(bg.day, this.day)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (gun.cursor) {
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.CULL_FACE)
      gl.useProgram(s.id)
      gl.uniform3f(s.eye, 0, 0, 0)
      gl.uniform1f(s.viewModel, 1)
      gl.uniformMatrix3fv(s.basis, false, [1, 0, 0, 0, 1, 0, 0, 0, -1])
      gl.uniform2f(s.lens, 1.45 / aspect, 1.45)
      stream(2, gun)
    }
  }
}
