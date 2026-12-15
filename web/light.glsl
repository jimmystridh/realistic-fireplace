varying vec2 screen;
uniform sampler2D hearth, fire;
uniform highp sampler3D grain;
uniform float time, strength, flash, exposure, lod, bed;

vec3 radiance(vec2 p,float bias){
    vec3 s=textureLod(fire,p,bias).rgb;
    return s*s*3.57;
}
void main() {
    vec2 p=screen;
    vec2 tap=.57/vec2(textureSize(fire,0));
    vec3 hot=.25*(radiance(p+tap,0.)+radiance(p-tap,0.)+radiance(p+vec2(-tap.x,tap.y),0.)+radiance(p+vec2(tap.x,-tap.y),0.));
    hot=mix(hot,radiance(p,1.3),.25);
    vec3 glow=radiance(p,lod+4.);
    vec3 halo=radiance(p,lod+6.6);
    vec3 noise=texture(grain,vec3(p*vec2(8.,5.)-vec2(.13,1.7)*time,time*.018)/64.).rgb-.5;
    vec2 shimmer=texture(grain,vec3(p*vec2(47.,28.)-vec2(.27,9.)*time,time*.5)/64.).rg-.5;
    vec2 offset=shimmer*.003*smoothstep(.03,.5,halo.r)*smoothstep(.54,.77,p.y);
    vec3 base=texture2D(hearth,p+offset).rgb;
    float flicker=dot(noise,vec3(.44,.28,.13))+.041*sin(10.*time)+.038*sin(16.4*time);
    float coal=smoothstep(.26,.64,base.r-base.g);
    float pulse=texture(grain,vec3(p*vec2(28.,15.),time*.87)/64.).a-.5;
    float lighting=.63+.36*strength+flicker+flash;
    base*=mix(lighting,.93+pulse*.54+.36*flicker+flash,coal);
    base.g+=coal*pulse*.31;
    vec3 light=hot*1.41+glow*vec3(.36,.26,.24)+halo*vec3(.32,.23,.20);
    base+=vec3(.27,.12,.064)*sqrt(max(0.,halo.r));
    base+=base*max(halo.r-.05,0.)*vec3(.85,.69,.54);
    base=clamp(base*(.095+.905*bed),0.,1.);
    vec3 result=sqrt(base*base+(1.-exp(-light*2.0))*(1.-base*base));
    gl_FragColor=vec4(result*exposure*(1.-.47*pow(length((p-.5)*vec2(1.44,1.34)),3.)),1.);
}
