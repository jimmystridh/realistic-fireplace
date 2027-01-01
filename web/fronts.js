import * as T from 'three'
import grid from './grid.glsl'
import { MAX_PIECES } from './wood.js'

const vertexShader =
  grid +
  `
uniform sampler2D state, sources;
uniform highp sampler3D grain;
uniform float gasTime, strength;
attribute vec4 vent;
attribute float phase;
attribute vec2 exhaust;
varying vec3 world;
varying vec2 tangent;
varying float energy;
varying float blueRoot;

void main(){
    // Sample the earlier release at each height as the rising gas accelerates.
    float height=uv.y*1.14;
    float age=(sqrt(.037+.41*height)-.192)*1.12;
    float releaseTime=gasTime-age;
    // Keep the folds coherent over several steps of the gas solver.
    float t=.58*releaseTime;
    vec3 n=vec3(phase,.53*phase,1.31*phase);
    vec4 draft=texture(grain,(n+vec3(t*2.7,0.,0.))/64.)-.5;
    vec4 fold=texture(grain,(n+vec3(2.,t*5.81,1.))/64.)-.5;
    vec4 ripple=texture(grain,(n+vec3(1.,t*14.,height*1.8))/64.)-.5;
    vec3 root=(vent.xyz-origin)/dx;
    vec4 gas=interp(state,root+vec3(0.,2.2,0.));
    vec4 rising=interp(state,root+vec3(0.,8.,0.));
    float air=mix(.94,1.46,smoothstep(.15,.64,abs(vent.x)));
    float flow=vent.w*air*(.57+.56*strength)*(.81+gas.a*.37+rising.a*.29);
    // Read the release from the same drifting pockets as the volume.
    float vapor=flow*(.65+.68*vaporFeed(grain,vent.xyz,releaseTime));
    blueRoot=(1.-smoothstep(.01,.115,height))*(1.-smoothstep(.39,.91,vapor));
    float budget=vapor*(.65+draft.x*1.37+fold.z*.89+ripple.w*.42)-height*.96;
    float spread=smoothstep(-.09,.39,budget);
    float radius=(.028+.057*spread)*(.89+.41*fold.x+.3*ripple.x);
    radius*=(.21+.90*spread)*(1.-.53*smoothstep(.15,.55,height));
    vec2 wind=(mix(gas.xz,rising.xz,smoothstep(.04,.5,height))-128./255.)*8.;
    vec2 bend=age*(.27*wind+draft.yz*.66+fold.xy*.71+ripple.xy*.20);
    bend.x-=height*vent.x*.23;
    bend.x+=age*(.39*draft.x+.36*fold.x+.09*ripple.z);
    bend+=exhaust*.058*(1.-exp(-height*24.))*exp(-height*2.7);
    vec3 column=root+vec3(.48*bend.x,height,.48*bend.y)/dx;
    vec2 deflection=(interp(sources,column).ba-128./255.)/deflectionScale;
    bend+=deflection*smoothstep(.0,.12,height);

    // Wrap each row of vertices around the rising column. Its tangent
    // gives a smooth estimate of the thickness seen by the camera.
    float a=uv.x*6.2831853;
    float away=smoothstep(.0,.19,height);
    float twist=phase+fold.w*1.66+draft.x*1.02+height*3.3;
    vec2 rim=vec2(cos(a),sin(a));
    float flatten=mix(.47,.37+.33*ripple.z,away);
    rim.x+=away*(1.04*fold.z*sin(3.*a+twist)+.44*sin(2.*a+twist));
    rim.y*=flatten;
    vec2 edge=vec2(-sin(a),cos(a)*flatten);
    edge.x+=away*(3.12*fold.z*cos(3.*a+twist)+.88*cos(2.*a+twist));
    mat2 rotation=mat2(cos(twist),sin(twist),-sin(twist),cos(twist));
    tangent=rotation*edge;
    world=vent.xyz+vec3(0.,height-.038,0.);
    float neck=smoothstep(.0,.12,height+.046*ripple.y);
    world.xz+=bend+mix(.044+.023*neck,radius,away)*(rotation*rim);
    vec4 curl=texture(grain,(world*vec3(9.,3.,5.)+vec3(1.,-t*3.9,t*5.2))/64.)-.5;
    vec4 fine=texture(grain,(world*vec3(19.,5.,8.)-vec3(3.,7.,6.)*t+curl.xyz)/64.)-.5;
    vec4 hot=interp(state,(world-origin)/dx);
    vec4 vein=texture(grain,(world*vec3(57.,9.,33.)-vec3(1.,t*5.,t*3.))/64.)-.5;
    world+=mix(.017*vein.xyz,.042*curl.xyz+.017*fine.xyz,away);
    world+=smoothstep(.0,.47,height)*(.044*curl.xyz+.023*fine.xyz);
    budget+=curl.x*.32+fine.y*.22+.26*(hot.a-.26);
    float fade=smoothstep(-.02,.16,budget+.12*rim.x+.17*rim.y)
        *smoothstep(.0,.032,height+.026*vein.y+.017*rim.y)*(1.-smoothstep(.78,1.14,height));
    float entrained=mix(1.,smoothstep(.06,.32,hot.a)*.012,smoothstep(.60,1.21,world.y));
    float ignition=smoothstep(.25,.68,vapor)*(.82+.76*fold.z)*(.2+.63*spread+.41*ripple.y);
    energy=entrained*fade*(.61+.67*hot.a+curl.y*.79+fine.w*.58)*ignition*(.72+.92*rim.y);
    float source=smoothstep(.29,.57,vapor)*exp(-height*height*118.);
    energy*=mix(.22,1.,smoothstep(-.49,.21,vein.r+away*.44+curl.z*.5));
    energy+=.55*source*fade*smoothstep(-.32,.37,vein.w);
    energy*=mix(.12,1.,smoothstep(.0,.062,height+.025*vein.z));

    // Oxygen reaches the exposed side of the fold before the sheltered side.
    float lean=fold.w*.73+draft.z*1.72-height*2.1;
    float face=dot(vec2(rim.x,sin(a)),vec2(cos(lean),sin(lean)));
    energy*=mix(.002,2.47,smoothstep(-.12,.41,face+curl.w+.24*vein.z));
    energy*=mix(.13,1.24,smoothstep(.0,.13,height+.07*curl.x));
    energy*=.15+1.45*smoothstep(-.2,.25,vein.w*.34+curl.z+fine.z*.42+.21*fold.z);
    energy*=1.-.32*smoothstep(.23,.48,height);
    float base=1.-smoothstep(.043,.16,height);
    energy+=1.22*source*fade*smoothstep(-.28,.37,vein.x+.5*rim.y);
    energy*=mix(.12,1.14,smoothstep(-.28,.24,vein.y*.75+.38*fold.x+curl.w+.31*rim.x+.16*base));
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`

const fragmentShader = `
uniform sampler2D hearth;
uniform highp sampler3D grain;
uniform float gasTime;
uniform vec2 size;
varying vec3 world;
varying vec2 tangent;
varying float energy;
varying float blueRoot;
// Subtract the empty inner chord from the outer one. A ray grazing the
// curved shell sees a longer path of hot soot than one crossing its middle.
float chord(float facing){
    const float innerRadiusSquared=.991;
    float c=abs(facing);
    return c-sqrt(max(0.,c*c-(1.-innerRadiusSquared)));
}
void main(){
    float stop=textureLod(hearth,gl_FragCoord.xy/size,0.).a*3.-1.8;

    float contact=smoothstep(0.,.026,world.z-stop);
    vec3 radial=normalize(vec3(tangent.y,.00001,-tangent.x));
    float edge=dot(radial,normalize(cameraPosition-world));
    // A grazing fold can be narrower than a pixel. Limit its peak intensity
    // using the variation in facing angle across the pixel.
    float spread=min(1.,fwidth(edge));
    if(world.z<=stop || energy<.003) discard;
    float path=chord(edge)*.44+.28*(chord(edge-.29*spread)+chord(edge+.29*spread));
    vec3 flow=world*vec3(45.,6.,13.)-gasTime*vec3(1.7,4.76,3.8);
    vec4 ripple=texture(grain,flow/64.)-.5;
    vec4 wisps=texture(grain,(flow*vec3(1.91,2.1,1.32)+ripple.rgb)/64.)-.5;
    float fold=smoothstep(-.23,.32,ripple.x+.39*wisps.y+.22*ripple.w);
    float glow=path*energy*contact*mix(.078,1.4,fold);
    float hot=smoothstep(.001,.014,glow);
    vec3 color=mix(vec3(1.,.061,.006),vec3(1.,.342,.079),hot);
    color=mix(color,vec3(.11,.18,.38),blueRoot*(1.-hot)*.92);
    gl_FragColor=vec4(sqrt(color*glow*38.),0.);
}`

export function createFronts(uniforms) {
  const capacity = MAX_PIECES * 18
  const vent = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const exhaust = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2)
  const phase = new T.InstancedBufferAttribute(new Float32Array(capacity), 1)
  function geometry(sides, rows) {
    const mesh = new T.InstancedBufferGeometry()
    const plane = new T.PlaneGeometry(1, 1, sides, rows)
    mesh.setIndex(plane.index)
    mesh.setAttribute('position', plane.attributes.position)
    mesh.setAttribute('uv', plane.attributes.uv)
    mesh.setAttribute('vent', vent)
    mesh.setAttribute('phase', phase)
    mesh.setAttribute('exhaust', exhaust)
    return mesh
  }
  const detailed = geometry(26, 68)
  let coarse
  const size = new T.Vector2()
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, size: { value: size } },
    vertexShader,
    fragmentShader,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcColorFactor,
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  })
  material.forceSinglePass = true
  const sheets = new T.Mesh(detailed, material)
  sheets.frustumCulled = false
  return (renderer, camera, target, pieces) => {
    let count = 0
    for (const part of pieces.values()) {
      for (const source of part.userData.vents) {
        const { world: pos, heat } = source
        if (heat < 0.09) continue
        vent.setXYZW(count, pos.x, pos.y, pos.z, heat)
        phase.setX(count, source.phase)
        exhaust.setXY(count, source.direction?.x ?? 0, source.direction?.z ?? 0)
        count++
      }
    }
    if (!count) return
    size.set(target.width, target.height)
    sheets.geometry = target.width < 600 ? (coarse ??= geometry(14, 32)) : detailed
    sheets.geometry.instanceCount = count
    exhaust.needsUpdate = vent.needsUpdate = phase.needsUpdate = true
    const autoClear = renderer.autoClear
    renderer.autoClear = false
    renderer.render(sheets, camera)
    renderer.autoClear = autoClear
  }
}
