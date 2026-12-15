uniform sampler2D sources, probes;
uniform mat4 viewProjection;
float visibility(vec3 p,vec3 ray){
    float shade=0.;
    for(int step=1;step<=8;step++){
        vec3 c=(p+ray*(float(step)/9.)-origin)/dx;
        shade+=readCell(sources,c).g;
    }
    return exp(-shade*.89);
}

void main(){
    vec3 p=surfacePoint(viewRay(screen),textureLod(hearth,screen,0.).a);
    vec3 light=vec3(0.);
    for(int i=0;i<6;i++){
        vec4 probe=texelFetch(probes,ivec2(i%3,i/3),0);
        if(probe.a<.01) continue;
        vec3 ray=probe.xyz*dims*dx+origin-p;
        float intensity=probe.a*visibility(p,ray)/(.19+dot(ray,ray));
        light+=normalize(ray)*intensity;
    }
    float exposed=p.y<.235?1.:visibility(p,toCoalBed(p));
    // Gather the light of nearby visible folds. Intersect the sampled
    // view ray with the wood to keep the near and far sides separate.
    vec3 local=vec3(0.);
    if(p.y<1.46 && abs(p.x)<1.56 && p.z>-.7){
        for(int i=0;i<8;i++){
            float a=float(i)*2.39996;
            float radius=.12+.041*float(i);
            vec3 neighbor=p+vec3(cos(a),sin(a),0.)*radius;
            vec4 clip=viewProjection*vec4(neighbor,1.);
            vec2 uv=clip.xy/clip.w*.5+.5;
            if(any(notEqual(uv,clamp(uv,0.,1.)))) continue;
            float hot=textureLod(fire,uv,lod+3.46+.18*float(i)).r;
            float back=textureLod(hearth,uv,0.).a*3.-1.8;
            neighbor=mix(eye,neighbor,(clamp(back+.095,-.08,.7)-eye.z)/(p.z-eye.z));
            vec3 ray=neighbor-p;
            float open=1.-readCell(sources,(p+ray*.5-origin)/dx).g;
            local+=ray*inversesqrt(.001+dot(ray,ray))*hot*open/(.06+dot(ray,ray));
        }
    }
    gl_FragColor=vec4(.5+clamp(light+local*1.29,-10.,10.)*.05,exposed);
}
