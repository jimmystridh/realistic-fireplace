uniform sampler2D state, pressure, sources, transported;
// Vapor, oxygen deficit, incandescent soot and reaction rate travel with the gas.
uniform sampler2D species, movedSpecies;
#if defined(ADVECT) || defined(PROJECT)
layout(location=1) out vec4 products;
#endif
uniform highp sampler3D grain;
uniform float time,strength,bed;
uniform vec4 centers[12],axes[12],firstCut[12],secondCut[12];
uniform sampler2D profile;
uniform vec4 strips[12];
uniform float seeds[12];
uniform float sections[12];
uniform int count;
const vec3 X=vec3(1.,0.,0.), Y=vec3(0.,1.,0.), Z=vec3(0.,0.,1.);
const float dt=1./32.;
const float zero=128./255.;
const float reactionScale=5.5;
const float expansionPerFuel=.76;
vec3 velocity(vec4 gas){return (gas.rgb-zero)*8.;}
vec4 gas(vec3 v,float temp){return vec4(v/8.+zero,temp);}

#ifdef EXPOSE
// Pack mixture, oxygenated reaction, luminous soot and squared temperature.
// Average along local flow before ray marching so folds stay sharp across it.
vec4 lightSample(vec4 m,float heat){
    return vec4((m.g+1.6*m.r+.55*m.b)/3.2,m.a*(1.-m.g),m.b+.51*m.a,heat*heat);
}
vec4 readLight(vec3 p){
    return lightSample(interp(species,p),interp(state,p).a);
}
void main(){
    vec3 c=cellPosition();
    vec4 gasCell=readCell(state,c);
    vec4 fields=lightSample(readCell(species,c),gasCell.a);
    float lift=smoothstep(.61,1.52,c.y*dx);
    if(gasCell.a>.013 && lift>0.){
        vec3 v=velocity(gasCell);
        // Average lateral motion over 28 cm so a small eddy in the
        // center does not cut across a longer, slanted flame.
        vec3 draft=velocity(readCell(state,c-Y*3.5))+velocity(readCell(state,c+Y*3.5));
        vec3 side=(2.*v+draft)*.25;
        vec3 reach=vec3(side.x*1.48,v.y,side.z*.68)*(.038/dx)*lift;
        vec4 inner=readLight(c+reach*.5)+readLight(c-reach*.5);
        vec4 outer=readLight(c+reach)+readLight(c-reach);
        fields=fields*.30+inner*.225+outer*.125;
    }
    fields.a=sqrt(fields.a);
    gl_FragColor=fields;
}
#endif

#ifdef SOURCE
layout(location=1) out vec4 smokeSource;
uniform sampler2D drying;
uniform float gratePitch;
uniform vec4 endPorts[24];
void main(){
    vec3 p=origin+cellPosition()*dx;
    float solid=0., release=0., endFlow=0.;
    float fumes=0.;
    vec2 deflection=vec2(0.);
    for(int i=0;i<12;i++){
        if(i>=count) break;
        vec3 delta=p-centers[i].xyz;
        vec3 axis=axes[i].xyz;
        float along=dot(delta,axis);
        vec3 radial=delta-axis*along;
        float extent=axes[i].w;
        if(abs(along)>extent+.11||dot(radial,radial)>.14) continue;
        float section=clamp((.5+.5*along/extent)*sections[i],.5,sections[i]-.5);
        vec2 fuel=texture(profile,vec2(section/16.,(float(i)+.5)/12.)).rg;
        float radius=centers[i].w*fuel.r;
        vec4 plane=vec4(radial,-radius);
        float cuts=max(dot(plane,firstCut[i]),dot(plane,secondCut[i]));
        float distanceFromLog=max(cuts,max(length(radial)-radius*1.05,abs(along)-extent));
        solid=max(solid,1.-smoothstep(-.02,.005,distanceFromLog));
        // A rising sheet takes the shorter route around a log. The
        // projected axis ends at the cut, so the flow can turn past it.
        if(distanceFromLog<.10){
            float t=dot(delta.xz,axis.xz)/max(.001,dot(axis.xz,axis.xz));
            vec2 side=delta.xz-axis.xz*clamp(t,-extent,extent);
            float reach=(.10-distanceFromLog)*inversesqrt(dot(side,side)+.0016);
            deflection+=side*reach;
        }
        // The freshly exposed end grain feeds a narrow stream just outside the cut.
        if(abs(along)>extent-.11){
            int side=along>0.?1:0;
            vec4 port=endPorts[2*i+side];
            vec3 jet=p-port.xyz-axis*sign(along)*dx;
            endFlow+=port.w*(1.-smoothstep(.0,.009,dot(jet,jet)));
        }
        float surface=1.-smoothstep(.011,.096,distanceFromLog);
        float facing=clamp(.72-radial.y*.4-radial.z*.75,.29,1.);
        if(surface>0.){
            // The pore field moves and rotates with the wood. Each broken end
            // keeps the grain coordinates it had before the split.
            vec3 side=firstCut[i].xyz;
            vec3 wood=vec3(along+strips[i].z,dot(radial,side),dot(radial,cross(axis,side)));
            vec3 grainPoint=wood*vec3(6.8,2.1,4.4)/64.+seeds[i];
            float seam=.73*texture(grain,grainPoint).a+.27*texture(grain,grainPoint*2.37).g;
            float pores=smoothstep(.255,.745,seam);
            float damp=texture(drying,vec2(section/16.,(float(i)+.5)/12.)).r;
            fumes=max(fumes,damp*surface*pores*pores*smoothstep(-.05,.08,radial.y));
            release=max(release,surface*facing*fuel.g*(.30+.87*pores*pores));
        }
    }
    float coals=bed*(1.-smoothstep(.18,.32,p.y))*exp2(-p.x*p.x*2.7-p.z*p.z*9.);
    float rear=1.-smoothstep(-.33,.16,p.z);
    float draftLimit=1.-.47*smoothstep(1.05,1.52,p.y);
    // Trace the local draft back to the grate. Inlets between the bars
    // converge toward the offset flue as the air rises through the stack.
    float climb=smoothstep(.18,1.,p.y);
    float intake=p.x+climb*(.25*p.x+.35);
    float channel=sin(intake*3.141593/gratePitch);
    float inflow=.57+1.08*channel*channel;
    float chimney=p.x+.34;
    float stack=release*draftLimit*exp2(-3.35*chimney*chimney)*(.856+.683*rear)*inflow;
    float vent=exp2(-10.*(p.z-.41)*(p.z-.41)-2.84*p.x*p.x);
    float supply=max(coals*.55,stack+release*vent*.095*(1.-smoothstep(.42,.93,p.y)));
    gl_FragColor=vec4(supply+.34*endFlow,solid,zero+clamp(deflection,vec2(-.3),vec2(.3))*deflectionScale);
    smokeSource=vec4(fumes,0.,0.,1.);
}
#endif

#ifdef SMOKE
uniform sampler2D smokeSource,previousSmoke;
void main(){
    vec3 c=cellPosition();
    vec4 flow=readCell(state,c);
    vec3 v=velocity(flow);
    v.y=max(.34,v.y);
    vec3 back=c-v*dt/dx;
    float density=back.y<1.?0.:interp(previousSmoke,back).r;
    float vapor=readCell(smokeSource,c).r;
    float feed=smoothstep(.34,.81,vaporFeed(grain,origin+c*dx,time*.53));
    density+=vapor*feed*dt*5.;
    density*=exp(-dt*(.83+18.*flow.a))*(1.-readCell(sources,c).g);
    gl_FragColor=vec4(min(1.,density),0.,0.,1.);
}
#endif

#if defined(FLUX) || defined(ADVECT)
// One texel per horizontal slice through the top of the stack.
const float baseRow=14., rows=16., fluxRange=512.;
#endif

#ifdef FLUX
void main(){
    float sum=0.;
    float level=baseRow+screen.y*rows;
    // Sample at the center of each 4x4 patch. Weight fast, hot cores
    // more heavily than the broad current of warm air around them.
    for(float x=10.;x<72.;x+=4.)for(float z=6.;z<32.;z+=4.){
        vec4 field=interp(state,vec3(x,level,z));
        sum+=max(0.,velocity(field).y)*field.a*field.a;
    }
    gl_FragColor=vec4(sum*16./fluxRange,0.,0.,1.);
}
#endif

#ifdef ADVECT
uniform sampler2D updraft;
float cooling(float heat,float height,float air){
    // The plume draws in more cool air as the flow through the stack
    // increases. Above the logs use the draft at the top of the stack.
    float slice=(clamp(height,.75,1.08)/dx-baseRow)/rows;
    float flux=texture(updraft,vec2(.5,slice)).r*fluxRange;
    float capacity=66.+80.*strength;
    float exchange=clamp(flux/capacity-1.,-.35,1.6);
    float loss=.19+.306*heat+.284*heat*heat;
    loss=max(loss*.33,loss+3.5*heat*exchange*smoothstep(.45,.81,height));
    loss+=.42*smoothstep(.97,1.77,height)+1.38*smoothstep(1.81,2.3,height);
    // Oxygen depletion is a proxy for how little fresh air has mixed
    // into the plume. The sheltered core stays hot longer than the edges.
    float shield=smoothstep(.04,.44,1.-air);
    return loss*mix(1.,1.11-.36*shield,smoothstep(.95,1.45,height));
}
void main(){
    vec3 cell=cellPosition();
    vec3 p=origin+cell*dx;
    vec2 source=texture(sources,gl_FragCoord.xy/(dims.xy*6.)).rg;
    #ifdef TRANSPORT
    vec3 midpoint=cell-velocity(readCell(state,cell))*(.5*dt/dx);
    vec3 back=cell-velocity(interp(state,midpoint))*(dt/dx);
    gl_FragColor=interp(state,back);
    products=interp(species,back);
    #else
    vec4 prev=readCell(transported,cell);
    vec4 mixture=readCell(movedSpecies,cell);
    // Reverse the transport step to estimate numerical diffusion near the flame front.
    vec3 midpoint=cell+velocity(prev)*(.5*dt/dx);
    vec3 forward=cell+velocity(interp(transported,midpoint))*(dt/dx);
    float error=readCell(state,cell).a-interp(transported,forward).a;
    prev.a+=clamp(.42*error,-.07,.07)*smoothstep(.012,.13,prev.a);
    vec4 residual=readCell(species,cell)-interp(movedSpecies,forward);
    mixture+=clamp(.39*residual,vec4(-.064),vec4(.064))*smoothstep(vec4(.006),vec4(.12),mixture);
    vec3 v=velocity(prev);
    vec4 eddy=texture(grain,(p*vec3(7.3,2.25,6.)-vec3(.83,7.2,6.1)*time)/64.)-.5;
    vec4 fine=texture(grain,(p*vec3(10.,3.1,8.)-vec3(-1.26,4.3,-10.7)*time)/64.)-.5;
    float feed=vaporFeed(grain,p,time);
    float release=source.r*(.389+.625*strength)*(.681+.884*feed)*max(.2,1.+1.06*eddy.w+.93*fine.w);
    float fuel=min(1.,mixture.r+dt*release*8.6);
    float air=1.-mixture.g*exp(-dt*(1.9+1.1*length(v.xz)));
    float ignition=smoothstep(.03,.25,prev.a+.85*release);
    float reaction=min(fuel,air*.66)*ignition*(1.-exp(-dt*(6.4+5.6*air)));
    fuel-=reaction;
    air=max(0.,air-reaction*1.42);
    float soot=mixture.b*exp(-dt*(1.1+2.85*air))+reaction*(.64+1.15*(1.-air));
    // As combustion products expand, the soot thins and the gas cools.
    float expansion=expansionPerFuel*reaction;
    soot*=exp(-expansion);
    float heat=(max(prev.a,release*.53)+reaction*.88)*exp(-.33*expansion);
    heat=clamp(heat-dt*cooling(heat,p.y,air),0.,1.);
    // The warm exhaust entrains fresh air through gaps between the logs.
    float draft=texture(grain,vec3(p.x*.011,time*.043,p.y*.009)).r-.5;
    vec3 crosswind=texture(grain,(p*vec3(4.4,2.1,3.8)-vec3(1.43,6.6,1.9)*time)/64.).xyz-.5;
    float draw=draft*1.01-.54*smoothstep(.59,1.14,p.y);
    // The hot core accelerates above the wood. Higher up, entrained
    // air slows the climb and the surrounding gas carries the tips.
    float jet=smoothstep(.55,.91,p.y)*(1.-smoothstep(1.05,1.67,p.y));
    float lift=.81+heat*(11.1+strength*4.+20.*jet*smoothstep(.06,.48,heat));
    vec3 stirring=(eddy.xyz*12.2+fine.xyz*13.)*vec3(1.22,1.,1.);
    v+=dt*(vec3(draw-p.x*.69,lift,-p.z*1.62)
        +(stirring+crosswind*vec3(6.,3.,5.))*(.25+heat));
    v*=1.-dt*(.5+length(v)*.45);
    v.y=max(v.y,.21+min(release,1.)*.61);
    float open=1.-source.g;
    if(cell.y<1.){gl_FragColor=gas(vec3(0.,.36,0.),0.);products=vec4(0.);return;}
    products=clamp(vec4(fuel,1.-air,soot,reaction*reactionScale),0.,1.)*open;
    gl_FragColor=gas(v*open,heat*open);
    #endif
}
#endif

#ifdef DIVERGENCE
void main(){
    vec3 c=cellPosition();
    vec3 x=velocity(readCell(state,c+X))-velocity(readCell(state,c-X));
    vec3 y=velocity(readCell(state,c+Y))-velocity(readCell(state,c-Y));
    vec3 z=velocity(readCell(state,c+Z))-velocity(readCell(state,c-Z));
    // Pressure projection must leave room for newly burned gas. Convert
    // fractional volume growth per step to a velocity across one cell.
    float reaction=readCell(species,c).a/reactionScale;
    float div=.5*(x.x+y.y+z.z)-expansionPerFuel*reaction*(dx/dt);
    vec3 curl=.5*vec3(y.z-z.y,z.x-x.z,x.y-y.x);
    gl_FragColor=vec4(zero,zero+div*.125,length(curl)*.25,1.);
}
#endif

float phi(vec3 c){return (readCell(pressure,c).r-zero)*8.;}
#ifdef JACOBI
void main(){
    vec3 c=cellPosition();
    vec2 residual=readCell(pressure,c).gb;
    float sum=phi(c-X)+phi(c+X)+phi(c-Y)+phi(c+Y)+phi(c-Z)+phi(c+Z);
    gl_FragColor=vec4(zero+(sum*.125-(residual.x-zero))/6.,residual,1.);
}
#endif

#ifdef PROJECT
void main(){
    vec3 c=cellPosition();
    // The pressure iterations preserve curl magnitude in blue. Reuse those
    // taps to restore circulation lost to numerical diffusion.
    vec2 x=readCell(pressure,c+X).rb-readCell(pressure,c-X).rb;
    vec2 y=readCell(pressure,c+Y).rb-readCell(pressure,c-Y).rb;
    vec2 z=readCell(pressure,c+Z).rb-readCell(pressure,c-Z).rb;
    vec3 grad=4.*vec3(x.x,y.x,z.x);
    vec3 spinGrad=vec3(x.y,y.y,z.y);
    vec3 u=readCell(state,c+X).rgb-readCell(state,c-X).rgb;
    vec3 v=readCell(state,c+Y).rgb-readCell(state,c-Y).rgb;
    vec3 w=readCell(state,c+Z).rgb-readCell(state,c-Z).rgb;
    vec3 curl=4.*vec3(v.z-w.y,w.x-u.z,u.y-v.x);
    vec3 confinement=cross(spinGrad,curl)*(.37/max(.018,length(spinGrad)));
    vec4 a=readCell(state,c);
    float open=1.-readCell(sources,c).g;
    gl_FragColor=gas((velocity(a)-grad+confinement*min(1.,a.a*3.))*open,a.a);
    products=readCell(species,c);
}
#endif
