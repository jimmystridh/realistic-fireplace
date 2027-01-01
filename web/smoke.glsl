uniform sampler2D hearth, smoke;
uniform highp sampler3D grain;
uniform mat4 inverseView;
uniform vec3 eye;
uniform float gasTime;
void main(){
    vec4 farPoint=inverseView*vec4(screen*2.-1.,1.,1.);
    vec3 dir=farPoint.xyz/farPoint.w-eye;
    vec3 ray=dir/(-dir.z);
    float stop=max(-.68,textureLod(hearth,screen,0.).a*3.-1.8);
    float stepZ=max(0.,.68-stop)/22.;
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float depth=0.;
    for(int i=0;i<22;i++){
        vec3 p=eye+ray*(eye.z-.68+stepZ*(float(i)+jitter));
        if(abs(p.x)>1.55 || p.y<.14 || p.y>2.48) continue;
        vec3 cell=(p-origin)/dx;
        float density=interp(smoke,cell).r;
        if(density<.001) continue;
        vec3 drift=p-vec3(.04,.57,.03)*gasTime;
        vec3 curl=texture(grain,drift*vec3(6.,3.,5.)/64.).xyz-.5;
        float fold=texture(grain,(drift*vec3(19.,7.,13.)+curl*2.)/64.).r;
        float wisps=interp(smoke,cell+curl*vec3(2.6,.6,1.8)).r;
        depth+=wisps*smoothstep(.22,.74,fold+curl.y*.43)*(1.-smoothstep(1.48,2.4,p.y));
    }
    gl_FragColor=vec4(1.-exp(-depth*stepZ*5.),0.,0.,1.);
}
