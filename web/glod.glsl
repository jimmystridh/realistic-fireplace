uniform highp sampler3D grain;
layout(location=1) out vec4 crustMap;
varying float id;
varying vec3 p,q,slope;
vec4 noiseAt(vec3 v){return texture(grain,v/64.+id)-.5;}
void main(){
    vec3 n=normalize(slope);
    if(id<0.){
        crustMap=vec4(0.);
        bool floorFace=n.y>.5;
        bool side=abs(n.x)>.5;
        vec2 uv=side?p.zy:p.xy;
        if(floorFace) uv=p.xz;
        vec4 stain=noiseAt(p*vec3(2.4,1.1,2.));
        vec4 patchy=noiseAt(p*6.+stain.xyz);
        vec4 chip=noiseAt(p*25.+patchy.xyz);
        float dust=noiseAt(p*96.).r+.7*noiseAt(p*218.).a;
        vec2 warped=uv+stain.xy*.028+patchy.yz*.018+chip.zw*.012;
        float falloff=max(.0,max(p.y-.05,p.z-1.42));
        float spill=exp(-1.26*falloff)*(.92+.64*stain.y+.41*patchy.x+.28*chip.y+.24*dust);
        if(!floorFace){
            vec2 tile=warped/vec2(1.65,.73)+vec2(.31,.28);
            tile.x+=.5*floor(tile.y);
            vec2 seam=abs(fract(tile)-.5);
            float edge=min((.5-seam.x)*1.65,(.5-seam.y)*.73);
            float joint=smoothstep(.002,.021,edge+.009*chip.x);
            float brick=noiseAt(vec3(floor(tile)+.5,.5)).r;
            float soot=smoothstep(-.32,.32,stain.r+.53*patchy.g+.42*chip.x+.19*dust-.22*p.y);
            spill*= (.26+.70*soot)*(.47+.51*joint+.22*brick);
            spill+=.14*(1.-smoothstep(.0,.015,abs(edge-.021)))*soot;
            spill*=1.-.84*smoothstep(2.26,2.75,abs(p.x))*abs(n.z);
            spill*=1.-.75*smoothstep(1.52,1.92,-p.z)*abs(n.x);
        } else {
            spill*=.17+.39*smoothstep(-.36,.32,patchy.z+chip.y+.53*dust);
        }
        if(id < -1.5){
            float rust=.16+.18*stain.y+.12*patchy.x+.08*dust;
            spill=(.022+max(0.,rust)*(.15+.49*n.y+.6*abs(n.x)))*exp(-max(0.,p.y));
        }
        gl_FragColor=vec4(clamp(spill,0.,1.),clamp(.5+p.x/7.,.1,.9),0.,clamp(.5-p.z/4.7,.08,.91));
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
    float core=.565-.24*n.y-.16*p.y+.56*(id-.5)+.28*lump.x+.115*crust.g;
    core+=.044*grainLine+.055*dust.w+.039*grit.y-.175*crack-.08*ash-.14*cold;
    core-=.15*smoothstep(.15,1.68,p.z)+.16*smoothstep(1.87,2.68,abs(p.x));
    float pocket=texture(grain,p*vec3(2.7,1.,2.1)/64.).x-.5;
    core+=.43*pocket-.20*smoothstep(.23,.51,p.y)+.11*abs(n.x);
    core-=.61*smoothstep(1.52,1.96,p.z);
    float peel=crust.r+.45*dust.z+.21*grit.y+.56*lump.y+.21*n.y;
    float shell=smoothstep(.03,.24,peel);
    float border=1.-smoothstep(.0,.08,abs(peel-.09));
    core+=.107-.233*shell+.128*border-.11*crack;
    core+=.18*(1.-smoothstep(-.17,.08,p.y));
    float powder=(.56*ash+.58*shell)*(.63+.32*crust.z+.28*dust.x+.36*grit.z)*(1.-cold*.78);
    crustMap=vec4(split*2.,smoothstep(-.24,.23,lump.x+crust.r*.5),
        clamp(.5+peel,0.,1.),clamp(.5+.65*n.y,0.,1.));
    gl_FragColor=vec4(clamp(core+.16,0.,1.),powder,clamp(p.x/5.6+.5,.01,.99),.5-p.z/3.8);
}
