uniform sampler2D state, species, surface, irradiance, bedHeat;
uniform vec3 popPoint;
uniform bool onCoals;
uniform sampler2D charcoalView;
uniform sampler2D haze;
uniform highp sampler3D grain;
uniform float time, flash, exposure, bed;

float combustion(vec3 p){
    vec3 c=(p-origin)/dx;
    float heat=interp(state,c).a;
    vec4 m=interp(species,c);
    return smoothstep(.16,.59,heat)*smoothstep(.01,.27,m.a+.95*m.b);
}

vec3 radiance(vec2 p,float bias){
    vec3 s=textureLod(fire,p,bias).rgb;
    return s*s*3.57;
}
void main() {
    vec2 p=screen;
    vec2 size=vec2(textureSize(fire,0));
    vec3 hot=radiance(p,.12);
    if(textureLod(fire,p,4.45).r>.001){
        // Keep the shutter samples close enough to overlap on a thin tongue.
        float drift=textureLod(fire,p,3.15).a*2.-1.;
        float slope=clamp(drift*1.69,-.64,.64);
        vec2 streak=vec2(slope*size.y/size.x,1.)*(.003+.014*smoothstep(.38,.78,p.y));
        int taps=size.y>475.?8:6;
        float weight=1.;
        for(int i=1;i<=8;i++){
            if(i>taps) break;
            float t=float(i)/float(taps);
            vec2 tap=streak*t;
            float w=1.-.77*t*t;
            hot+=(radiance(p+tap,.12)+radiance(p-tap,.12))*w;
            weight+=w*2.;
        }
        hot/=weight;
    }
    hot*=smoothstep(.004,.078,hot.r);
    hot=mix(hot,radiance(p,2.1),.18);
    hot.b+=.076*hot.g/(.46+hot.g);
    vec3 glow=radiance(p,lod+4.);
    vec3 halo=radiance(p,lod+6.6);
    vec3 noise=texture(grain,vec3(p*vec2(8.,5.)-vec2(.13,1.7)*time,time*.018)/64.).rgb-.5;
    vec2 shimmer=texture(grain,vec3(p*vec2(47.,28.)-vec2(.27,9.)*time,time*.5)/64.).rg-.5;
    vec2 offset=shimmer*.003*smoothstep(.03,.5,halo.r)*smoothstep(.54,.77,p.y);
    vec2 uv=p+offset;
    vec4 wood=textureLod(hearth,uv,0.);
    float opacity=texture(haze,uv).r;
    vec3 mist=vec3(.46,.43,.42)+vec3(.38,.16,.05)*sqrt(halo.r);
    if(onCoals && all(equal(wood.rgb,vec3(0.)))){
        vec3 base=emberColor(charcoalView,uv);
        vec4 incident=texture(irradiance,uv);
        float bounce=length(incident.rgb-.5);
        base+=vec3(.41,.19,.075)*bounce*(.24+base.r);
        base=mix(base,mist,opacity);
        vec3 firelight=hot*vec3(2.01,2.01,1.16)+glow*vec3(.095,.023,.019)+halo*vec3(.092,.029,.022);
        base+=sqrt(halo.r)*vec3(.17,.067,.028);
        gl_FragColor=vec4(sqrt(base*base+(1.-exp(-firelight*2.))*(1.-base*base))*exposure,1.);
        return;
    }
    float resolution=log2(float(textureSize(surface,0).y)/540.);
    vec4 material=textureLod(surface,uv,.09+resolution*.23);
    vec2 warm=textureLod(surface,uv,3.+resolution).zw;
    vec2 scatter=textureLod(surface,uv,5.6+resolution).zw;
    vec2 oct=material.xy*2.-1.;
    vec3 normal=vec3(oct,1.-abs(oct.x)-abs(oct.y));
    normal.xy-=sign(oct)*max(0.,-normal.z);
    normal=normalize(normal);
    vec4 incident=texture(irradiance,uv);
    vec3 lights=(incident.rgb-.5)*20.;
    vec3 dir=viewRay(uv);
    vec3 point=surfacePoint(dir,wood.a);
    vec2 bedUV=(point.xz-vec2(0.,.16))/vec2(3.2,1.6)+.5;
    vec4 local=textureLod(bedHeat,bedUV,.6);
    vec4 pool=textureLod(bedHeat,vec2(bedUV.x,.66),3.7);
    float swell=pool.r-.51;
    float flicker=local.g-.48;
    float breath=clamp(1.+swell*3.6+.49*(pool.g-.57)+.26*(local.a-.28),.28,1.98);
    vec3 coals=vec3(-point.x*.46,.24-point.y,.1-point.z);
    float under=max(0.,dot(normal,normalize(coals)))/(.18+dot(coals,coals));
    // A broad pool of incandescent coals under the stack lights the grate
    // and catches the downward-facing ridges of the split wood.
    vec3 embers=toCoalBed(point);
    float emberLight=breath*mix(.47,1.,incident.a)*smoothstep(.03,.44,bed)*exp2(-dot(embers,embers)*4.8);
    float firelight=sqrt(halo.r);
    float bounce=.155+.24*firelight+.041*length(lights)+flash*exp(-2.7*length(point-popPoint));
    vec3 incoming=max(0.,dot(lights,normal))*vec3(.51,.36,.19)
        +under*vec3(.64,.257,.078)*breath*mix(.43,1.,incident.a)+bounce*vec3(1.,.866,.824);
    if(onCoals){
        vec3 bank=textureLod(charcoalView,uv-vec2(0.,.045),4.).rgb;
        float contact=exp(-6.*max(0.,point.y-.19));
        incoming+=contact*(.48+max(0.,-normal.y))*bank*vec3(3.9,2.52,1.24);
    }
    float sideGlow=max(0.,dot(normal,normalize(embers)));
    incoming+=emberLight*vec3(3.76,1.93,.89)*(.085+sideGlow);
    float firepit=1.-smoothstep(.19,.35,point.y);
    float iron=smoothstep(.66,.7,point.z)*(1.-smoothstep(.395,.408,point.y));
    incoming+=iron*emberLight*vec3(3.21,1.68,.74)*(.04+sideGlow);
    float pulse=texture(grain,(point*vec3(19.,11.,14.)+vec3(0.,time*.87,0.))/64.).a-.5;
    pulse+=firepit*(1.8*swell+1.13*flicker+1.39*(local.b-.5));
    vec3 emission=vec3(material.z/.62,material.w,.39*material.w*material.w);
    emission*=max(vec3(.1),vec3(1.+pulse*.49,1.+pulse*.94,1.+pulse*1.11));
    emission*=mix(vec3(1.),vec3(1.2,1.58,3.68),firepit);
    vec3 bankGlow=smoothstep(.11,.54,scatter.x)*vec3(.077,.105,.115)+smoothstep(.2,.68,warm.y)*vec3(.24,.25,.34);
    emission+=(1.-iron)*firepit*.77*bankGlow*max(.1,breath+.77*flicker);
    vec3 halfway=normalize(normalize(lights)-normalize(dir));
    float specular=pow(max(0.,dot(halfway,normal)),16.)*min(1.,.52*length(lights));
    float edge=pow(1.-clamp(dot(normal,-normalize(dir)),0.,1.),3.);
    vec3 glint=normalize(normalize(embers)-normalize(dir));
    float reflected=pow(max(0.,dot(glint,normal)),11.)*emberLight*(1.-smoothstep(.26,.64,point.y));
    vec3 reflection=reflected*(1.+iron*2.7)*vec3(.29,.156,.065)+specular*(.085+.43*edge)*vec3(1.,.54,.21);
    vec3 spill=vec3(.39*warm.x,.16*warm.y,.038*warm.y)+vec3(.44*scatter.x,.19*scatter.y,.063*scatter.y);
    spill*=mix(1.,breath,firepit);
    float masonry=max(smoothstep(.72,.93,-point.z),smoothstep(1.61,1.68,abs(point.x)));
    incoming+=masonry*vec3(1.,.81,.69)*(.91*length(lights)+1.39*firelight);
    // Roll off reflected light before adding incandescent material.
    vec3 diffuse=wood.rgb*incoming;
    diffuse/=1.+.96*diffuse.r;
    // Keep detail on the near side of wood backlit by the plume.
    float silhouette=(1.-firepit)*(1.-iron)*smoothstep(-.4,.05,point.z)
        *(1.-smoothstep(1.45,1.66,abs(point.x)));
    diffuse*=1.-.52*silhouette;
    reflection*=1.-.55*silhouette;
    vec3 base=diffuse+reflection+(.91*emission+spill)*smoothstep(0.,.26,bed);
    // Grazing light at the transition from an opaque edge to flame behind it.
    if(point.y<1.6 && point.z>-.58){
        // Average depth over a footprint proportional to the distance from
        // the edge. A single remote tap would repeat the sharp silhouette.
        float narrow=2.16+resolution, broad=4.03+resolution;
        vec2 tap=vec2(0.,.006);
        vec2 back=vec2(textureLod(hearth,uv+tap,narrow).a,textureLod(hearth,uv-tap,narrow).a);
        vec2 lip=smoothstep(vec2(.018),vec2(.21),wood.aa-back);
        float rim=dot(lip,vec2(radiance(uv+tap,lod+2.35).r,radiance(uv-tap,lod+2.35).r));
        vec2 up=vec2(0.,.021);
        float above=textureLod(hearth,uv+up,broad).a;
        float sky=smoothstep(.04,.33,wood.a-above);
        float backlight=radiance(uv+up,lod+4.8).r;
        float scatterLight=sky*sqrt(backlight)*max(0.,normal.y+.31);
        // Look past the lip into the 3D gas. A hot gap lights the exposed
        // fibers even when the camera cannot see the flame behind them.
        if(silhouette>.04){
            vec2 side=vec2(up.y*size.y/size.x,0.);
            vec2 flank=vec2(textureLod(hearth,uv-side,broad).a,textureLod(hearth,uv+side,broad).a);
            vec2 sides=smoothstep(vec2(.037),vec2(.29),wood.aa-flank);
            vec2 vertical=vec2(above,textureLod(hearth,uv-up,broad).a);
            vec2 opening=smoothstep(vec2(.033),vec2(.32),wood.aa-vertical);
            float contactShade=smoothstep(.04,.19,max(max(vertical.x,vertical.y),max(flank.x,flank.y))-wood.a);
            base*=1.-.46*contactShade*silhouette;
            vec2 facing=vec2(sides.y-sides.x,opening.x-opening.y);
            if(dot(facing,facing)>.0001){
                vec3 gasPoint=point+vec3(facing*.075,-.105);
                float trapped=combustion(gasPoint)+.58*combustion(gasPoint+vec3(0.,.042,-.12));
                float facingLight=max(0.,dot(normal.xy,facing));
                float shoulder=dot(lip+sides,vec2(.5));
                base+=silhouette*1.94*trapped*(shoulder+facingLight)*(.05+wood.r+.22*edge)*vec3(1.,.43,.17);
            }
        }
        float contact=lip.x*radiance(uv+tap,lod+1.3).r;
        base+=vec3(.31,.145,.07)*sqrt(contact);
        base+=vec3(.75,.23,.068)*sqrt(rim)*(.28+.52*edge+.91*wood.r);
        base+=vec3(1.98,.75,.32)*wood.rgb*scatterLight;
    }
    base*=1.-.23*silhouette;
    vec3 light=hot*vec3(2.01,2.01,1.16)+glow*vec3(.095,.023,.019)+halo*vec3(.092,.029,.022);
    if(iron>0.){
        // The rail catches the coals behind it. The tall, forward-curved
        // uprights see them only at the shoulders and along the inside edge.
        vec2 behind=textureLod(surface,uv+vec2(.0,.046),4.4+resolution).zw;
        float bank=dot(behind,vec2(1.34,.74))*max(.1,breath+.45*flicker);
        float rail=(1.-smoothstep(.762,.786,point.z))*firepit;
        float grazing=pow(max(0.,dot(normal,glint)),4.);
        float crust=.06+wood.r*.93+.36*max(0.,normal.y);
        float response=rail*crust*2.67+.72*edge+.41*grazing;
        base*=1.-.59*iron;
        base+=iron*bank*smoothstep(.0,.28,bed)*response*vec3(1.74,.94,.46);
        base+=iron*emberLight*vec3(.84,.34,.12)*edge;
    }
    vec3 fill=vec3(.065,.033,.019)*sqrt(max(0.,halo.r))
        +vec3(.069,.034,.02)*sqrt(max(.0,glow.r))
        +vec3(.19,.084,.045)*sqrt(radiance(p,lod+7.).r)*max(0.,1.-p.y)*bed;
    base+=fill*(1.-.79*silhouette);

    base=clamp(base*(.095+.905*bed),0.,1.);
    vec3 result=sqrt(base*base+(1.-exp(-light*2.0))*(1.-base*base));
    // Retain shades of yellow as green saturates, leaving white cores neutral.
    result.g*=1.-.04*smoothstep(.75,1.,result.g)*(1.-smoothstep(.66,1.,result.b));
    float vignette=1.-.4*pow(length((p-.5)*vec2(1.44,1.34)),3.);
    vec3 veil=vec3(.133,.104,.094)*(.68+.32*bed+.19*noise.r+.15*(breath-1.));
    vec3 halation=vec3(.133,.064,.046)*sqrt(radiance(p,lod+7.7).r);
    result=(result+(veil+halation)*(1.-result))*vignette;
    gl_FragColor=vec4(mix(result,mist,opacity)*exposure,1.);
}
