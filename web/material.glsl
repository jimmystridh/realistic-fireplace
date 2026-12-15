layout(location=1) out vec4 surface;
varying vec3 world, local, norm;
varying float kind,seed;
varying vec2 woodLayer;
uniform float birch;
varying float charring,remaining,contactHeat;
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
        vec3 history=burnHistory(local);
        float cap=min(1.,abs(woodLayer.y));
        float torn=max(0.,abs(woodLayer.y)-1.);
        float bark=woodLayer.x;
        vec4 cut=fibers(local,seed,history.gb);
        float worn=erosion(local,seed,cut,history)*(1.-cap);
        float lip=4.*worn*(1.-worn);
        vec2 uv=grainUV(local,seed);
        vec2 knot=(uv-vec2(seed*1.42-.71,.16*sin(seed*51.)))*vec2(6.7,14.);
        float knotRing=length(knot)+.16*(c-.5);
        float swirl=exp(-2.2*knotRing*knotRing);
        float fiber=uv.y+.031*(cut.w-.5)+.009*(cut.z-.5)+.0028*(c-.5);
        float lines=n(vec3(uv.x*13.,fiber*5.*grainRepeat,seed*19.));
        float strands=n(vec3(uv.x*36.,fiber*12.*grainRepeat,seed*19.));
        float annual=length(local.yz+vec2(.073,.104))+.009*cut.z+.003*c+.0013*d;
        float ring=pow(.5+.5*cos(annual*434.+seed*6.),3.);
        float ray=atan(local.y+.073,local.z+.104)+.055*b+.018*c;
        float sector=ray*(9./6.2831853)+seed*13.+.08*sin(4.*ray);
        vec2 id=vec2(mod(floor(sector),9.),seed);
        float start=hash(id);
        float radial=abs(fract(sector)-.23-.54*hash(id+7.));
        float endSplit=(1.-smoothstep(.0,.029+.035*start,radial))
            *smoothstep(.04+.2*start,.14+.2*start,annual);
        float split=(1.-bark)*(1.-cap);
        vec2 face=splitRelief(local,seed,cut);
        float channel=smoothstep(.48,.91,cut.y*.61+.39*lines);
        float crossCheck=1.-cut.x;
        float check=max(.9*face.y*split,mix(max(crossCheck,channel*.81),max(endSplit,ring*.34),cap));
        float embers=n(q*vec3(3.4,11.,10.));
        float spent=1.-smoothstep(.055,.36,remaining);
        float heat=.495+.777*history.r-.135*abs(p.x)-.14*normal.y+2.14*(f-.5)+.45*(embers-.5);
        float charred=smoothstep(.26,.65,history.g+.26*(f-.5)+.22*(embers-.5)+.19*(a-.5));
        float hot=charring*charring*smoothstep(.895,1.54,heat+(1.-remaining)*.29);
        float exposed=hot*(.42+.69*c)*(.026+pow(check,2.1)*1.48+.172*channel+.14*smoothstep(.61,.85,f));
        exposed+=worn*smoothstep(.25,.79,history.r)*(.06+.62*check+.21*channel)*(.44+.95*d);
        float inner=smoothstep(.32,.75,1.-f+.23*(cut.z-.5));
        exposed+=charring*charring*(.63*torn+.61*spent)*inner*(.25+.75*check+.16*d);
        float vent=smoothstep(.098,.48,contactHeat+.19*(c-.5));
        exposed+=vent*(.067+1.74*check+.45*channel+.21*strands)*(.69+.69*d);
        // Frayed fibers bridge parts of the opening. Only a clear view of
        // the incandescent interior reaches yellow, especially at grazing angles.
        float clear=smoothstep(.31,.77,.39*c+.32*d+.17*e+.12*strands+.18*(cut.z-.5));
        float view=abs(dot(normal,normalize(cameraPosition-p)));
        exposed*=mix(1.,(.29+.94*clear)*(.52+.48*view),crossCheck*(1.-cap));
        emission=vec3(1.12*pow(exposed,.93),.79*exposed*exposed,0.);
        float pores=.59*lines+.41*strands;
        float woodGrain=mix(.53+.81*pores-.26*ring-.38*channel,.87-.37*ring+.15*d-.7*endSplit,cap);
        woodGrain=mix(woodGrain,.36-.29*cos(31.*knotRing+1.6*cut.z),swirl*(1.-cap));
        woodGrain*=1.+split*(.33*(face.x-.5)-.81*face.y);
        float heart=smoothstep(.04,.21,annual+.018*cut.z);
        vec3 sapwood=mix(vec3(.48,.235,.093),vec3(.84,.59,.32),heart)*woodGrain;
        // Birch lenticels run around the trunk, across the lengthwise grain.
        float freckles=n(vec3((uv.x+.012*c)*79.,q.yz*13.));
        float lenticel=smoothstep(.71,.91,freckles+.11*(d-.5));
        float peel=smoothstep(.54,.79,.64*b+.36*a+.14*(e-.5));
        vec3 paper=mix(vec3(.95,.86,.75),vec3(.43,.285,.18),peel);
        paper*=.94+.28*(d-.5)-.87*lenticel;
        float furrow=smoothstep(.34,.85,cut.y+.37*(cut.z-.5)+.22*(c-.5));
        vec3 oak=vec3(.38,.274,.2)*(.31+.87*furrow+.46*(c-.5));
        vec3 rind=mix(oak,paper,birch);
        charred*=mix(1.,smoothstep(.41,.85,history.g+.17*(a-.5)),bark);
        vec3 wood=mix(sapwood,rind,bark);
        vec3 carbon=vec3(.152,.134,.126)*(.52+.70*cut.y+.26*woodGrain);
        float powder=.26*a+.212*b+.21*c+.135*d+.09*e+.122*cut.w+.10*strands-.15*check;
        float bleached=smoothstep(.48,.75,cut.w+.15*(a-.5));
        ash=smoothstep(.38,.72,history.g)*smoothstep(.565,.766,powder+.066*bleached-.11*hot+.073*birch+.157*(history.b-.22));
        ash=max(ash*(1.-worn),lip*smoothstep(.32,.68,powder+.19*(d-.5))*(1.-.75*hot));
        albedo=mix(wood,carbon,charred);
        albedo+=vec3(.52,.495,.466)*ash*(.53+.47*pores);
        albedo+=vec3(.32,.3,.28)*(1.-smoothstep(.0,.32,remaining))*(c+d*.48);
        albedo*=.90+.35*(strands-.5)+.44*(d-.5)+.66*(e-.5);
        ao=(1.-.84*check*charring)*(1.-.73*endSplit*cap);
        ao*=1.-.55*worn;
        bump=.002*lines+.001*strands+.003*cut.y+.006*cut.w-.008*check*charring
            +.0025*c+.0017*d+.0008*e-.002*ring-.005*cap*endSplit;
        bump+=bark*mix(.009*furrow,-.002*lenticel-.003*peel,birch);
        bump+=.002*lip-.005*worn+.002*ash;
        bump+=split*(.004*face.x-.009*face.y);
    } else if(kind<1.5){
        float vein=n(q*vec3(7.,116.,82.));
        float crust=.53*f+.27*vein+.2*d;
        float seam=1.-smoothstep(.015,.083,abs(crust-.37));
        float rind=smoothstep(.22,.74,.34*normal.y+.31*normal.z+.37*seed+.62*(crust-.5));
        float center=exp2(-2.96*p.x*p.x-3.1*(p.z-.19)*(p.z-.19));
        float heat=.31+.88*center-.77*rind+.45*(seed-.5)+1.24*(f-.5)+.34*seam;
        heat=clamp(heat,0.,1.)*(1.-smoothstep(.75,1.53,abs(p.x)));
        if(woodLayer.y<0.){
            float fissure=1.-fibers(local,seed,vec2(1.,1.-remaining)).x;
            heat=smoothstep(.0,.91,remaining)*clamp(.65+.38*fissure+1.93*(f-.5)+.28*(seed-.5)-.16*normal.y,0.,1.);
        }
        emission=vec3(1.23*pow(heat,1.75),.89*pow(heat,4.),.28*pow(heat,7.));
        float flakes=rind*smoothstep(.49,.65,crust);
        albedo=vec3(.055,.049,.043)+vec3(.44,.41,.38)*flakes;
        bump=.007*c+.004*d+.002*e-.006*seam+.005*flakes;
        ao=.22+.78*smoothstep(-.05,.10,local.y+.036);
    } else if(kind<2.5){
        vec2 tile=vec2(p.x+p.z,p.y)*vec2(1.74,4.2);
        float stain=n(p*vec3(3.1,1.56,2.1));
        float chimney=n(p*vec3(11.,2.8,9.));
        tile.y+=.04*stain+.02*sin(p.x*3.+p.y);
        tile+=vec2(.042,.083)*(f-.5)+vec2(.033,.077)*(c+d*.4-.7);
        tile.x+=.5*floor(tile.y)+.11*hash(vec2(floor(tile.y),13.));
        float brick=hash(floor(tile));
        vec2 edge=.5-abs(fract(tile)-.5);
        float mortar=smoothstep(.004,.073,min(edge.x*2.,edge.y));
        float coat=.36*stain+.29*f+.26*chimney+.09*brick;
        float fired=smoothstep(.33,.75,coat-.15*(p.y-1.));
        float joint=mix(.65,1.,mortar+.73*(1.-mortar)*(1.-fired));
        albedo=mix(vec3(.067,.051,.041),vec3(.39,.228,.14),fired)*joint*(.81+.38*c);
        // Small patches of exposed firebrick catch the light through the soot.
        float deposit=.47*b+.34*a+.19*stain;
        float speck=smoothstep(.57,.84,.52*c+.33*d+.15*e);
        float exposed=smoothstep(.59,.82,deposit)*speck;
        float streak=smoothstep(.33,.86,.37*chimney+.41*stain+.22*a);
        albedo*=1.-.62*(1.-streak);
        albedo+=vec3(.057,.038,.029)*streak+vec3(1.,.51,.21)*exposed*2.4;
        bump=.007*mortar+.009*a+.005*b+.002*c+.008*exposed;
        ao=.93+.07*mortar;
    } else {
        float scale=.34*c+.21*b+.16*a+.17*d+.12*e;
        float pits=1.-smoothstep(.26,.41,scale+.12*(e-.5));
        float dust=smoothstep(.38,.75,normal.y)*smoothstep(.39,.66,scale+.22*(e-.5));
        albedo=mix(vec3(.048,.043,.039),vec3(.214,.142,.093),smoothstep(.29,.72,scale));
        albedo=albedo*(1.-.83*pits)+dust*vec3(.41,.37,.31);
        bump=.003*c+.0021*d+.0014*e-.003*pits+.003*dust;
    }
    vec3 dx=dFdx(p),dy=dFdy(p);
    // Include the displaced surface in the lighting as checks open and
    // ash flakes away. Keep the interpolated normals on fine splinters.
    if(kind<.5){
        vec3 facet=cross(dx,dy);
        facet*=inversesqrt(max(dot(facet,facet),1.e-24));
        normal=normalize(normal+.95*facet*smoothstep(.04,.65,dot(normal,facet)));
    }
    vec3 v=cross(dy,normal),w=cross(normal,dx);
    float det=dot(dx,v);
    vec3 grad=sign(det)*(dFdx(bump)*v+dFdy(bump)*w);
    normal=normalize(abs(det)*normal-grad*.39);
    if(kind>1.5 && kind<2.5) albedo*=.39*(1.-smoothstep(.66,1.66,abs(p.x)))+.24;
    vec2 oct=normal.xy/(abs(normal.x)+abs(normal.y)+abs(normal.z));
    if(normal.z<0.) oct=(1.-abs(oct.yx))*sign(oct);
    surface=vec4(oct*.5+.5,emission.r*.62,emission.g);
    gl_FragColor=vec4(ao*albedo,clamp((p.z+1.8)/3.,0.,1.));
}
