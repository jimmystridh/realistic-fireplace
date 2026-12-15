uniform sampler2D state, pressure, sources, transported;
uniform highp sampler3D grain;
uniform float time,strength,bed;
uniform vec4 centers[12],axes[12];
uniform float burn[12];
uniform int count;
const vec3 X=vec3(1.,0.,0.), Y=vec3(0.,1.,0.), Z=vec3(0.,0.,1.);
const float dt=1./32.;
const float zero=128./255.;
vec3 velocity(vec4 gas){return (gas.rgb-zero)*8.;}
vec4 gas(vec3 v,float temp){return vec4(v/8.+zero,temp);}

#ifdef SOURCE
void main(){
    vec3 p=origin+cellPosition()*dx;
    float solid=0., release=0.;
    for(int i=0;i<12;i++){
        if(i>=count) break;
        vec3 delta=p-centers[i].xyz;
        vec3 axis=axes[i].xyz;
        float along=dot(delta,axis);
        vec3 radial=delta-axis*along;
        float distanceFromLog=max(length(radial)-centers[i].w,abs(along)-axes[i].w);
        solid=max(solid,1.-smoothstep(-.02,.005,distanceFromLog));
        float surface=1.-smoothstep(.012,.103,distanceFromLog);
        float facing=clamp(.705-radial.y*.84-radial.z*1.04,.24,1.);
        release=max(release,surface*facing*burn[i]);
    }
    float coals=bed*(1.-smoothstep(.18,.32,p.y))*exp2(-p.x*p.x*2.7-p.z*p.z*9.);
    float seam=texture(grain,p*vec3(7.5,4.,7.)/64.).a;
    float rear=1.-smoothstep(-.33,.16,p.z);
    float pores=smoothstep(.22,.82,seam);
    float supply=max(coals*.44,release*(.21+1.16*pores)*exp2(-1.75*p.x*p.x)*(.88+.448*rear));
    gl_FragColor=vec4(supply,solid,0.,1.);
}
#endif

#ifdef ADVECT
void main(){
    vec3 cell=cellPosition();
    vec3 p=origin+cell*dx;
    vec2 source=texture(sources,gl_FragCoord.xy/(dims.xy*6.)).rg;
    vec3 back=cell-velocity(readCell(state,cell))*(dt/dx);
    vec4 prev=interp(state,back);
    #ifdef TRANSPORT
    gl_FragColor=prev;
    return;
    #else
    // Reverse the transport step to estimate and compensate for numerical diffusion.
    float reverse=interp(transported,cell+velocity(prev)*(dt/dx)).a;
    float correction=.44*(readCell(state,cell).a-reverse);
    prev.a+=clamp(correction,-.085,.085)*smoothstep(.012,.13,prev.a);
    #endif
    vec3 v=velocity(prev);
    vec4 eddy=texture(grain,(p*vec3(4.,3.,4.)-vec3(.48,3.8,.22)*time)/64.)-.5;
    vec4 fine=texture(grain,(p*vec3(8.,6.,8.)-vec3(-.69,7.8,.66)*time)/64.)-.5;
    float heat=max(0.,prev.a-dt*(.41-.27*strength+.37*prev.a));
    float emission=source.r*(.71+.52*strength)*max(.18,1.+1.68*eddy.w+.93*fine.w);
    heat=min(1.,max(heat,emission));
    // Buoyancy accelerates the plume. A small inward draft entrains cool air.
    v+=dt*(vec3(-p.x*.66,.89+heat*(9.+strength*5.),-p.z*1.72)
        +(eddy.xyz*15.+fine.xyz*10.)*(.32+heat));
    v*=1.-dt*(.52+length(v)*.49);
    v.y=max(v.y,.15+emission*.71);
    float open=1.-source.g;
    if(cell.y<1.){v=vec3(0.,.36,0.);heat=0.;}
    gl_FragColor=gas(v*open,heat*open);
}
#endif

#ifdef DIVERGENCE
void main(){
    vec3 c=cellPosition();
    vec3 x=velocity(readCell(state,c+X))-velocity(readCell(state,c-X));
    vec3 y=velocity(readCell(state,c+Y))-velocity(readCell(state,c-Y));
    vec3 z=velocity(readCell(state,c+Z))-velocity(readCell(state,c-Z));
    float div=.5*(x.x+y.y+z.z);
    gl_FragColor=vec4(zero,zero+div*.125,0.,1.);
}
#endif

float phi(vec3 c){return (readCell(pressure,c).r-zero)*8.;}
#ifdef JACOBI
void main(){
    vec3 c=cellPosition();
    float div=readCell(pressure,c).g;
    float sum=phi(c-X)+phi(c+X)+phi(c-Y)+phi(c+Y)+phi(c-Z)+phi(c+Z);
    gl_FragColor=vec4(zero+(sum*.125-(div-zero))/6.,div,0.,1.);
}
#endif

#ifdef PROJECT
void main(){
    vec3 c=cellPosition();
    vec3 grad=vec3(phi(c+X)-phi(c-X),phi(c+Y)-phi(c-Y),phi(c+Z)-phi(c-Z))*.5;
    vec4 a=readCell(state,c);
    float open=1.-readCell(sources,c).g;
    gl_FragColor=gas((velocity(a)-grad)*open,a.a);
}
#endif
