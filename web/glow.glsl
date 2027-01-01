varying vec2 screen;
uniform sampler2D relief,heat,lit;
uniform float draft,exposure,blend;
void main(){
#ifdef SHADE
    vec4 coal=texture(relief,screen);
    vec2 history=texture(heat,coal.ba).rg;
    float warmth=mix(history.r,history.g,blend);
    float t=coal.r-.16+(warmth-.46)*(.30+draft*.61)+.20*(draft-.65);
    vec3 color=vec3(.039,.017,.041)+vec3(.62,.219,.146)*smoothstep(.025,.75,t)
       +vec3(.38,.44,.28)*smoothstep(.47,.99,t)+vec3(.0,.31,.45)*smoothstep(.79,1.12,t);
    color+=coal.g*vec3(.36,.275,.35)*smoothstep(-.22,.54,t);
    if(coal.b==0.) color=vec3(.042,.021,.029)+coal.r*vec3(.222,.085,.116)*(.64+.55*coal.g);
    gl_FragColor=vec4(color,1.);
#else
    float level=log2(float(textureSize(lit,0).y)/720.);
    vec3 c=textureLod(lit,screen,.48+level).rgb;
    vec3 aura=textureLod(lit,screen,3.8+level).rgb;
    vec3 haze=textureLod(lit,screen,6.1+level).rgb;
    vec2 uv=screen*2.-1.;
    c+=aura*vec3(.16,.22,.28)+haze*vec3(.115,.098,.127);
    c=mix(c,1.-.24*exp(-max(c-.76,0.)/.24),step(.76,c));
    gl_FragColor=vec4(c*exposure*(1.-.23*dot(uv,uv)),1.);
#endif
}
