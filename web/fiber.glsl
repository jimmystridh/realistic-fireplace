uniform highp sampler3D grain;
uniform sampler2D scorchMap;
uniform vec2 strip;
const float circumference=.2*6.2831853;
const float grainRepeat=64./circumference;
float n(vec3 p){return texture(grain,p/64.).r;}
vec3 burnHistory(vec3 p){
    vec2 point=vec2(.5+atan(p.y,p.z+.00001)/6.2831853,
        (strip.x+clamp(.5+p.x/strip.y,.004,.996))/12.);
    return textureLod(scorchMap,point,0.).rgb;
}
// Char flakes off in patches, starting at checks and pockets of softer wood.
float erosion(vec3 p,float seed,vec4 cut,vec3 history){
    float grainDensity=n((p+seed)*vec3(9.,19.,23.));
    float soft=.52*(1.-grainDensity)+.29*(1.-cut.w)+.19*(1.-cut.z);
    float wear=history.b+.43*(history.g-.64)+.22*(1.-cut.x);
    return smoothstep(.47,.79,soft+.61*(wear-.27))*smoothstep(.05,.46,wear);
}
float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
}
// Length and distance around the tree, bent around a buried branch.
vec2 grainUV(vec3 p,float seed){
    vec2 uv=vec2(p.x,.2*atan(p.y,p.z+.00001));
    vec2 knot=(uv-vec2(seed*1.42-.71,.16*sin(seed*51.)))*vec2(6.7,14.);
    uv.y+=knot.y*.087*exp(-dot(knot,knot)*.71)+.011*sin(p.x*7.+seed*21.);
    return uv;
}
// The axe exposes bundles of long fibers. The softer parts give way first,
// leaving steps and lengthwise splits on the new face.
vec2 splitRelief(vec3 p,float seed,vec4 cut){
    vec2 uv=grainUV(p,seed);
    float v=uv.y+.018*(cut.w-.5)+.004*(cut.z-.5);
    vec3 bundles=texture(grain,vec3(uv.x*3.1,v*grainRepeat,seed*59.)/64.).rgb;
    float terrace=smoothstep(.39,.61,bundles.r+.25*(cut.y-.5));
    float tear=1.-smoothstep(.0,.11,abs(bundles.g-.51));
    return vec2(terrace,tear*smoothstep(.4,.72,bundles.b+.22*(cut.y-.5)));
}
// Distances to two neighboring patches of char. Stretch the patches along
// the grain and wrap the sites around the back of the trunk.
vec2 patchDistances(vec2 uv,float seed){
    const float around=27.;
    vec2 grid=uv*vec2(8.7,around/circumference)+seed*vec2(27.,19.);
    vec2 cell=floor(grid);
    vec2 nearest=vec2(8.);
    for(int y=-1;y<=1;y++){
        for(int x=-1;x<=1;x++){
            vec2 id=cell+vec2(x,y);
            ivec3 index=ivec3(mod(id.x,64.),mod(id.y,around),seed*63.);
            vec2 site=texelFetch(grain,index,0).rg;
            vec2 delta=id+.5+.86*(site-.5)-grid;
            float d=dot(delta,delta);
            nearest=vec2(min(nearest.x,d),min(nearest.y,max(nearest.x,d)));
        }
    }
    return sqrt(nearest);
}
vec4 fibers(vec3 p,float seed,vec2 charAsh){
    vec2 uv=grainUV(p,seed);
    vec3 q=p+seed;
    float flute=n(q*vec3(3.,29.,29.));
    float wave=n(q*vec3(9.,69.,69.));
    float rough=n(q*45.);
    float x=uv.x+.048*(flute-.5)+.036*(n(q*18.)-.5)+.018*(rough-.5);
    float v=uv.y+.023*(flute-.5)+.011*(wave-.5)+.007*(rough-.5);
    float shear=n(q*vec3(3.2,9.,12.))-.5;
    vec2 patches=patchDistances(vec2(x+.047*shear,v+.032*shear),seed);
    float shrink=smoothstep(.34,1.15,charAsh.x+.54*charAsh.y+.29*shear);
    float strength=.42*flute+.31*wave+.27*rough;
    float spread=smoothstep(.18,.75,strength+.31*(shrink-.5));
    float gap=patches.y-patches.x;
    float seam=spread*(1.-smoothstep(.0,.055+.145*spread*shrink,gap));
    float ridge=n(vec3(uv.x*5.,v*2.*grainRepeat,seed*25.));
    return vec4(1.-seam,ridge,wave,flute);
}
