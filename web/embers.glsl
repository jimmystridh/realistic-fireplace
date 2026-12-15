uniform sampler2D previousBed, gas, species;
uniform highp sampler3D grain;
uniform float time,elapsed,bedPower;
uniform bool resetBed;
void main(){
    vec3 p=vec3((screen.x-.5)*3.2,.18,(screen.y-.5)*1.6+.16);
    vec3 c=(p-origin)/dx;
    vec4 flow=interp(gas,c);
    vec4 mixGas=interp(species,c);
    float oxygen=1.-mixGas.g;
    float speed=(flow.y-128./255.)*8.;
    float intake=oxygen*smoothstep(.04,1.66,speed);
    // Air enters through the grate in broad gusts, then splits around the coals.
    float gust=texture(grain,(vec3(p.x*.46,p.z*.83,12.)+time*vec3(.17,-.41,.48))/64.).g;
    float turbulence=texture(grain,(vec3(p.x*4.,p.z*6.,8.)+time*vec3(.32,-2.14,1.42))/64.).a;
    float draft=clamp(.65*gust+.27*turbulence+.35*intake,0.,1.);
    float flux=clamp(.65*flow.a+.74*mixGas.a+.36*intake+.21*turbulence,0.,1.);
    vec4 target=vec4(draft,flux,turbulence,intake)*bedPower;
    if(resetBed){
        gl_FragColor=target;
        return;
    }
    vec4 old=textureLod(previousBed,screen,0.);
    vec4 rate=vec4(3.8,14.,8.,5.5);
    gl_FragColor=mix(old,target,1.-exp(-elapsed*rate));
}
