uniform sampler2D hearth, fire;
uniform mat4 inverseView;
uniform vec3 eye;
uniform float lod;

vec3 viewRay(vec2 uv){
    vec4 farPoint=inverseView*vec4(uv*2.-1.,1.,1.);
    return farPoint.xyz/farPoint.w-eye;
}
vec3 surfacePoint(vec3 dir,float depth){
    return eye+dir*((depth*3.-1.8-eye.z)/dir.z);
}
vec3 toCoalBed(vec3 p){
    return vec3(-p.x*.46-.039,.132-p.y,.51-p.z);
}
