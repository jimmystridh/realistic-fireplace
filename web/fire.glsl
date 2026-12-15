uniform highp sampler3D grain;
uniform sampler2D hearth, state;
uniform float time,strength,steps,lag;
uniform mat4 inverseView;
uniform vec3 eye;

vec3 flame(vec3 p){
    vec3 grid=(p-origin)/dx;
    vec4 gas=interp(state,grid);
    if(gas.a<.055) return vec3(0.);
    vec3 v=(gas.rgb-128./255.)*8.;
    vec3 q=p;
    q.y-=time*1.64;
    vec4 roll=texture(grain,q*vec3(5.5,2.4,1.8)/64.)-.5;
    vec4 fold=texture(grain,(q*vec3(13.,4.7,3.)+roll.xyz*1.4)/64.)-.5;
    vec4 detail=texture(grain,(q*vec3(35.,11.,6.)+fold.xyz*1.1)/64.)-.5;
    vec3 shift=roll.xyz*.188+fold.xyz*.088+detail.xyz*.026;
    vec3 back=grid+(shift-v*lag)/dx;
    float temp=interp(state,back).a;
    float heat=temp+.109*fold.w+.052*detail.w+.109*roll.w;
    float excess=heat-(.556-.14*strength);
    float shell=1.-smoothstep(.003,.051,abs(excess-.022));
    float core=smoothstep(.017,.414,excess);
    float burn=smoothstep(-.009,.013,excess);
    float energy=burn*(.18+.73*shell+1.25*core+.21*detail.y);
    vec3 color=vec3(1.,.108+.28*core,.012+.14*core*core);
    return color*energy*smoothstep(.044,.12,gas.a)*(.11+.89*smoothstep(.18,.75,p.y));
}

void main(){
    float zStop=max(-.68,texture2D(hearth,screen).a*3.-1.8);
    vec4 farPoint=inverseView*vec4(screen*2.-1.,1.,1.);
    vec3 dir=normalize(farPoint.xyz/farPoint.w-eye);
    vec3 ray=dir/(-dir.z);
    vec3 start=eye+ray*(eye.z-.68);
    vec3 light=vec3(0.);
    if(abs(start.x)<1.53 && zStop<.68){
        float dz=(.68-zStop)/steps;
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        vec3 p=start+ray*(dz*mix(.5,jitter,.58));
        for(int i=0;i<64;i++){
            if(float(i)>=steps) break;
            light+=flame(p);
            p+=ray*dz;
        }
        light*=dz*8.35;
    }
    gl_FragColor=vec4(sqrt(light*.28),1.);
}
