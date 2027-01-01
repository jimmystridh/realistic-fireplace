uniform highp sampler3D grain;
varying float id;
varying vec3 p,q;
vec4 noiseAt(vec3 v){return texture(grain,v/64.+id)-.5;}
void main(){
    vec3 n=normalize(cross(dFdx(p),dFdy(p)));
    vec4 lump=noiseAt(q*10.);
    vec4 crust=noiseAt(q*vec3(19.,48.,48.)+lump.xyz*.67);
    vec4 dust=noiseAt(q*132.);
    vec4 grit=noiseAt(q*378.);
    float grainLine=noiseAt(q*vec3(7.,116.,116.)+lump.xyz).x;
    float split=abs(fract(q.x*13.+id+lump.z*.29+crust.y*.16+dust.r*.051)-.5);
    float crack=(1.-smoothstep(.0,.051,split))*smoothstep(-.24,.23,lump.x+crust.r*.5);
    float ash=smoothstep(-.16,.33,.41*n.y+lump.y*.89+crust.x*.58+.32*dust.x-.16);
    float char=smoothstep(.04,.31,id*.21+lump.r*.52+crust.y*.25+.16*dust.b);
    float face=.61-.30*n.y-.69*q.y+.51*(id-.5)+.37*lump.x+.16*crust.g;
    face+=.057*grainLine+.105*dust.w+.073*grit.y-.136*crack-.13*ash-.16*char;
    float rim=max(abs(p.x)*.39,abs(p.z)*.57);
    face-=.235*smoothstep(.71,1.05,rim);
    gl_FragColor=vec4(clamp(face+.16,0.,1.),ash*(.49+.42*crust.z+.33*dust.x+.36*grit.z),p.x/5.6+.5,.5-p.z/3.8);
}
