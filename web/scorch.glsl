// One strip per original log. X wraps around the trunk, Y follows the grain.
// Broken pieces still update their part of the same strip.
uniform sampler2D history,gas,profile;
uniform vec4 centers[12],axes[12],firstCut[12],secondCut[12],strips[12];
uniform float fresh[12], sections[12], elapsed, burnSeconds, bed;
uniform float roundingPhase;
uniform int count;
void main(){
    float slot=floor(screen.y*12.);
    float along=fract(screen.y*12.)-.5;
    for(int i=0;i<12;i++){
        if(i>=count) break;
        vec4 strip=strips[i];
        if(abs(slot-strip.x)>.1) continue;
        float x=along*strip.y-strip.z;
        if(abs(x)>axes[i].w) continue;
        float u=clamp((.5+.5*x/axes[i].w)*sections[i],.5,sections[i]-.5);
        vec4 zone=texture(profile,vec2(u/16.,(float(i)+.5)/12.));
        vec3 axis=axes[i].xyz;
        float theta=6.2831853*(screen.x-.5)-strip.w;
        vec3 dir=firstCut[i].xyz*cos(theta)+cross(firstCut[i].xyz,axis)*sin(theta);
        float radius=centers[i].w*zone.r*min(1.05,min(
            firstCut[i].w/max(.1,dot(firstCut[i].xyz,dir)),
            secondCut[i].w/max(.1,dot(secondCut[i].xyz,dir))));
        vec3 p=centers[i].xyz+axis*x+dir*radius;
        vec3 cell=(p-origin)/dx;
        float contact=interp(gas,cell+dir*.96).a;
        float plume=interp(gas,cell+dir*2.35).a;
        float coal=bed*exp2(-p.x*p.x*1.35-p.z*p.z*3.-2.*max(p.y-.3,0.))*(.67-.33*dir.y);
        float flux=clamp(.84*contact+.57*plume+.56*coal,0.,1.);
        vec4 prev=texelFetch(history,ivec2(gl_FragCoord.xy),0);
        if(fresh[i]>.5) {
            // Warm starts already have a partly burned stack. New fuel enters cold.
            float mature=zone.b;
            prev=vec4(flux*mature,mature*(.59+.41*flux),mature*(1.-zone.a),0.);
        }
        float heat=mix(prev.r,flux,1.-exp(-elapsed*(flux>prev.r?4.1:1.04)));
        float dry=zone.b*zone.b;
        // Rotate the rounding threshold across cells and updates. A slow burn
        // often adds less than half a byte of carbon per frame.
        float threshold=fract(dot(gl_FragCoord.xy,vec2(.754877666,.569840296))+roundingPhase);
        float toast=coal*smoothstep(.12,.49,zone.b)*(1.-smoothstep(.02,.55,zone.g));
        float rate=burnSeconds*(dry*(.008+.56*heat*heat)+.14*toast);
        float growth=(1.-prev.g)*(1.-exp(-rate));
        float carbon=prev.g+floor(growth*255.+threshold)/255.;
        float average=rate>.001 ? 1.-growth/rate : prev.g+.5*growth;
        float ash=round(prev.b*255.)*255.+round(prev.a*255.);
        ash=min(65025.,ash+floor(65025.*burnSeconds*.0047*dry*average*heat+threshold));
        gl_FragColor=vec4(heat,carbon,floor(ash/255.)/255.,mod(ash,255.)/255.);
        return;
    }
    gl_FragColor=vec4(0.);
}
