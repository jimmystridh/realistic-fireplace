vec3 emberColor(sampler2D lit,vec2 screen){
    float level=log2(float(textureSize(lit,0).y)/720.);
    vec3 c=textureLod(lit,screen,.55+level).rgb;
    vec3 aura=textureLod(lit,screen,3.8+level).rgb;
    vec3 haze=textureLod(lit,screen,6.1+level).rgb;
    vec2 uv=screen*2.-1.;
    c+=aura*vec3(.17,.22,.24)+haze*vec3(.115,.098,.127);
    c=mix(c,1.-.24*exp(-max(c-.76,0.)/.24),step(.76,c));
    return c*(1.-.23*dot(uv,uv));
}
