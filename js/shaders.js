/**
 * Silfosing 3D — Custom GLSL Shaders
 * 1. Copper Thermal, Oxidation, Capillary & X-Ray Shader
 * 2. Dynamic Volumetric-Style Oxy-Acetylene Flame Shader
 */
window.SilfosSim = window.SilfosSim || {};

(function (ns) {
  'use strict';

  const CopperThermalVertexShader = /* glsl */ `
    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    varying vec3 vPipeLocal;

    uniform float uPipeCenterY;
    uniform float uArScale;
    uniform vec3 uArOffset;

    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPosition.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      // Recover exact unscaled pipe-space coordinates so thermal grid aligns at ANY AR scale (10%..150%)!
      vec3 arLocal = (worldPosition.xyz - uArOffset) / max(uArScale, 0.01);
      vPipeLocal = vec3(arLocal.x, arLocal.y - uPipeCenterY, arLocal.z);
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `;

  const CopperThermalFragmentShader = /* glsl */ `
    precision highp float;

    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    varying vec3 vPipeLocal;

    uniform sampler2D uHeatMap;     // R: temp (0..1 -> 26..1200C), G: soot/oxide, B: capillary, A: burn
    uniform float uCleaned;         // 0 = oxidized dull copper, 1 = polished bright copper
    uniform float uXRay;            // 0 = solid, 1 = translucent X-ray
    uniform float uIsOuterSleeve;   // 1 = outer swaged fitting, 0 = inner pipe
    uniform vec3 uTorchPos;
    uniform vec3 uTorchColor;
    uniform float uTorchIntensity;
    uniform float uTime;
    uniform float uArScale;

    const float PI = 3.14159265359;

    // Physical blackbody approximation for glowing heated copper
    vec3 temperatureToGlow(float tempC) {
      if (tempC < 420.0) return vec3(0.0);
      float t = clamp((tempC - 420.0) / 720.0, 0.0, 1.0);

      // 420C - 630C: deep dark red
      vec3 c1 = vec3(0.45, 0.02, 0.0);
      // 645C - 770C: iconic Sil-Fos cherry red!
      vec3 c2 = vec3(1.15, 0.14, 0.02);
      // 820C - 980C: bright orange-amber warning
      vec3 c3 = vec3(1.65, 0.58, 0.08);
      // >1050C: incandescent yellow-white melt
      vec3 c4 = vec3(2.2, 1.65, 0.85);

      if (t < 0.32) {
        return mix(vec3(0.0), c1, smoothstep(0.0, 0.32, t));
      } else if (t < 0.52) {
        return mix(c1, c2, smoothstep(0.32, 0.52, t));
      } else if (t < 0.82) {
        return mix(c2, c3, smoothstep(0.52, 0.82, t));
      } else {
        return mix(c3, c4, smoothstep(0.82, 1.0, t));
      }
    }

    void main() {
      // Exact mapping to thermal grid (u: axial X [-1.8, 1.8], v: angle around pipe)
      float u = clamp((vPipeLocal.x + 1.8) / 3.6, 0.002, 0.998);
      float ang = atan(vPipeLocal.y, vPipeLocal.z); // 0 at +Z, +PI/2 at +Y
      float v = fract(ang / (2.0 * PI) + 1.0);

      vec4 heatData = texture2D(uHeatMap, vec2(u, v));
      float tempNorm = heatData.r;
      float tempC = 26.0 + tempNorm * 1174.0;
      float oxideSoot = heatData.g;
      float capillary = heatData.b;
      float burnHole = heatData.a;

      // Subtle brushed copper circumferential grain
      float grain = sin(vPipeLocal.x * 160.0 + sin(ang * 12.0) * 1.5) * 0.035;

      // Base copper albedo: uncleaned dull brown-copper vs polished shiny rose-copper
      vec3 dullCopper = vec3(0.36, 0.20, 0.14);
      vec3 brightCopper = vec3(0.86, 0.47, 0.30) + grain;
      vec3 baseColor = mix(dullCopper, brightCopper, uCleaned);

      // Heat tempering tint (straw -> violet -> dark oxide) around 220-520C
      float temper = smoothstep(180.0, 480.0, tempC);
      vec3 temperTint = mix(vec3(1.0, 0.86, 0.65), vec3(0.35, 0.24, 0.30), temper);
      baseColor *= mix(vec3(1.0), temperTint, temper * 0.55);

      // Apply oxidation & carbon soot darkening
      baseColor = mix(baseColor, vec3(0.08, 0.07, 0.07), clamp(oxideSoot * 0.85, 0.0, 0.85));

      // Metallic Lighting (Key + Fill + Rim + Dynamic Torch Light)
      vec3 N = normalize(vWorldNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);

      vec3 keyDir = normalize(vec3(3.5, 6.0, 4.5));
      vec3 fillDir = normalize(vec3(-4.0, 2.0, -3.5));

      float diffKey = max(dot(N, keyDir), 0.0);
      float diffFill = max(dot(N, fillDir), 0.0);

      vec3 Hkey = normalize(keyDir + V);
      float shininess = mix(18.0, 64.0, uCleaned * (1.0 - oxideSoot * 0.7));
      float specKey = pow(max(dot(N, Hkey), 0.0), shininess);

      // Dynamic Torch Point Light (normalized by AR scale so brightness is constant when resized)
      vec3 toTorch = uTorchPos - vWorldPos;
      float rawTorchDist = length(toTorch);
      float torchDist = rawTorchDist / max(uArScale, 0.01);
      vec3 Ltorch = toTorch / max(rawTorchDist, 0.0001);
      float atten = 1.0 / (1.0 + 1.8 * torchDist + 2.8 * torchDist * torchDist);
      float diffTorch = max(dot(N, Ltorch), 0.0);
      vec3 Htorch = normalize(Ltorch + V);
      float specTorch = pow(max(dot(N, Htorch), 0.0), shininess * 0.7);

      // Ambient hemisphere + metallic specular tint
      vec3 ambient = baseColor * 0.30;
      vec3 diffuse = baseColor * (diffKey * 0.72 + diffFill * 0.25);
      vec3 specColor = mix(vec3(0.95, 0.72, 0.55), vec3(1.0, 0.85, 0.72), uCleaned);
      vec3 specular = specColor * specKey * mix(0.22, 0.85, uCleaned) * (1.0 - oxideSoot * 0.65);

      vec3 torchLight = (baseColor * diffTorch + specColor * specTorch * 0.8) * uTorchColor * uTorchIntensity * atten * 2.2;

      // Thermal incandescence glow
      vec3 glow = temperatureToGlow(tempC);

      // Burn-through melted hole visual near joint
      float distJoint = abs(vPipeLocal.x);
      float inJointBand = smoothstep(0.16, 0.03, distJoint);
      float holeMask = smoothstep(0.32, 0.78, burnHole * inJointBand);

      vec3 finalColor = ambient + diffuse + specular + torchLight + glow;

      // Darken hole center and add blistering hot white rim
      if (holeMask > 0.01) {
        float rim = smoothstep(0.05, 0.45, holeMask) * (1.0 - smoothstep(0.55, 0.92, holeMask));
        finalColor = mix(finalColor, vec3(0.03, 0.01, 0.01), holeMask * 0.92);
        finalColor += vec3(1.8, 0.9, 0.3) * rim * (0.6 + 0.4 * sin(uTime * 14.0));
      }

      // X-Ray Cutaway Mode on Outer Swaged Sleeve (reveals capillary action inside!)
      float alpha = 1.0;
      if (uXRay > 0.01 && uIsOuterSleeve > 0.5) {
        float fresnel = pow(1.0 - abs(dot(N, V)), 2.2);
        vec3 xrayShell = mix(vec3(0.15, 0.65, 0.95), finalColor, 0.35) + vec3(0.25, 0.82, 1.0) * fresnel * 0.9;
        // Highlight internal capillary overlap band (-0.32 to +0.02)
        float overlapBand = smoothstep(-0.34, -0.26, vPipeLocal.x) * (1.0 - smoothstep(0.0, 0.04, vPipeLocal.x));
        vec3 capFlowColor = mix(vec3(0.95, 0.92, 0.85), vec3(1.3, 0.55, 0.15), clamp(tempNorm * 1.4, 0.0, 1.0));
        xrayShell = mix(xrayShell, capFlowColor, capillary * overlapBand * 0.9);

        finalColor = mix(finalColor, xrayShell, uXRay);
        alpha = mix(1.0, clamp(0.18 + fresnel * 0.55 + capillary * overlapBand * 0.65, 0.16, 0.95), uXRay);
      }

      gl_FragColor = vec4(finalColor, alpha);
    }
  `;

  const FlameVertexShader = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vViewDir;

    uniform float uTime;
    uniform float uFlicker;

    void main() {
      vUv = uv;
      vec3 pos = position;

      // Subtle aerodynamic flame flicker increasing toward the flame tip (uv.y -> 0 or 1 depending on cone orientation)
      // Our flame cones are built with base at y = 0 and tip at y = +length
      float tipFactor = clamp(pos.y, 0.0, 1.0);
      float waveX = sin(uTime * 42.0 + pos.y * 16.0) * 0.014 * uFlicker * tipFactor;
      float waveZ = cos(uTime * 37.0 + pos.y * 19.0) * 0.014 * uFlicker * tipFactor;
      pos.x += waveX;
      pos.z += waveZ;

      vec4 worldPos = modelMatrix * vec4(pos, 1.0);
      vNormal = normalize(mat3(modelMatrix) * normal);
      vViewDir = normalize(cameraPosition - worldPos.xyz);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const FlameFragmentShader = /* glsl */ `
    precision highp float;

    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vViewDir;

    uniform vec3 uColorCore;
    uniform vec3 uColorTip;
    uniform float uOpacity;
    uniform float uTime;

    void main() {
      // Soft edges using view-angle fresnel
      float ndotv = abs(dot(normalize(vNormal), normalize(vViewDir)));
      float edgeSoft = pow(ndotv, 1.35);

      // vUv.y = 0 at base, 1 at tip
      float axialFade = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
      float pulse = 0.92 + 0.08 * sin(uTime * 55.0 - vUv.y * 12.0);

      vec3 col = mix(uColorCore, uColorTip, smoothstep(0.15, 0.9, vUv.y));
      float alpha = edgeSoft * axialFade * uOpacity * pulse;

      gl_FragColor = vec4(col * 1.4, alpha);
    }
  `;

  // Continuous Concave Capillary Fillet / Molten Sil-Fos Meniscus Shader
  const FilletVertexShader = /* glsl */ `
    attribute float aProfileS;   // 0.0 at outer socket lip -> 1.0 onto inner pipe surface
    attribute float aTheta;      // 0.0 .. 2*PI around pipe circumference

    uniform sampler2D uFilletMap; // R: fillet (0..1), G: coldJoint (0..1), B: normTemp (0..1), A: capillary (0..1)
    uniform float uPipeCenterY;
    uniform float uInnerRadius;
    uniform float uOuterRadius;
    uniform float uTime;

    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    varying float vFillet;
    varying float vCold;
    varying float vTempC;
    varying float vProfileS;
    varying float vTheta;

    const float PI = 3.14159265359;

    void main() {
      float uAngle = fract(aTheta / (2.0 * PI) + 1.0);
      vec4 fData = texture2D(uFilletMap, vec2(uAngle, 0.5));

      float fillet = fData.r;
      float cold = fData.g;
      float tempNorm = fData.b;
      float tempC = 26.0 + tempNorm * 1174.0;

      vFillet = fillet;
      vCold = cold;
      vTempC = tempC;
      vProfileS = aProfileS;
      vTheta = aTheta;

      // Total coverage drives both axial wetting spread & meniscus fullness
      float amount = clamp(fillet + cold * 0.65, 0.0, 1.0);
      float smoothAmt = smoothstep(0.03, 0.90, amount);

      // Sleek, authentic narrow capillary fillet width that naturally tapers to a fine wetting tip at arc ends
      float edgeWave = (sin(aTheta * 17.0) * 0.5 + sin(aTheta * 31.0) * 0.5) * 0.005 * smoothAmt;
      float axialLen = mix(0.008, 0.068, pow(smoothAmt, 0.85)) + edgeWave;
      float xPos = 0.034 + aProfileS * axialLen;

      // Step height between outer swaged socket lip and inner pipe
      float stepH = (uOuterRadius - uInnerRadius) + 0.003;

      // Good capillary braze = smooth CONCAVE meniscus (exponent ~2.25) hugging the 90-deg corner
      // Cold joint = lumpy CONVEX bulge (exponent ~0.65 + irregular surface lumps)
      float goodCurve = pow(1.0 - aProfileS, 2.25);
      float coldCurve = sin(aProfileS * PI) * 0.52 + pow(1.0 - aProfileS, 0.72) * 0.62;
      float lump = (sin(aTheta * 24.0 + aProfileS * 7.0) * 0.5 + 0.5) * cold * 0.015 * sin(aProfileS * PI);

      // Subtle molten liquid surface-tension flow ripple while above 630C
      float liquidMask = smoothstep(615.0, 680.0, tempC) * smoothAmt;
      float ripple = sin(aTheta * 16.0 - uTime * 8.5 + aProfileS * 10.0) * 0.0011 * liquidMask * sin(aProfileS * PI);

      float profileMix = mix(goodCurve, coldCurve, clamp(cold * 1.1, 0.0, 1.0));
      float rOffset = mix(0.0004, stepH * profileMix + 0.0022, smoothAmt) + lump + ripple;
      float r = uInnerRadius + rOffset;

      // Analytical outward normal for realistic chrome/liquid-metal reflections
      float ds = 0.02;
      float sNext = min(1.0, aProfileS + ds);
      float nextCurve = mix(pow(1.0 - sNext, 2.25), sin(sNext * PI) * 0.52 + pow(1.0 - sNext, 0.72) * 0.62, clamp(cold * 1.1, 0.0, 1.0));
      float dr = (nextCurve - profileMix) * stepH * smoothAmt;
      float dx = ds * max(0.012, axialLen);
      vec2 n2 = normalize(vec2(-dr, dx)); // (nx, nr)

      float sy = sin(aTheta);
      float cz = cos(aTheta);
      vec3 localPos = vec3(xPos, uPipeCenterY + sy * r, cz * r);
      vec3 localNormal = normalize(vec3(n2.x, n2.y * sy, n2.y * cz));

      vec4 worldPosition = modelMatrix * vec4(localPos, 1.0);
      vWorldPos = worldPosition.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `;

  const FilletFragmentShader = /* glsl */ `
    precision highp float;

    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    varying float vFillet;
    varying float vCold;
    varying float vTempC;
    varying float vProfileS;
    varying float vTheta;

    uniform vec3 uTorchPos;
    uniform vec3 uTorchColor;
    uniform float uTorchIntensity;
    uniform float uTime;
    uniform float uArScale;

    void main() {
      float amount = clamp(vFillet + vCold * 0.65, 0.0, 1.0);
      // Organic curved taper at leading/trailing ends of the brazed arc
      float endTaper = smoothstep(0.04, 0.34, amount);
      // Taper axial extent smoothly near arc tips so ends look rounded like real liquid metal
      float edgeMask = smoothstep(0.0, 0.14, endTaper - vProfileS * (1.0 - endTaper) * 0.65);
      if (edgeMask < 0.02) discard;

      // Soft metallic blend into copper pipe edge at s -> 1.0
      float tipFeather = 1.0 - smoothstep(0.80, 1.0, vProfileS);
      float lipFeather = smoothstep(0.0, 0.07, vProfileS);
      float alpha = edgeMask * clamp(tipFeather * 1.35, 0.0, 1.0) * mix(0.75, 1.0, lipFeather);
      if (alpha < 0.02) discard;

      // Liquid molten Sil-Fos (620C+) vs solidified satin phosphor-silver alloy
      float molten = smoothstep(595.0, 675.0, vTempC);

      // Authentic Sil-Fos 15 colors: warm pewter-silver when solid, liquid mercury-silver when molten
      vec3 solidAlloy = vec3(0.54, 0.56, 0.59);
      vec3 coldDull = vec3(0.28, 0.30, 0.34);
      vec3 moltenBase = vec3(0.68, 0.66, 0.64);

      // Subtle solidified solidification ripples along the concave curve
      float grain = sin(vTheta * 52.0 + vProfileS * 14.0) * 0.03 * (1.0 - molten);
      vec3 albedo = mix(solidAlloy + grain, coldDull, clamp(vCold * 0.9, 0.0, 0.9));
      albedo = mix(albedo, moltenBase, molten * 0.8);

      vec3 N = normalize(vWorldNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 R = reflect(-V, N);

      // Procedural Workshop Chrome Environment Reflection (gives genuine liquid-metal depth!)
      // Dark steel ceiling/floor band + bright studio overhead strip + warm glowing copper reflection
      float horizon = R.y;
      vec3 envDark = vec3(0.07, 0.09, 0.14);
      vec3 envMid = vec3(0.26, 0.31, 0.40);
      vec3 envBright = vec3(0.92, 0.95, 1.0);
      vec3 envCol = mix(envDark, envMid, smoothstep(-0.35, 0.25, horizon));
      // Overhead workshop light reflection strip on the curved meniscus
      float overheadStrip = smoothstep(0.45, 0.78, horizon) * (1.0 - smoothstep(0.82, 0.98, horizon));
      envCol = mix(envCol, envBright, overheadStrip * mix(0.45, 0.95, molten));
      // Warm copper/ember bounce reflection from adjacent heated copper pipe
      float copperBounce = smoothstep(0.1, -0.5, horizon) * smoothstep(320.0, 720.0, vTempC);
      envCol += vec3(0.85, 0.24, 0.04) * copperBounce * 0.65;

      // Key & Fill Metallic Specular
      vec3 keyDir = normalize(vec3(3.5, 6.0, 4.5));
      float diffKey = max(dot(N, keyDir), 0.0);
      float shininess = mix(mix(42.0, 12.0, vCold), 180.0, molten);
      vec3 Hkey = normalize(keyDir + V);
      float specKey = pow(max(dot(N, Hkey), 0.0), shininess) * mix(0.65, 1.35, molten);

      // Dynamic Torch Flame Specular Highlight (scale-invariant attenuation for AR resize)
      vec3 toTorch = uTorchPos - vWorldPos;
      float rawTDist = length(toTorch);
      float tDist = rawTDist / max(uArScale, 0.01);
      vec3 Ltorch = toTorch / max(rawTDist, 0.0001);
      float atten = 1.0 / (1.0 + 2.2 * tDist + 4.0 * tDist * tDist);
      vec3 Htorch = normalize(Ltorch + V);
      float specTorch = pow(max(dot(N, Htorch), 0.0), shininess * 0.9) * 1.1;
      vec3 torchLight = (albedo * max(dot(N, Ltorch), 0.0) * 0.35 + uTorchColor * specTorch) * uTorchIntensity * atten * 1.1;

      // Fresnel metal reflectivity (metals reflect strongly at grazing angles & along concave shoulder)
      float fresnel = 0.28 + 0.72 * pow(1.0 - max(dot(N, V), 0.0), 3.0);
      float reflectivity = mix(mix(0.55, 0.18, vCold), 0.92, molten);

      // Controlled cherry-orange thermal incandescence (preserves metallic reflection contrast!)
      vec3 thermalGlow = vec3(0.0);
      if (vTempC > 480.0) {
        float gt = clamp((vTempC - 480.0) / 520.0, 0.0, 1.0);
        thermalGlow = mix(vec3(0.42, 0.05, 0.01), vec3(0.95, 0.32, 0.06), gt) * smoothstep(0.0, 0.7, gt) * 0.65;
      }

      // Combine diffuse + chrome reflection + specular + controlled incandescence
      vec3 lit = albedo * (0.18 + diffKey * 0.38) * (1.0 - reflectivity * 0.65)
               + envCol * reflectivity * fresnel
               + vec3(1.0, 0.97, 0.94) * specKey
               + torchLight
               + thermalGlow;

      // Subtle animated mercury shimmer line along the center of the molten concave meniscus
      float centerCrest = exp(-pow((vProfileS - 0.38) / 0.18, 2.0));
      float shimmer = (0.5 + 0.5 * sin(uTime * 16.0 + vTheta * 14.0)) * molten * centerCrest;
      lit += vec3(0.45, 0.32, 0.22) * shimmer * 0.45;

      // Soft highlight roll-off so molten silver stays shiny metallic and NEVER clips to flat white!
      vec3 finalCol = lit / (lit + vec3(0.58)) * 1.38;

      gl_FragColor = vec4(finalCol, alpha);
    }
  `;

  ns.Shaders = {
    CopperThermalVertexShader,
    CopperThermalFragmentShader,
    FlameVertexShader,
    FlameFragmentShader,
    FilletVertexShader,
    FilletFragmentShader,
  };
})(window.SilfosSim);
