varying vec2 screen;
uniform sampler2D relief,heat,lit,crustMap;
uniform float draft,exposure,blend;
void main(){
#ifdef SHADE
    vec4 coal=texture(relief,screen);
    vec4 history=texture(heat,coal.ba);
    vec4 crust=texture(crustMap,screen);
    float warmth=mix(history.r,history.g,blend);
    float fissure=(1.-smoothstep(.006,.025+.075*history.a,crust.r))*crust.g;
    float mantle=smoothstep(.72,1.08,history.b+crust.b*.57+crust.a*.23)*(1.-fissure);
    float t=coal.r-.16+(warmth-.46)*(.30+draft*.61)+.20*(draft-.65);
    t+=fissure*(.23+.62*history.a)-mantle*.16;
    vec3 color=vec3(.034,.019,.027)+vec3(.84,.19,.075)*smoothstep(.025,.75,t)
       +vec3(.25,.57,.23)*smoothstep(.47,.99,t)+vec3(.0,.31,.45)*smoothstep(.79,1.12,t);
    color+=coal.g*vec3(.39,.33,.31)*smoothstep(-.22,.54,t)*(1.-fissure)*(.44+history.b*1.6);
    vec3 powder=vec3(.48,.38,.32)*(.25+.81*coal.g+.28*warmth);
    color=mix(color,powder,mantle*.73);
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
