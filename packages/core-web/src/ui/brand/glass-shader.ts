export const fragment = `#version 300 es
precision highp float;
uniform vec2 resolution;
uniform float time;
uniform bool dark;
out vec4 color;

const vec3 lime = vec3(185., 255., 8.) / 255.;

float bell(float x) { return exp(-x * x); }
mat2 rot(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }

vec3 dispersion(float u) {
    vec3 tint = mix(vec3(.52, .175, 1.), vec3(.025, .61, 1.), smoothstep(.05, .4, u));
    tint = mix(tint, vec3(.016, 1., .745), smoothstep(.32, .68, u));
    return mix(tint, lime, smoothstep(.55, 1., u));
}

void main() {
    // detail z uvodu teaseru zabira jen roh vedle formulare
    vec2 corner = gl_FragCoord.xy / resolution;
    vec2 uv = rot(-.27) * ((corner - vec2(.20, .14)) * vec2(1., -1.) / .54);

    // pevna kamera, pri otevreni se zmeni jen dopad svetla
    float reflection = smoothstep(0., 1., time);
    float phase = -.2094 + .024 * reflection;
    const float tilt = .9095;
    const float pitch = -.39;
    const float roll = -.8768;
    const float size = 5.692;
    vec3 origin = vec3(rot(roll) * (uv / size), 0.);
    vec3 ray = normalize(vec3(origin.xy * .23, -1.));
    origin.xz = rot(tilt) * origin.xz;
    origin.yz = rot(pitch) * origin.yz;
    ray.xz = rot(tilt) * ray.xz;
    ray.yz = rot(pitch) * ray.yz;
    origin.xy += vec2(.0629, .0456);
    const float gap = .0298;
    float sweep = -.2391 + .034 * reflection;
    vec2 slope = ray.xy / ray.z;
    vec2 center = origin.xy - origin.z * slope;
    center.y = center.y * 1.0125 - .1;
    slope.y *= 1.0125;
    vec2 dx = dFdx(center), dy = dFdy(center);
    vec3 col = vec3(.009, .011, .016);
    col += vec3(.02, .033, .045) * bell(length(uv - vec2(.28, -.16)) * 2.52);
    vec3 bloom = vec3(0.);

    for (int i = 0; i < 8; i++) {
        float k = float(i) / 7.;
        float z = (float(i) - 3.5) * gap;
        vec2 point = center + z * slope;
        float radius = length(point);
        float d = abs(radius - .15) - .05;
        if (d > .185) continue;
        vec2 normal = sign(radius - .15) * point / max(radius, .00001);
        float pixel = abs(dot(normal, dx)) + abs(dot(normal, dy));
        float focus = k - .60;
        float edgeAa = max(.58 * pixel, .00063 / size) + .002 * focus * focus;
        float fill = 1. - smoothstep(-edgeAa - .00105, edgeAa + .00105, d);
        vec2 p = vec2(point.x, (point.y + .1) / 1.0125);
        float q = dot(normal, vec2(cos(phase * 2. - k * .78), sin(phase * 2. - k * .78)));
        float r = dot(normal, vec2(cos(phase + .54), sin(phase + .54)));
        float align = p.x - .45 * p.y;
        float line = align - sweep + .13 * (k - .5);
        float stroke = bell(3.9 * line);
        float hot = bell(14. * (line + .076));
        float caustic = .45 + .55 * sin(phase * 2. + align * 6. + k * 3.);
        vec3 dye = dispersion(.15 + .73 * k + .24 * sin(phase + p.y * 5. + p.x * 3.));
        float light = .2 + .63 * q * q + .74 * hot + .37 * stroke;
        float rim = bell((d + .00185) / (.00112 + edgeAa));
        float trace = bell((d + .008) / (.004 + edgeAa));
        float shell = exp(-abs(d) * 84.);
        float lip = bell((d + .005) / (.0005 + edgeAa));
        float edgeHighlight = bell((q - .5) * 5.) + .58 * bell((r + .86) * 4.);

        vec3 bands = dye * (.029 + .22 * caustic + .22 * stroke + .47 * hot);
        vec3 body = bands * (shell + .055) + dye * (.055 + .092 * caustic) * stroke;
        body += vec3(.35, .38, .42) * bell(15. * (line + .24)) * (.1 + .63 * k);
        vec3 edges = dye * (.29 * trace + 1.52 * rim + .21 * shell) * light;
        edges += vec3(.73, .86, 1.) * (lip * .84 + rim * 1.95) * edgeHighlight;
        edges += vec3(1.) * hot * rim;

        float transmission = .29 + .195 * caustic;
        col = mix(col, col * transmission + body, fill);
        float travel = .19 + .81 * bell((line - .16) * 2.03);
        col += edges * (.49 + .51 * k) * (.48 + .52 * travel);
        col += dye * fill * (.062 + .41 * stroke + .21 * hot)
            * smoothstep(.009, .058, -d) * (.36 + .64 * caustic);
        bloom += dye * exp(-abs(d) * 28.) * light * (.009 + .014 * hot);
    }

    vec3 light = 1. - exp(-max(vec3(0.), col + bloom));
    light *= 1. - .6 * smoothstep(.34, 1.05, length(uv * vec2(1.04, .87)));
    light *= 1.127;
    // mimo sklo prosvita zakladni plocha motivu
    float peak = max(light.r, max(light.g, light.b));
    vec3 pigment = light / max(.001, peak);
    vec3 pearl = mix(.76 * pigment, vec3(1.), smoothstep(.42, 1., peak));
    float alpha = smoothstep(0., .55, peak);
    color = dark ? vec4(light, peak) : vec4(pearl * alpha, alpha);
}`;
