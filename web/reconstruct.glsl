varying vec2 screen;
uniform sampler2D rays;
void main(){
    // Integrate neighboring stratified rays before stretching them along the flow.
    vec2 d=1.02/vec2(textureSize(rays,0));
    vec4 center=texture(rays,screen);
    vec4 sides=texture(rays,screen+vec2(d.x,0.))+texture(rays,screen-vec2(d.x,0.))
        +texture(rays,screen+vec2(0.,d.y))+texture(rays,screen-vec2(0.,d.y));
    vec4 corners=texture(rays,screen+d)+texture(rays,screen-d)
        +texture(rays,screen+vec2(d.x,-d.y))+texture(rays,screen+vec2(-d.x,d.y));
    gl_FragColor=.42*center+.10*sides+.045*corners;
}
