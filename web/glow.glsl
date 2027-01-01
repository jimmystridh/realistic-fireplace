varying vec2 screen;
uniform sampler2D relief,heat,lit;
uniform float draft,exposure,blend;
void main(){
#ifdef SHADE
    vec4 coal=texture(relief,screen);
    vec2 history=texture(heat,coal.ba).rg;
    float warmth=mix(history.r,history.g,blend);
    float t=coal.r-.16+(warmth-.46)*(.30+draft*.61)+.20*(draft-.65);
    vec3 color=vec3(.034,.019,.027)+vec3(.84,.19,.075)*smoothstep(.025,.75,t)
       +vec3(.25,.57,.23)*smoothstep(.47,.99,t)+vec3(.0,.31,.45)*smoothstep(.79,1.12,t);
    color+=coal.g*vec3(.39,.33,.31)*smoothstep(-.22,.54,t);
    if(coal.b==0.){
        vec2 reflected=texture(heat,coal.ga).rg;
        float light=.48+1.23*mix(reflected.r,reflected.g,blend);
        color=vec3(.029,.019,.019)+coal.r*vec3(.47,.183,.105)*light;
    }
    gl_FragColor=vec4(color,1.);
#else
    gl_FragColor=vec4(emberColor(lit,screen)*exposure,1.);
#endif
}
