// Each tile is one xy plane. One grid cell is 4 cm wide.
varying vec2 screen;
const vec3 dims=vec3(80.,64.,36.);
const vec3 origin=vec3(-1.6,0.,-.72);
const float dx=.04;
const float deflectionScale=1.6;
vec2 tile(vec2 xy, float z){
    return (xy/dims.xy+vec2(mod(z,6.),floor(z/6.)))/6.;
}
vec3 cellPosition(){
    vec2 pixel=floor(screen*dims.xy*6.)+.5;
    vec2 ij=floor(pixel/dims.xy);
    return vec3(mod(pixel,dims.xy),dot(ij,vec2(1.,6.))+.5);
}
vec4 readCell(sampler2D field,vec3 p){
    p=clamp(p,vec3(.5),dims-.5);
    return texture(field,tile(p.xy,floor(p.z)));
}
vec4 interp(sampler2D field,vec3 p){
    p=clamp(p,vec3(.5),dims-.501);
    float z=floor(p.z-.5);
    return mix(texture(field,tile(p.xy,z)),texture(field,tile(p.xy,z+1.)),p.z-.5-z);
}
// Nearby pores vent together for longer than an individual eddy lasts.
float vaporFeed(highp sampler3D field,vec3 p,float time){
    vec2 pocket=texture(field,(p*vec3(8.15,1.52,2.7)+time*vec3(.39,-1.62,1.9))/64.).rg;
    return smoothstep(.22,.74,pocket.x+.33*(pocket.y-.5));
}
