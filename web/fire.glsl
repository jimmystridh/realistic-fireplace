uniform highp sampler3D grain;
uniform sampler2D hearth, state, exposed;
uniform float gasTime,strength,steps,lag;
uniform mat4 inverseView;
uniform vec3 eye;

// Relative blackbody radiance at red, green and blue wavelengths, normalized to red.
vec3 incandescent(float heat){
    float kelvin=mix(955.,1790.,heat);
    return vec3(1.,2.47*exp(-4350./kelvin),5.87*exp(-9420./kelvin));
}

float rollAxis(float height,float t){
    return texture(grain,vec3(.39,(height*2.25-t*7.09)/64.,.64)).x-.5;
}
vec4 eddy(vec3 u){
    vec3 x=fract(u-.5);
    u+=.45*x*(1.-x)*(2.*x-1.);
    return texture(grain,u/64.)-.5;
}
vec4 flame(vec3 p){
    vec3 grid=(p-origin)/dx;
    vec4 gas=interp(state,grid);
    if(gas.a<.022) return vec4(0.);
    vec3 v=(gas.rgb-128./255.)*8.;
    vec3 q=p;
    // Turnover at the base is driven by fresh vapor. Further up,
    // sheets stretch with the updraft and fold in the crossflow.
    float lift=smoothstep(.56,1.48,p.y);
    q-=v*vec3(.019,.011,.018);
    q.y+=p.x*.11;
    q.x+=.072*rollAxis(p.y,gasTime);
    vec2 scale=vec2(2.29,1.65);
    float rise=3.52*gasTime;
    vec2 cell=(q.xy-vec2(0.,rise))*scale;
    // Rising eddies turn the exposed gas and the fine soot folds together.
    vec3 turnover=texture(grain,vec3(floor(cell)+.5,q.z*.71+gasTime*1.16)/64.).xyz-.5;
    vec2 radial=fract(cell)-.5-turnover.xy*.22;
    float falloff=1.-smoothstep(.0,.15,dot(radial,radial));
    float angle=turnover.z*1.54*falloff*lift*smoothstep(.03,1.52,v.y);
    vec2 curve=(mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*radial-radial)/scale;
    q.xy+=curve;
    // The larger crossflow carries both the hot column and its fine
    // structure. Fade it out at the vents to keep their roots anchored.
    float upper=smoothstep(.94,1.58,p.y);
    vec3 drift=vec3(q.x*1.74,(q.y-rise)*2.29,q.z*.68+gasTime*2.37);
    vec2 billow=texture(grain,drift/64.).xz-.5;
    float bend=upper*.27*(billow.x+billow.y);
    curve.x+=bend;
    q.x+=bend;
    vec3 travel=gasTime*vec3(1.28,5.12,10.64);
    q.x+=q.z*.056;
    vec4 draft=eddy(q*vec3(6.6,1.46,1.18)-gasTime*vec3(-.47,3.54,3.28));
    q.x+=draft.y*.107+draft.z*.093;
    vec4 shear=eddy(q*vec3(8.15,1.29,.83)-gasTime*vec3(-1.42,5.37,14.89));
    q.z+=q.x*.47;

    vec4 roll=eddy(q*vec3(8.92,1.17,.73)-travel);
    vec4 fold=eddy(q*vec3(23.8,1.87,.96)+roll.xyz*.76+gasTime*vec3(-1.95,-6.27,13.65));
    vec4 detail=eddy(q*vec3(46.,5.55,3.)+fold.xyz*.82-gasTime*vec3(4.,15.,12.));
    vec3 shift=(roll.xyz*.19+fold.xyz*.058+detail.xyz*.018)*vec3(1.-.04*lift,.84+.15*lift,.46);
    float rising=smoothstep(.35,2.1,v.y);
    shift*=mix(vec3(.45,.29,.35),vec3(1.),rising);
    vec3 back=grid+(shift+vec3(curve,0.)-v*lag)/dx;
    vec4 plume=interp(exposed,back);
    float heat=plume.a+.95*(.132*fold.w+.03*detail.w+.22*roll.w+.305*shear.w)*(.81+.19*rising);
    // A thin reaction zone has a bright rim and a dim fuel-rich side.
    float ribbon=.74*fold.y+.36*roll.x+.15*detail.z+.32*shear.y;
    float rim=1.-smoothstep(.0,.087,abs(ribbon));
    heat+=upper*.28*(.51*ribbon+.123*rim-.07);
    float interfaceMix=1.-plume.r*3.2+roll.w*.68+fold.w*.39;
    float rich=smoothstep(.04,.31,-interfaceMix);
    float front=1.-smoothstep(.018,.28,abs(interfaceMix));
    float threshold=.47-.094*strength+.018*(1.-lift);
    float excess=heat-threshold+.034*smoothstep(.03,.46,p.z)*(1.-smoothstep(.55,1.17,p.y));
    float shell=1.-smoothstep(.003,.03,abs(excess-.032));
    float core=smoothstep(.007,.254,excess);
    float burn=smoothstep(-.018,.021,excess);
    float soot=smoothstep(.016,.229,plume.b);
    float reaction=(.74+1.91*front)*(1.-.43*rich);
    float energy=burn*(.037+2.75*shell+2.95*core+.061*detail.y)*reaction*soot;
    float cooling=smoothstep(1.25,2.16,p.y);
    vec3 color=incandescent(max(sqrt(core),.32*shell)*(1.-.136*cooling));
    float airSide=smoothstep(-.26,.11,ribbon);
    energy*=mix(1.,.57+.47*airSide+1.34*rim,upper);
    color=mix(color,incandescent(.94),rim*upper*.42);
    energy*=(1.-.44*cooling)*(1.-.11*lift);

    // Resolve gaps between soot sheets below the grid scale. The slow draft
    // dominates near the wood and faster shear takes over higher in the plume.
    float sheet=mix(draft.x,shear.x,lift)*.88+roll.y*.63+fold.z*.27+detail.x*.079;
    vec3 stream=q*vec3(14.,1.7,.25);
    stream.xy+=roll.yz*.82+fold.xy*.38;
    vec4 seam=eddy(stream-gasTime*vec3(2.4,5.3,9.1));
    float clearAir=smoothstep(.226,.412,seam.a+.24*seam.b+.43*fold.x+.25*roll.x);
    float veil=smoothstep(.007,.17,sheet+.169-.031*lift);
    // A dense, hot column still emits between folds. Only entrained
    // streaks of cooler air extinguish the entire column locally.
    float dense=smoothstep(.19,.62,plume.b)*smoothstep(.26,.64,plume.a);
    energy*=mix(.008,1.65,veil)+.92*dense;
    energy*=mix(1.14,.009,clearAir);

    // Near the wood the curved flame fronts add fine folds over a dimmer volume.
    float nearSide=smoothstep(-.115,.21,p.z)*(1.-.77*smoothstep(.72,1.35,p.y));
    energy*=mix(1.,.025+.031*shell,nearSide);
    float root=smoothstep(.13,.39,heat)*(1.-core)*plume.g;
    float skin=smoothstep(.25,.52,heat)*smoothstep(.01,.25,plume.g)*(1.-rising);
    energy+=.044*skin*skin;
    vec3 radiance=(color*energy+vec3(.019,.011,.022)*root)*smoothstep(.01,.062,gas.a)*(.16+.84*smoothstep(.19,.62,p.y));
    return vec4(radiance,radiance.r*clamp(v.x/max(.55,v.y),-1.,1.));
}
void main(){
    float zStop=max(-.68,textureLod(hearth,screen,0.).a*3.-1.8);
    vec4 farPoint=inverseView*vec4(screen*2.-1.,1.,1.);
    vec3 dir=normalize(farPoint.xyz/farPoint.w-eye);
    vec3 ray=dir/(-dir.z);
    vec3 start=eye+ray*(eye.z-.68);
    vec4 light=vec4(0.);
    if(abs(start.x)<1.53 && zStop<.68){
        float dz=(.68-zStop)/steps;
        // Interleave nearby rays and vary the sample offset along each ray.
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        for(int i=0;i<64;i++){
            if(float(i)>=steps) break;
            float sampleZ=float(i)+mix(.5,fract(jitter+float(i)*.618034),.82);
            light+=flame(start+ray*(dz*sampleZ));
        }
        light*=dz*9.65;
    }
    // Red-weighted horizontal drift for the camera shutter.
    gl_FragColor=vec4(sqrt(light.rgb*.28),.5+.5*light.a/max(.12,light.r));
}
