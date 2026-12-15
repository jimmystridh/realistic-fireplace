varying vec3 world, local, norm;
varying float kind,seed;
uniform highp sampler3D grain;
uniform float birch,charring,remaining;
float n(vec3 p){return texture(grain,p/64.).r;}
float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
}
vec3 cell(vec2 p){
    vec2 grid=floor(p);
    vec2 u=fract(p);
    vec3 d=vec3(3.,3.,0.);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
        vec2 shift=vec2(i,j);
        float s=hash(grid+shift);
        vec2 v=shift+.20+.60*vec2(s,hash(grid+shift+53.1))-u;
        float dist=dot(v,v);
        if(dist<d.x) d=vec3(dist,d.x,s);
        else d.y=min(d.y,dist);
    }
    return vec3(sqrt(d.y)-sqrt(d.x),sqrt(d.x),d.z);
}
void main(){
    vec3 p=world;
    vec3 normal=normalize(norm);
    vec3 q=local+seed;
    float a=n(q*6.), b=n(q*19.), c=n(q*57.), d=n(q*148.), e=n(q*372.);
    float f=.37*a+.28*b+.18*c+.11*d+.06*e;
    vec3 albedo=vec3(.05);
    vec3 emission=vec3(0.);
    float bump=0.;
    float ash=0.;
    float ao=1.;
    if(kind<.5){
        vec2 u=vec2(local.x,atan(local.y,local.z)*.2)+seed;
        vec2 uv=u*vec2(6.6,10.)+vec2(b*.39+c*.2+d*.1+e*.047,a*.4+b*.12+c*.06+d*.047+e*.03);
        vec3 chips=cell(uv), small=cell(uv*vec2(2.5,1.9));
        float lines=n(q*vec3(12.,164.,164.))+.52*n(q*vec3(43.,513.,513.));
        float split=n(q*vec3(3.,72.,72.));
        float groove=min(chips.x,small.x*.65+.045);
        float rim=smoothstep(.00,.2,groove);
        float heat=1.03-.32*abs(p.x)-.24*abs(p.z)-.48*normal.y+2.32*(f-.5);
        float charred=charring*smoothstep(.07,.82,heat);
        float fissure=1.-smoothstep(.0,.058+.035*d,chips.x);
        float glowing=charring*charring*smoothstep(.86,1.49,heat+(1.-remaining)*.28);
        float fine=(1.-smoothstep(.0,.046,small.x))*smoothstep(.43,.86,b)*.52;
        float coal=glowing*(.35+.65*c)*(.9*fissure+fine+.20*(1.-rim)+.067);
        coal+=smoothstep(.5,.91,split)*smoothstep(.45,.82,f)*glowing;
        emission=vec3(1.56*pow(coal,.66),.82*coal*coal,.078*coal*coal);
        ash=charring*smoothstep(.46,.79,f+.11*chips.z+.11*d-.16*glowing+.24*birch);
        vec3 wood=mix(vec3(.48,.26,.12),vec3(.89,.73,.60),birch);
        albedo=mix(wood,vec3(.168,.126,.088),charred);
        albedo+=vec3(.39,.36,.33)*ash*(1.+birch*.72);
        albedo+=vec3(.32,.3,.28)*(1.-smoothstep(.0,.32,remaining))*(c+d*.48);
        albedo*=.36+.56*lines+.48*(chips.z-.5)+.46*(d-.5)+.62*(e-.5);
        ao=mix(.81+.19*lines,.10+.90*rim,charring);
        bump=charring*(.015*rim+.009*chips.z+.005*small.z)+.005*lines+.009*split+.003*e+.002*d;
        if(abs(dot(normal,vec3(1.,0.,0.)))>.87){
            float rings=.5+.5*sin(length(local.yz)*370.+4.*b);
            albedo*=.55+rings*.22;
        }
    } else if(kind<1.5){
        float heat=clamp(1.04-abs(p.x)*.57-max(0.,p.z)*.67+.99*(seed-.5)+2.37*(f-.5)+.28*(e-.5),0.,1.);
        emission=vec3(1.36*pow(heat,1.75),.76*pow(heat,4.),.28*pow(heat,7.));
        albedo=vec3(.07,.061,.052)+vec3(.48,.46,.44)*smoothstep(.44,.67,f)*d;
        bump=.014*c+.006*d+.004*e;
        ao=.22+.78*smoothstep(-.05,.10,local.y+.036);
    } else if(kind<2.5){
        vec2 tile=vec2(p.x+p.z,p.y)*vec2(1.85,4.6);
        tile+=vec2(.042,.083)*(f-.5)+vec2(.033,.077)*(c+d*.4-.7);
        tile.x+=.5*floor(tile.y);
        float brick=hash(floor(tile));
        vec2 edge=.5-abs(fract(tile)-.5);
        float mortar=smoothstep(.004,.045,min(edge.x*2.,edge.y));
        float soot=smoothstep(.2,.82,f+.28*brick-.19*p.y);
        albedo=mix(vec3(.13,.095,.07),vec3(.44,.205,.097),mortar)*(.12+1.1*soot);
        albedo*=.52+.95*d+.46*(e-.5);
        bump=.017*mortar+.011*b+.006*c+.0015*d+.0005*e;
        ao=.64+.36*mortar;
    } else {
        albedo=vec3(.065,.056,.050)*(.62+d);
        bump=.002*d+.001*e;
    }
    vec3 dx=dFdx(p),dy=dFdy(p);
    vec3 v=cross(dy,normal),w=cross(normal,dx);
    float det=dot(dx,v);
    vec3 grad=sign(det)*(dFdx(bump)*v+dFdy(bump)*w);
    normal=normalize(abs(det)*normal-grad*.39);
    vec3 l=vec3(.0,1.08,-.24)-p;
    l.x*=.57;
    vec3 under=vec3(0.,.28,.14)-p;
    under.x*=.39;
    float top=max(0.,dot(normal,normalize(l)))/(.32+dot(l,l));
    float low=max(0.,dot(normal,normalize(under)))/(.22+dot(under,under));
    vec3 lighting=vec3(.34,.24,.18)+vec3(1.,.66,.35)*top*.82+vec3(1.,.27,.065)*low*.51;
    if(kind>1.5 && kind<2.5) lighting*=.29*(1.-smoothstep(.36,1.95,abs(p.x)))+.035;
    float spec=pow(max(0.,dot(normal,normalize(normalize(l)+vec3(0.,0.,1.)))),15.);
    vec3 rgb=ao*albedo*lighting+ao*spec*vec3(.16,.103,.057)+emission;
    gl_FragColor=vec4(rgb,clamp((p.z+1.8)/3.,0.,1.));
}
