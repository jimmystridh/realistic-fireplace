uniform sampler2D state, species;

// Integrate the luminous gas on each side of the stack. The light centroids
// move with the plume, so one flare can light the bricks behind another log.
void main(){
    vec3 sum=vec3(0.);
    float energy=0.;
    vec3 corner=vec3(floor(screen.x*3.)*.8-1.2,.22,screen.y<.5?-.66:0.);
    for(int i=0;i<6;i++) for(int j=0;j<12;j++) for(int k=0;k<5;k++){
        vec3 p=corner+(vec3(i,j,k)+.5)*vec3(.1333,.125,.132);
        vec3 c=(p-origin)/dx;
        vec4 m=readCell(species,c);
        float heat=readCell(state,c).a;
        float power=smoothstep(.32,.83,heat)*min(1.,m.b*3.1+m.a);
        sum+=p*power;
        energy+=power;
    }
    vec3 center=sum/max(.01,energy);
    gl_FragColor=vec4((center-origin)/(dims*dx),1.-exp(-energy*.042));
}
