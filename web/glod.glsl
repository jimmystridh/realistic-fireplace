uniform highp sampler3D grain;
varying float id;
varying vec3 p,q,slope;
vec4 noiseAt(vec3 v){return texture(grain,v/64.+id)-.5;}
void main(){
    vec3 n=normalize(slope);
    if(id<0.){
        vec4 soot=noiseAt(p*vec3(3.,1.4,2.));
        vec4 scale=noiseAt(p*9.+soot.xyz);
        float dust=noiseAt(p*45.).r+.7*noiseAt(p*156.).a;
        float reach=max(0.,max(p.y-.05,p.z-1.6));
        float spill=exp(-2.2*reach)*(.72+.55*soot.y+.45*scale.x+.24*dust);
        float joint=abs(fract(p.y*.82+.07+.02*scale.r)-.5);
        spill*=.48+.52*smoothstep(.0,.018,joint);
        spill*=1.-.77*smoothstep(2.42,2.77,abs(p.x))*abs(n.z);
        gl_FragColor=vec4(clamp(spill,0.,1.),.5+soot.r,0.,0.);
        return;
    }
    vec4 lump=noiseAt(q*10.);
    vec4 crust=noiseAt(q*vec3(19.,48.,48.)+lump.xyz*.67);
    vec4 dust=noiseAt(q*132.);
    vec4 grit=noiseAt(q*378.);
    float grainLine=noiseAt(q*vec3(7.,116.,116.)+lump.xyz).x;
    float split=abs(fract(q.x*13.+id+lump.z*.29+crust.y*.16+dust.r*.051)-.5);
    float crack=(1.-smoothstep(.0,.041,split))*smoothstep(-.24,.23,lump.x+crust.r*.5);
    float ash=smoothstep(-.22,.28,.42*n.y+lump.y*.79+crust.x*.46+.23*dust.x-.13);
    float cold=smoothstep(.13,.41,lump.r*.52+crust.y*.22+.16*dust.b+.22*id);
    float core=.585-.19*n.y-.19*p.y+.49*(id-.5)+.28*lump.x+.115*crust.g;
    core+=.044*grainLine+.055*dust.w+.039*grit.y-.175*crack-.08*ash-.14*cold;
    core-=.24*smoothstep(.15,1.68,p.z)+.16*smoothstep(1.87,2.68,abs(p.x));
    float pocket=texture(grain,p*vec3(2.7,1.,2.1)/64.).x-.5;
    core+=.31*pocket-.17*smoothstep(.18,.33,p.y)+.11*abs(n.x);
    float powder=ash*(.63+.32*crust.z+.28*dust.x+.36*grit.z)*(1.-cold*.78);
    gl_FragColor=vec4(clamp(core+.16,0.,1.),powder,clamp(p.x/5.6+.5,.01,.99),.5-p.z/3.8);
}
