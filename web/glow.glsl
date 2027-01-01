varying vec2 screen;
uniform sampler2D relief,heat,lit;
uniform float draft,exposure;
void main(){
#ifdef SHADE
    vec4 coal=texture(relief,screen);
    float oxygen=texture(heat,coal.ba).r;
    float t=coal.r-.16+(oxygen-.46)*(.46+draft*.81)+.23*(draft-.65);
    vec3 color=vec3(.047,.023,.049)+vec3(.84,.22,.115)*smoothstep(.011,.81,t)
       +vec3(.26,.45,.21)*smoothstep(.47,1.02,t)+vec3(.0,.26,.54)*smoothstep(.82,1.21,t);
    color+=coal.g*vec3(.37,.226,.255)*smoothstep(-.32,.68,t);
    if(coal.r==0. && coal.b==0.) color=vec3(.023,.011,.021);
    gl_FragColor=vec4(color,1.);
#else
    float level=log2(float(textureSize(lit,0).y)/720.);
    vec3 c=textureLod(lit,screen,.72+level).rgb;
    vec3 aura=textureLod(lit,screen,3.8+level).rgb;
    vec3 haze=textureLod(lit,screen,6.1+level).rgb;
    vec2 uv=screen*2.-1.;
    c+=aura*aura*vec3(.22,.37,.31)+haze*vec3(.22,.18,.25);
    gl_FragColor=vec4(c*exposure*(1.-.26*dot(uv,uv)),1.);
#endif
}
