/**
 * Silfosing 3D — Interactive Three.js 3D Workshop, Pipes, Torch, Rod & Particle Systems
 * Namespace: window.SilfosSim.Scene3D
 */
window.SilfosSim = window.SilfosSim || {};

(function (ns) {
  'use strict';

  const PIPE_Y = 1.06;
  const OUTER_RADIUS = 0.232;
  const INNER_RADIUS = 0.198;

  class WorkshopScene3D {
    constructor(containerEl, engine) {
      this.container = containerEl;
      this.engine = engine;
      this.clock = new THREE.Clock();

      // Pointer, multi-touch & AR state
      this.isRightDragging = false;
      this.lastPointerX = 0;
      this.lastPointerY = 0;
      this.pointerNormX = 0; // -1..1
      this.pointerNormY = 0; // -1..1
      this.keysDown = {};
      this.activeTouches = new Map();
      this.pinchStartDist = null;
      this.pinchStartDistanceMm = 6.5;
      this.twoFingerLastY = 0;
      this.twoFingerLastX = 0;

      // AR visual & handheld 6-DoF anchor state
      this.isARMode = false;
      this.arScale = 1.0;
      this.arOffset = new THREE.Vector3(0, 0, 0);
      this.xrPendingAnchor = false;
      this.xrAnchorLocked = false;
      this.pinchStartArScale = 0.5;
      this.handheldDragLastX = 0;
      this.handheldDragLastY = 0;

      // Smooth camera state
      this.camLookAt = new THREE.Vector3(0, PIPE_Y, 0);
      this.camPosCurrent = new THREE.Vector3(0, 1.75, 3.15);
      this.camBehind = false; // kamera di belakang paip?
      this.camRoll = 0;       // 0 = pandangan depan, PI = pandangan belakang
      this.viewSign = 1;      // +1 depan .. -1 belakang: padankan arah kursor dengan skrin

      // Titik kerja terakhir kursor pada sambungan (untuk butang Suap Rod dengan tetikus)
      this.lastInputTouch = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      this.workPointer = { x: 0.035, y: 0 };
      this.dwell = { x: 0, y: 0, sec: 0 };

      this.initRenderer();
      this.arRoot = new THREE.Group();
      this.scene.add(this.arRoot);
      this.initLights();
      this.initThermalTexture();
      this.buildWorkbench();
      this.buildGasCylinders();
      this.buildCopperPipes();
      this.buildTorchAndFlame();
      this.buildSilfosRod();
      this.buildParticles();
      this.bindEvents();

      this.animate = this.animate.bind(this);
      this.renderer.setAnimationLoop(this.animate);
    }

    initRenderer() {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;

      this.bgColor3D = new THREE.Color(0x0b101b);
      this.fog3D = new THREE.FogExp2(0x0b101b, 0.065);

      this.scene = new THREE.Scene();
      this.scene.background = this.bgColor3D;
      this.scene.fog = this.fog3D;

      this.camera = new THREE.PerspectiveCamera(42, w / h, 0.08, 60);
      this.camera.position.copy(this.camPosCurrent);

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setClearColor(0x0b101b, 1);
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      if ('outputColorSpace' in this.renderer && THREE.SRGBColorSpace) {
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      } else if (THREE.sRGBEncoding) {
        this.renderer.outputEncoding = THREE.sRGBEncoding;
      }

      this.container.appendChild(this.renderer.domElement);
    }

    initLights() {
      const hemi = new THREE.HemisphereLight(0xaec8ff, 0x261d18, 0.55);
      this.scene.add(hemi);

      const dirKey = new THREE.DirectionalLight(0xfff4e6, 1.05);
      dirKey.position.set(3.8, 6.2, 4.2);
      dirKey.castShadow = true;
      dirKey.shadow.mapSize.width = 1024;
      dirKey.shadow.mapSize.height = 1024;
      dirKey.shadow.camera.near = 1;
      dirKey.shadow.camera.far = 18;
      const d = 4.5;
      dirKey.shadow.camera.left = -d;
      dirKey.shadow.camera.right = d;
      dirKey.shadow.camera.top = d;
      dirKey.shadow.camera.bottom = -d;
      this.scene.add(dirKey);

      const rimLight = new THREE.DirectionalLight(0x4a78c2, 0.45);
      rimLight.position.set(-4.5, 2.5, -4.0);
      this.scene.add(rimLight);

      // Dynamic Torch Light attached to flame tip (inside arRoot so it scales with AR)
      this.torchLight = new THREE.PointLight(0x55aaff, 0, 5.5, 2);
      this.arRoot.add(this.torchLight);

      // Subtle hot pipe glow bounce light
      this.pipeGlowLight = new THREE.PointLight(0xff3b0a, 0, 3.0, 2);
      this.pipeGlowLight.position.set(0, PIPE_Y, 0.25);
      this.arRoot.add(this.pipeGlowLight);
    }

    initThermalTexture() {
      const g = this.engine.state.grid;
      this.heatBuffer = new Uint8Array(g.NX * g.NTHETA * 4);
      this.heatTexture = new THREE.DataTexture(
        this.heatBuffer,
        g.NX,
        g.NTHETA,
        THREE.RGBAFormat,
        THREE.UnsignedByteType
      );
      this.heatTexture.magFilter = THREE.LinearFilter;
      this.heatTexture.minFilter = THREE.LinearFilter;
      this.heatTexture.wrapS = THREE.ClampToEdgeWrapping;
      this.heatTexture.wrapT = THREE.RepeatWrapping;
      this.heatTexture.needsUpdate = true;
    }

    buildWorkbench() {
      const benchGroup = new THREE.Group();

      // Heavy steel welding table top
      const tableMat = new THREE.MeshStandardMaterial({
        color: 0x1e2532,
        roughness: 0.72,
        metalness: 0.55,
      });
      const tableTop = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.18, 4.4), tableMat);
      tableTop.position.set(0, -0.09, -0.2);
      tableTop.receiveShadow = true;
      benchGroup.add(tableTop);

      // Subtle workshop grid lines on table
      const gridHelper = new THREE.GridHelper(8.4, 24, 0x334155, 0x1e293b);
      gridHelper.position.set(0, 0.005, -0.2);
      benchGroup.add(gridHelper);

      // Refractory Firebricks directly under brazing zone
      const brickMat = new THREE.MeshStandardMaterial({
        color: 0x6b5648,
        roughness: 0.94,
        metalness: 0.04,
      });
      for (let bx = -1; bx <= 1; bx++) {
        for (let bz = -1; bz <= 0; bz++) {
          const brick = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.14, 0.62), brickMat);
          brick.position.set(bx * 1.2, 0.07, bz * 0.66 + 0.25);
          brick.receiveShadow = true;
          brick.castShadow = true;
          benchGroup.add(brick);
        }
      }

      // Back Heat-Shield Baffle Wall (kept far behind so 180° rear camera stays unobstructed)
      const shieldMat = new THREE.MeshStandardMaterial({
        color: 0x293241,
        roughness: 0.68,
        metalness: 0.45,
      });
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.2, 0.12), shieldMat);
      backWall.position.set(0, 1.5, -3.65);
      backWall.receiveShadow = true;
      benchGroup.add(backWall);

      // Left & Right Heavy Pipe Clamp Stands (Vises)
      const clampMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.45,
        metalness: 0.78,
      });
      const accentMat = new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.4,
        metalness: 0.5,
      });

      [-1.48, 1.48].forEach((xPos) => {
        const stand = new THREE.Group();
        stand.position.set(xPos, 0.14, 0);

        // Base plate
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.52), clampMat);
        base.position.y = 0.04;
        base.castShadow = true;
        stand.add(base);

        // Vertical post
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, PIPE_Y - 0.18, 16), clampMat);
        post.position.y = (PIPE_Y - 0.18) / 2 + 0.06;
        post.castShadow = true;
        stand.add(post);

        // Pipe V-jaw clamp collar
        const collar = new THREE.Mesh(new THREE.TorusGeometry(OUTER_RADIUS + 0.03, 0.045, 12, 24), accentMat);
        collar.rotation.y = Math.PI / 2;
        collar.position.y = PIPE_Y - 0.14;
        collar.castShadow = true;
        stand.add(collar);

        benchGroup.add(stand);
      });

      this.benchGroup = benchGroup;
      this.scene.add(benchGroup);

      // Subtle translucent AR ground anchor reticle (only shown in AR mode)
      const reticleGeo = new THREE.RingGeometry(0.95, 1.02, 48);
      reticleGeo.rotateX(-Math.PI / 2);
      this.arAnchorRing = new THREE.Mesh(
        reticleGeo,
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide,
        })
      );
      this.arAnchorRing.position.set(0, 0.02, 0);
      this.arAnchorRing.visible = false;
      this.arRoot.add(this.arAnchorRing);
    }

    buildGasCylinders() {
      const gasGroup = new THREE.Group();
      gasGroup.position.set(-2.55, 0.0, -1.05);
      gasGroup.rotation.y = 0.35;

      // Oxygen Cylinder (Tall, Dark Industrial Green/Black)
      const o2Mat = new THREE.MeshStandardMaterial({ color: 0x0f3d2e, roughness: 0.38, metalness: 0.45 });
      const o2Body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.65, 24), o2Mat);
      o2Body.position.set(-0.34, 0.825, 0);
      o2Body.castShadow = true;
      gasGroup.add(o2Body);

      const o2Dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), o2Mat);
      o2Dome.position.set(-0.34, 1.65, 0);
      gasGroup.add(o2Dome);

      // Acetylene Cylinder (Stouter, Maroon)
      const c2Mat = new THREE.MeshStandardMaterial({ color: 0x6b1525, roughness: 0.42, metalness: 0.38 });
      const c2Body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.32, 24), c2Mat);
      c2Body.position.set(0.32, 0.66, 0.08);
      c2Body.castShadow = true;
      gasGroup.add(c2Body);

      const c2Dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), c2Mat);
      c2Dome.position.set(0.32, 1.32, 0.08);
      gasGroup.add(c2Dome);

      // Brass Valve Tops & Animated Gauges
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.3, metalness: 0.85 });
      const dialMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.1 });
      const needleMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

      const buildRegulator = (x, y, z) => {
        const reg = new THREE.Group();
        reg.position.set(x, y, z);

        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.18, 12), brassMat);
        reg.add(stem);

        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 8, 16), brassMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.y = 0.12;
        reg.add(wheel);

        // Pressure Gauge face
        const gaugeRim = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 20), brassMat);
        gaugeRim.rotation.x = Math.PI / 2;
        gaugeRim.position.set(0.13, 0.03, 0.06);
        reg.add(gaugeRim);

        const dial = new THREE.Mesh(new THREE.CircleGeometry(0.095, 20), dialMat);
        dial.position.set(0.13, 0.03, 0.082);
        reg.add(dial);

        const needlePivot = new THREE.Group();
        needlePivot.position.set(0.13, 0.03, 0.086);
        const needle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.075, 0.004), needleMat);
        needle.position.y = 0.032;
        needlePivot.add(needle);
        reg.add(needlePivot);

        return { group: reg, wheel, needlePivot };
      };

      this.o2Reg = buildRegulator(-0.34, 1.92, 0);
      this.c2Reg = buildRegulator(0.32, 1.63, 0.08);
      gasGroup.add(this.o2Reg.group);
      gasGroup.add(this.c2Reg.group);

      this.gasGroup = gasGroup;
      this.scene.add(gasGroup);
    }

    buildCopperPipes() {
      const Shaders = ns.Shaders;

      const commonUniforms = () => ({
        uHeatMap: { value: this.heatTexture },
        uCleaned: { value: 0.0 },
        uXRay: { value: 0.0 },
        uIsOuterSleeve: { value: 0.0 },
        uTorchPos: { value: new THREE.Vector3(0, PIPE_Y, 0.6) },
        uTorchColor: { value: new THREE.Color(0x55aaff) },
        uTorchIntensity: { value: 0.0 },
        uTime: { value: 0.0 },
        uPipeCenterY: { value: PIPE_Y },
        uArScale: { value: 1.0 },
        uArOffset: { value: new THREE.Vector3(0, 0, 0) },
      });

      this.outerPipeMat = new THREE.ShaderMaterial({
        vertexShader: Shaders.CopperThermalVertexShader,
        fragmentShader: Shaders.CopperThermalFragmentShader,
        uniforms: { ...commonUniforms(), uIsOuterSleeve: { value: 1.0 } },
        transparent: true,
        side: THREE.DoubleSide,
      });

      this.innerPipeMat = new THREE.ShaderMaterial({
        vertexShader: Shaders.CopperThermalVertexShader,
        fragmentShader: Shaders.CopperThermalFragmentShader,
        uniforms: { ...commonUniforms(), uIsOuterSleeve: { value: 0.0 } },
        transparent: false,
        side: THREE.DoubleSide,
      });

      this.pipeGroup = new THREE.Group();

      // 1. Left Copper Pipe (Main body from x = -1.8 to -0.32)
      const leftMainGeo = new THREE.CylinderGeometry(INNER_RADIUS, INNER_RADIUS, 1.48, 48, 24, true);
      leftMainGeo.rotateZ(-Math.PI / 2);
      const leftMainMesh = new THREE.Mesh(leftMainGeo, this.innerPipeMat);
      leftMainMesh.position.set(-1.06, PIPE_Y, 0);
      leftMainMesh.castShadow = true;
      this.pipeGroup.add(leftMainMesh);

      // 2. Swaged Taper Transition (-0.32 to -0.24)
      const taperGeo = new THREE.CylinderGeometry(OUTER_RADIUS, INNER_RADIUS, 0.09, 48, 4, true);
      taperGeo.rotateZ(-Math.PI / 2);
      const taperMesh = new THREE.Mesh(taperGeo, this.outerPipeMat);
      taperMesh.position.set(-0.275, PIPE_Y, 0);
      this.pipeGroup.add(taperMesh);

      // 3. Outer Swaged Socket Collar (-0.24 to +0.02) — turns X-Ray translucent!
      const socketGeo = new THREE.CylinderGeometry(OUTER_RADIUS, OUTER_RADIUS, 0.28, 48, 12, true);
      socketGeo.rotateZ(-Math.PI / 2);
      const socketMesh = new THREE.Mesh(socketGeo, this.outerPipeMat);
      socketMesh.position.set(-0.10, PIPE_Y, 0);
      this.pipeGroup.add(socketMesh);

      // Outer socket lip ring
      const lipGeo = new THREE.RingGeometry(INNER_RADIUS + 0.008, OUTER_RADIUS, 48);
      lipGeo.rotateY(Math.PI / 2);
      const lipMesh = new THREE.Mesh(lipGeo, this.outerPipeMat);
      lipMesh.position.set(0.04, PIPE_Y, 0);
      this.pipeGroup.add(lipMesh);

      // 4. Right Inner Copper Pipe (slides into socket during Phase 1 Fit-Up!)
      const rightGeo = new THREE.CylinderGeometry(INNER_RADIUS, INNER_RADIUS, 2.04, 48, 32, true);
      rightGeo.rotateZ(-Math.PI / 2);
      this.rightPipeMesh = new THREE.Mesh(rightGeo, this.innerPipeMat);
      this.rightPipeMesh.position.set(0.76, PIPE_Y, 0); // Seated position: spans -0.26 to +1.78
      this.rightPipeMesh.castShadow = true;
      this.pipeGroup.add(this.rightPipeMesh);

      // 5. Internal Capillary Flow Visualizer Cylinder (visible in X-Ray mode!)
      this.capillaryMeshes = [];
      const NTHETA = this.engine.state.grid.NTHETA;
      const segArc = (Math.PI * 2) / NTHETA;
      for (let th = 0; th < NTHETA; th++) {
        const capMat = new THREE.MeshStandardMaterial({
          color: 0xdbeafe,
          emissive: 0xff6b1a,
          emissiveIntensity: 0.4,
          roughness: 0.25,
          metalness: 0.85,
          transparent: true,
          opacity: 0.0,
        });
        const capGeo = new THREE.BoxGeometry(0.24, 0.014, (INNER_RADIUS + 0.012) * segArc * 1.12);
        const capMesh = new THREE.Mesh(capGeo, capMat);
        const ang = th * segArc;
        const rMid = INNER_RADIUS + 0.015;
        capMesh.position.set(-0.10, PIPE_Y + Math.sin(ang) * rMid, Math.cos(ang) * rMid);
        capMesh.rotation.x = -ang;
        this.pipeGroup.add(capMesh);
        this.capillaryMeshes.push(capMesh);
      }

      // 6. Continuous Concave Capillary Meniscus Fillet Mesh (GPU-displaced liquid silver shoulder!)
      this.buildContinuousFillet();

      // 7. Subtle Joint Target Guide Ring (Visible in Guided Mode during Phase 4)
      const guideGeo = new THREE.TorusGeometry(OUTER_RADIUS + 0.025, 0.0035, 8, 48);
      guideGeo.rotateY(Math.PI / 2);
      this.jointGuideRing = new THREE.Mesh(
        guideGeo,
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22 })
      );
      this.jointGuideRing.position.set(0.04, PIPE_Y, 0);
      this.pipeGroup.add(this.jointGuideRing);

      this.arRoot.add(this.pipeGroup);
    }

    buildContinuousFillet() {
      const Shaders = ns.Shaders;
      const NTHETA = this.engine.state.grid.NTHETA;

      // 1D RGBA DataTexture (36x1) with LinearFilter & RepeatWrapping for silky 360° fillet interpolation
      this.filletBuffer = new Uint8Array(NTHETA * 4);
      this.filletTexture = new THREE.DataTexture(
        this.filletBuffer,
        NTHETA,
        1,
        THREE.RGBAFormat,
        THREE.UnsignedByteType
      );
      this.filletTexture.magFilter = THREE.LinearFilter;
      this.filletTexture.minFilter = THREE.LinearFilter;
      this.filletTexture.wrapS = THREE.RepeatWrapping;
      this.filletTexture.wrapT = THREE.ClampToEdgeWrapping;
      this.filletTexture.needsUpdate = true;

      // High-res continuous cylindrical ribbon (144 angular segs x 12 profile rings)
      const NSEG = 144;
      const NRINGS = 12;
      const vertCount = (NSEG + 1) * (NRINGS + 1);
      const positions = new Float32Array(vertCount * 3);
      const profileS = new Float32Array(vertCount);
      const thetas = new Float32Array(vertCount);
      const indices = [];

      let vi = 0;
      for (let r = 0; r <= NRINGS; r++) {
        const s = r / NRINGS;
        for (let c = 0; c <= NSEG; c++) {
          const theta = (c / NSEG) * Math.PI * 2;
          // Placeholder positions (vertex shader computes exact concave meniscus coordinates)
          positions[vi * 3] = 0.04 + s * 0.1;
          positions[vi * 3 + 1] = PIPE_Y + Math.sin(theta) * INNER_RADIUS;
          positions[vi * 3 + 2] = Math.cos(theta) * INNER_RADIUS;
          profileS[vi] = s;
          thetas[vi] = theta;
          vi++;
        }
      }

      const stride = NSEG + 1;
      for (let r = 0; r < NRINGS; r++) {
        for (let c = 0; c < NSEG; c++) {
          const a = r * stride + c;
          const b = a + 1;
          const d = (r + 1) * stride + c;
          const e = d + 1;
          indices.push(a, d, b);
          indices.push(b, d, e);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aProfileS', new THREE.BufferAttribute(profileS, 1));
      geo.setAttribute('aTheta', new THREE.BufferAttribute(thetas, 1));
      geo.setIndex(indices);
      geo.computeBoundingSphere();

      this.filletMat = new THREE.ShaderMaterial({
        vertexShader: Shaders.FilletVertexShader,
        fragmentShader: Shaders.FilletFragmentShader,
        uniforms: {
          uFilletMap: { value: this.filletTexture },
          uPipeCenterY: { value: PIPE_Y },
          uInnerRadius: { value: INNER_RADIUS },
          uOuterRadius: { value: OUTER_RADIUS },
          uTorchPos: { value: new THREE.Vector3(0, PIPE_Y, 0.6) },
          uTorchColor: { value: new THREE.Color(0x55aaff) },
          uTorchIntensity: { value: 0.0 },
          uTime: { value: 0.0 },
          uArScale: { value: 1.0 },
        },
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
      });

      this.filletMesh = new THREE.Mesh(geo, this.filletMat);
      this.filletMesh.frustumCulled = false;
      this.pipeGroup.add(this.filletMesh);
    }

    buildTorchAndFlame() {
      this.torchGroup = new THREE.Group();

      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.3, metalness: 0.86 });
      const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97349, roughness: 0.32, metalness: 0.85 });
      const gripMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.35 });

      // Torch local frame: Tip sits at origin (0,0,0), flame shoots along +Y, body extends along -Y & angled handle
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.09, 14), copperMat);
      tip.position.set(0, -0.045, 0);
      this.torchGroup.add(tip);

      // Curved swan-neck tube
      const neck1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.38, 12), copperMat);
      neck1.position.set(0, -0.26, 0);
      this.torchGroup.add(neck1);

      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 12), brassMat);
      elbow.position.set(0, -0.45, 0);
      this.torchGroup.add(elbow);

      // Handle angled downward/backward for ergonomic realism
      const handleGroup = new THREE.Group();
      handleGroup.position.set(0, -0.45, 0);
      handleGroup.rotation.x = 0.55;

      const neck2 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.24, 12), brassMat);
      neck2.position.y = -0.12;
      handleGroup.add(neck2);

      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.52, 16), gripMat);
      grip.position.y = -0.46;
      handleGroup.add(grip);

      // Dual Torch Valves (Green O2, Red C2H2)
      const o2KnobMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4, metalness: 0.3 });
      const c2KnobMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4, metalness: 0.3 });

      this.torchO2Knob = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.028, 12), o2KnobMat);
      this.torchO2Knob.rotation.z = Math.PI / 2;
      this.torchO2Knob.position.set(0.07, -0.68, 0.02);
      handleGroup.add(this.torchO2Knob);

      this.torchC2Knob = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.028, 12), c2KnobMat);
      this.torchC2Knob.rotation.z = Math.PI / 2;
      this.torchC2Knob.position.set(-0.07, -0.68, 0.02);
      handleGroup.add(this.torchC2Knob);

      this.torchGroup.add(handleGroup);

      // --- Multi-layered Dynamic Flame Cones (originating at tip y = 0, pointing +Y) ---
      const makeConeGeo = (radius, height) => {
        const geo = new THREE.ConeGeometry(radius, height, 20, 8, true);
        geo.translate(0, height / 2, 0); // Base at y = 0, tip at y = +height
        return geo;
      };

      const Shaders = ns.Shaders;

      // 1. Inner Cone (Sharp cyan-white luminous core)
      this.innerFlameMat = new THREE.ShaderMaterial({
        vertexShader: Shaders.FlameVertexShader,
        fragmentShader: Shaders.FlameFragmentShader,
        uniforms: {
          uColorCore: { value: new THREE.Color(0xe0f8ff) },
          uColorTip: { value: new THREE.Color(0x38bdf8) },
          uOpacity: { value: 0.95 },
          uTime: { value: 0 },
          uFlicker: { value: 0.2 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.innerConeMesh = new THREE.Mesh(makeConeGeo(0.024, 1.0), this.innerFlameMat);
      this.torchGroup.add(this.innerConeMesh);

      // 2. Acetylene Feather (Visible in carburizing flame)
      this.featherFlameMat = new THREE.ShaderMaterial({
        vertexShader: Shaders.FlameVertexShader,
        fragmentShader: Shaders.FlameFragmentShader,
        uniforms: {
          uColorCore: { value: new THREE.Color(0xfffbeb) },
          uColorTip: { value: new THREE.Color(0xfbbf24) },
          uOpacity: { value: 0.65 },
          uTime: { value: 0 },
          uFlicker: { value: 0.8 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.featherConeMesh = new THREE.Mesh(makeConeGeo(0.038, 1.0), this.featherFlameMat);
      this.torchGroup.add(this.featherConeMesh);

      // 3. Outer Flame Envelope (Soft blue-violet or orange-yellow)
      this.outerFlameMat = new THREE.ShaderMaterial({
        vertexShader: Shaders.FlameVertexShader,
        fragmentShader: Shaders.FlameFragmentShader,
        uniforms: {
          uColorCore: { value: new THREE.Color(0x3b82f6) },
          uColorTip: { value: new THREE.Color(0x7c3aed) },
          uOpacity: { value: 0.45 },
          uTime: { value: 0 },
          uFlicker: { value: 1.2 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.outerConeMesh = new THREE.Mesh(makeConeGeo(0.068, 1.0), this.outerFlameMat);
      this.torchGroup.add(this.outerConeMesh);

      this.arRoot.add(this.torchGroup);
    }

    buildSilfosRod() {
      this.rodGroup = new THREE.Group();

      // Authentic flat rectangular Sil-Fos 15 copper-phosphorus brazing alloy strip
      this.rodMat = new THREE.MeshStandardMaterial({
        color: 0xb68568,
        roughness: 0.34,
        metalness: 0.84,
      });
      const rodGeo = new THREE.BoxGeometry(0.026, 1.32, 0.011);
      rodGeo.translate(0, 0.70, 0); // Starts slightly above tapered molten tip
      this.rodMesh = new THREE.Mesh(rodGeo, this.rodMat);
      this.rodGroup.add(this.rodMesh);

      // Tapered glowing molten tip & liquid wetting bridge (no round ball!)
      this.rodTipMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: 0xff5a14,
        emissiveIntensity: 0,
        roughness: 0.14,
        metalness: 0.94,
        transparent: true,
        opacity: 0.96,
      });
      const tipGeo = new THREE.CylinderGeometry(0.013, 0.004, 0.075, 10);
      tipGeo.scale(1.0, 1.0, 0.52); // Flattened to match Sil-Fos strip
      tipGeo.translate(0, 0.032, 0);
      this.rodTip = new THREE.Mesh(tipGeo, this.rodTipMat);
      this.rodGroup.add(this.rodTip);

      // Liquid wetting puddle bridge when actively melting into cherry-red seam
      this.meltBridgeMat = new THREE.MeshBasicMaterial({
        color: 0xffd6a5,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const bridgeGeo = new THREE.ConeGeometry(0.028, 0.055, 12, 1, true);
      bridgeGeo.translate(0, 0.012, 0);
      this.meltBridge = new THREE.Mesh(bridgeGeo, this.meltBridgeMat);
      this.rodGroup.add(this.meltBridge);

      this.rodGroup.visible = false;
      this.arRoot.add(this.rodGroup);
    }

    buildParticles() {
      // 1. Sparks (Spark lighter + Backfire + Burn-through)
      this.maxSparks = 70;
      this.sparkData = [];
      const sparkPos = new Float32Array(this.maxSparks * 3);
      for (let i = 0; i < this.maxSparks; i++) {
        this.sparkData.push({
          alive: false,
          life: 0,
          maxLife: 0.4,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
        });
        sparkPos[i * 3 + 1] = -50;
      }
      const sparkGeo = new THREE.BufferGeometry();
      sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
      const sparkMat = new THREE.PointsMaterial({
        color: 0xffd166,
        size: 0.055,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.sparkMat = sparkMat;
      this.sparkPoints = new THREE.Points(sparkGeo, sparkMat);
      this.arRoot.add(this.sparkPoints);

      // 2. Carburizing Soot Smoke Particles
      this.maxSmoke = 40;
      this.smokeData = [];
      const smokePos = new Float32Array(this.maxSmoke * 3);
      for (let i = 0; i < this.maxSmoke; i++) {
        this.smokeData.push({ alive: false, life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() });
        smokePos[i * 3 + 1] = -50;
      }
      const smokeGeo = new THREE.BufferGeometry();
      smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
      const smokeMat = new THREE.PointsMaterial({
        color: 0x1e222a,
        size: 0.14,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      this.smokeMat = smokeMat;
      this.smokePoints = new THREE.Points(smokeGeo, smokeMat);
      this.arRoot.add(this.smokePoints);

      // 3. 3D Soap Leak Test Bubbles (InstancedMesh of glossy translucent spheres!)
      this.maxBubbles = 90;
      this.bubbleData = [];
      const bubbleGeo = new THREE.SphereGeometry(0.032, 12, 12);
      const bubbleMat = new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.28,
        roughness: 0.06,
        metalness: 0.1,
        transparent: true,
        opacity: 0.72,
      });
      this.bubbleInstanced = new THREE.InstancedMesh(bubbleGeo, bubbleMat, this.maxBubbles);
      this.bubbleDummy = new THREE.Object3D();
      for (let i = 0; i < this.maxBubbles; i++) {
        this.bubbleData.push({
          alive: false,
          life: 0,
          maxLife: 1.5,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          scale: 1,
        });
        this.bubbleDummy.position.set(0, -50, 0);
        this.bubbleDummy.scale.set(0.001, 0.001, 0.001);
        this.bubbleDummy.updateMatrix();
        this.bubbleInstanced.setMatrixAt(i, this.bubbleDummy.matrix);
      }
      this.arRoot.add(this.bubbleInstanced);
    }

    spawnSparks(origin, count, speed) {
      let spawned = 0;
      for (let i = 0; i < this.maxSparks && spawned < count; i++) {
        const sp = this.sparkData[i];
        if (!sp.alive) {
          sp.alive = true;
          sp.life = 0;
          sp.maxLife = 0.25 + Math.random() * 0.35;
          sp.pos.copy(origin);
          sp.vel.set(
            (Math.random() - 0.5) * speed,
            (Math.random() * 0.8 + 0.2) * speed,
            (Math.random() - 0.5) * speed
          );
          spawned++;
        }
      }
    }

    triggerSparkBurst() {
      const tipWorld = new THREE.Vector3(0, 0.04, 0);
      this.torchGroup.localToWorld(tipWorld);
      this.arRoot.worldToLocal(tipWorld);
      this.spawnSparks(tipWorld, 24, 2.2);
    }

    requestXRAnchorInFront() {
      this.xrPendingAnchor = true;
    }

    applyARTransform() {
      const s = this.isARMode ? this.arScale : 1.0;
      this.arRoot.scale.setScalar(s);

      if (this.isARMode && this.renderer.xr.isPresenting) {
        // In WebXR (1 unit = 1m): anchor copper pipe cleanly ~0.52m in front of phone so user can walk/hover 360° around it!
        if (this.xrPendingAnchor || !this.xrAnchorLocked) {
          const xrCam = this.renderer.xr.getCamera();
          xrCam.updateMatrixWorld();
          const camPos = new THREE.Vector3();
          const camQuat = new THREE.Quaternion();
          xrCam.matrixWorld.decompose(camPos, camQuat, new THREE.Vector3());

          const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camQuat);
          fwd.y = 0;
          if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
          fwd.normalize();

          this.arOffset.set(
            camPos.x + fwd.x * 0.54,
            camPos.y - PIPE_Y * s - 0.08,
            camPos.z + fwd.z * 0.54
          );
          this.xrPendingAnchor = false;
          this.xrAnchorLocked = true;
        }
      } else if (this.isARMode) {
        // Keep pipe centered nicely at PIPE_Y while physically resizing the whole assembly!
        this.arOffset.set(0, PIPE_Y * (1.0 - s), 0);
        this.xrAnchorLocked = false;
      } else {
        this.arOffset.set(0, 0, 0);
        this.xrAnchorLocked = false;
      }

      this.arRoot.position.copy(this.arOffset);
      if (this.sparkMat) this.sparkMat.size = 0.055 * s;
      if (this.smokeMat) this.smokeMat.size = 0.14 * s;
    }

    setARModeVisuals(enabled, scale) {
      this.isARMode = enabled;
      this.arScale = scale || (enabled ? 0.5 : 1.0);

      if (enabled) {
        this.scene.background = null;
        this.scene.fog = null;
        this.renderer.setClearColor(0x000000, 0);
        if (this.benchGroup) this.benchGroup.visible = false;
        if (this.gasGroup) this.gasGroup.visible = false;
        if (this.arAnchorRing) this.arAnchorRing.visible = true;
      } else {
        this.renderer.xr.enabled = false;
        this.scene.background = this.bgColor3D;
        this.scene.fog = this.fog3D;
        this.renderer.setClearColor(0x0b101b, 1);
        if (this.benchGroup) this.benchGroup.visible = true;
        if (this.gasGroup) this.gasGroup.visible = true;
        if (this.arAnchorRing) this.arAnchorRing.visible = false;
      }
      this.applyARTransform();
    }

    setARScale(scale) {
      this.arScale = Math.max(0.1, Math.min(1.5, scale));
      this.applyARTransform();
    }

    enableWebXRSession(session) {
      this.renderer.xr.enabled = true;
      this.renderer.xr.setReferenceSpaceType('local');
      this.renderer.xr.setSession(session);
      this.applyARTransform();
    }

    // Kamera sentiasa melihat paip mendatar; di belakang paip, kiri/kanan & atas/bawah ikut skrin
    orientCamera(dt) {
      const z = this.camPosCurrent.z;
      if (this.camBehind ? z > 0.12 : z < -0.12) this.camBehind = !this.camBehind;
      const target = this.camBehind ? Math.PI : 0;
      this.camRoll += (target - this.camRoll) * Math.min(1, dt * 12);
      if (Math.abs(target - this.camRoll) < 0.002) this.camRoll = target;
      this.viewSign = Math.cos(this.camRoll);

      const fwd = new THREE.Vector3().subVectors(this.camLookAt, this.camPosCurrent).normalize();
      const axis = new THREE.Vector3(1, 0, 0);
      const up = new THREE.Vector3().crossVectors(axis, fwd).normalize();
      this.camera.up.copy(up.multiplyScalar(this.viewSign).addScaledVector(axis, Math.sin(this.camRoll)));
      this.camera.lookAt(this.camLookAt);
    }

    // Ingat di mana kursor berhenti pada sambungan sebelum ia bergerak ke butang Suap Rod
    trackWorkPointer(dt) {
      const d = this.dwell;
      if (Math.hypot(this.pointerNormX - d.x, this.pointerNormY - d.y) > 0.02) {
        d.x = this.pointerNormX;
        d.y = this.pointerNormY;
        d.sec = 0;
        return;
      }
      d.sec += dt;
      if (d.sec > 0.25 && Math.abs(d.x * 1.15) < 0.36) {
        this.workPointer.x = d.x;
        this.workPointer.y = d.y;
      }
    }

    // Tetikus menekan butang Suap Rod: kembalikan sumpitan ke titik kerja pada sambungan
    returnTorchToJoint() {
      this.pointerNormX = this.workPointer.x;
      this.pointerNormY = this.workPointer.y;
    }

    bindEvents() {
      const dom = this.renderer.domElement;

      dom.addEventListener('contextmenu', (e) => e.preventDefault());

      const updateNormFromClient = (clientX, clientY) => {
        const rect = dom.getBoundingClientRect();
        this.pointerNormX = ((clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNormY = -(((clientY - rect.top) / rect.height) * 2 - 1);
      };

      dom.addEventListener('pointerdown', (e) => {
        if (ns.Audio) ns.Audio.init();
        this.lastInputTouch = e.pointerType === 'touch' || e.pointerType === 'pen';

        // Touch / Pen: 1 finger aims torch smoothly (NO accidental rod feeding!); 2 fingers pinch/orbit
        if (e.pointerType === 'touch' || e.pointerType === 'pen') {
          if (dom.setPointerCapture) {
            try { dom.setPointerCapture(e.pointerId); } catch (err) {}
          }
          this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });

          if (this.activeTouches.size === 1) {
            updateNormFromClient(e.clientX, e.clientY);
            this.handheldDragLastX = e.clientX;
            this.handheldDragLastY = e.clientY;
          } else if (this.activeTouches.size === 2) {
            const pts = Array.from(this.activeTouches.values());
            this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            this.pinchStartDistanceMm = this.engine.state.torch.distanceMm;
            this.pinchStartArScale = this.arScale;
            this.twoFingerLastX = (pts[0].x + pts[1].x) * 0.5;
            this.twoFingerLastY = (pts[0].y + pts[1].y) * 0.5;
          }
          return;
        }

        // Mouse controls (Desktop)
        if (e.button === 2 || e.shiftKey) {
          this.isRightDragging = true;
          this.lastPointerX = e.clientX;
          this.lastPointerY = e.clientY;
        } else if (e.button === 0 && this.engine.state.phase === 4) {
          this.engine.state.brazing.rodFeeding = true;
        }
      });

      const handleTouchEnd = (e) => {
        if (e.pointerType === 'touch' || e.pointerType === 'pen') {
          this.activeTouches.delete(e.pointerId);
          if (this.activeTouches.size < 2) {
            this.pinchStartDist = null;
          }
          return;
        }
        if (e.button === 2 || e.shiftKey) {
          this.isRightDragging = false;
        }
        if (e.button === 0) {
          this.engine.state.brazing.rodFeeding = false;
        }
      };

      window.addEventListener('pointerup', handleTouchEnd);
      window.addEventListener('pointercancel', handleTouchEnd);

      dom.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch' || e.pointerType === 'pen') {
          if (!this.activeTouches.has(e.pointerId)) return;
          this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });

          if (this.activeTouches.size === 1) {
            const handheldAR = this.isARMode && ns.AR && ns.AR.handheldMode && !this.renderer.xr.isPresenting;
            if (handheldAR && this.engine.state.phase === 4) {
              // In Handheld Camera AR, dragging 1 finger smoothly hovers around the copper pipe!
              const dx = e.clientX - this.handheldDragLastX;
              const dy = e.clientY - this.handheldDragLastY;
              this.handheldDragLastX = e.clientX;
              this.handheldDragLastY = e.clientY;
              ns.AR.axialBase = Math.max(-1.15, Math.min(1.15, ns.AR.axialBase + dx * 0.0045 * this.viewSign));
              this.engine.state.torch.cameraAzimuth += dy * 0.012;
            } else {
              // Standard touch: single finger glides the torch along & around the copper pipe
              updateNormFromClient(e.clientX, e.clientY);
            }
          } else if (this.activeTouches.size === 2) {
            const pts = Array.from(this.activeTouches.values());
            const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            const midX = (pts[0].x + pts[1].x) * 0.5;
            const midY = (pts[0].y + pts[1].y) * 0.5;

            // Pinch in AR (outside Phase 4) resizes the AR objects directly; in Phase 4 adjusts torch distance
            if (this.pinchStartDist && this.pinchStartDist > 10) {
              const deltaPx = curDist - this.pinchStartDist;
              if (this.isARMode && this.engine.state.phase !== 4 && ns.AR) {
                const nextScale = this.pinchStartArScale * (curDist / this.pinchStartDist);
                ns.AR.setARScale(nextScale);
              } else {
                const nextDist = this.pinchStartDistanceMm - deltaPx * 0.045;
                this.engine.state.torch.distanceMm = Math.max(1.2, Math.min(24.0, nextDist));
              }
            }

            // 2-finger drag orbits camera 360° around the pipe
            const dx = midX - this.twoFingerLastX;
            const dy = midY - this.twoFingerLastY;
            this.twoFingerLastX = midX;
            this.twoFingerLastY = midY;
            this.engine.state.torch.cameraAzimuth += dy * 0.014 + dx * 0.008;
          }
          return;
        }

        // Desktop mouse move
        this.lastInputTouch = false;
        updateNormFromClient(e.clientX, e.clientY);
        if (this.isRightDragging) {
          const dx = e.clientX - this.lastPointerX;
          const dy = e.clientY - this.lastPointerY;
          this.lastPointerX = e.clientX;
          this.lastPointerY = e.clientY;
          this.engine.state.torch.cameraAzimuth += dy * 0.012 + dx * 0.008;
        }
      });

      dom.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const t = this.engine.state.torch;
          t.distanceMm = Math.max(1.2, Math.min(24.0, t.distanceMm + e.deltaY * 0.012));
        },
        { passive: false }
      );

      window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        this.keysDown[e.code] = true;
        if (e.code === 'Space' && this.engine.state.phase === 4) {
          e.preventDefault();
          if (ns.Audio) ns.Audio.init();
          this.engine.state.brazing.rodFeeding = true;
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keysDown[e.code] = false;
        if (e.code === 'Space') {
          this.engine.state.brazing.rodFeeding = false;
        }
      });

      window.addEventListener('resize', () => {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
      });
    }

    syncHeatTexture() {
      const g = this.engine.state.grid;
      const buf = this.heatBuffer;
      const NX = g.NX;
      const NTHETA = g.NTHETA;

      for (let th = 0; th < NTHETA; th++) {
        const capVal = Math.min(255, Math.round(g.capillary[th] * 255));
        const burnVal = Math.min(255, Math.round(g.burnThrough[th] * 255));

        for (let ix = 0; ix < NX; ix++) {
          const gridIdx = ix * NTHETA + th;
          const texIdx = (th * NX + ix) * 4;

          const tNorm = Math.max(0, Math.min(1, (g.temp[gridIdx] - 26.0) / 1174.0));
          const oxSoot = Math.max(0, Math.min(1, g.oxidation[gridIdx] * 0.65 + g.soot[gridIdx] * 0.95));

          buf[texIdx] = Math.round(tNorm * 255);
          buf[texIdx + 1] = Math.round(oxSoot * 255);
          buf[texIdx + 2] = capVal;
          buf[texIdx + 3] = burnVal;
        }
      }
      this.heatTexture.needsUpdate = true;
    }

    updateSceneVisuals(dt, elapsed) {
      const s = this.engine.state;
      const t = s.torch;
      const g = s.grid;

      // Keyboard camera rotation around pipe (A/D or Left/Right)
      if (this.keysDown['KeyA'] || this.keysDown['ArrowLeft']) {
        t.cameraAzimuth -= dt * 1.85;
      }
      if (this.keysDown['KeyD'] || this.keysDown['ArrowRight']) {
        t.cameraAzimuth += dt * 1.85;
      }
      if (this.keysDown['KeyW'] || this.keysDown['ArrowUp']) {
        t.distanceMm = Math.max(1.2, t.distanceMm - dt * 10);
      }
      if (this.keysDown['KeyS'] || this.keysDown['ArrowDown']) {
        t.distanceMm = Math.min(24.0, t.distanceMm + dt * 10);
      }

      // 1. Update Right Pipe Fit-Up Slide Position
      // Seated at x = 0.76; separated at x = 1.24 when !fitted
      this.rightPipeMesh.position.x = 1.24 - s.prep.fitProgress * 0.48;

      // 2. Update Cylinders & Regulator Needles
      this.o2Reg.needlePivot.rotation.z = 2.1 - (s.gas.o2Pressure / 3.5) * 4.2;
      this.c2Reg.needlePivot.rotation.z = 2.1 - (s.gas.c2h2Pressure / 1.5) * 4.2;
      this.o2Reg.wheel.rotation.z = s.gas.o2CylinderOpen ? 1.5 : 0;
      this.c2Reg.wheel.rotation.z = s.gas.c2h2CylinderOpen ? 1.5 : 0;

      // 3. Camera Positioning by Phase (Smooth Lerp; bypassed when WebXR controls pose)
      this.applyARTransform();

      const handheldAR = this.isARMode && ns.AR && ns.AR.handheldMode && s.phase === 4;

      if (!this.renderer.xr.isPresenting) {
        let desiredCamPos = new THREE.Vector3();
        let desiredLook = new THREE.Vector3(0, PIPE_Y, 0);

        const gyroPitch = this.isARMode && ns.AR && ns.AR.gyroEnabled ? ns.AR.gyroOffsetPitch : 0;
        const gyroYaw = this.isARMode && ns.AR && ns.AR.gyroEnabled ? ns.AR.gyroOffsetYaw : 0;
        const gyroOrbit = this.isARMode && ns.AR && ns.AR.gyroEnabled ? ns.AR.gyroOrbitRad : 0;

        if (s.phase === 2 && !this.isARMode) {
          // Focus gently toward gas cylinders & regulators
          desiredCamPos.set(-1.35, 1.95, 2.35);
          desiredLook.set(-1.95, 1.32, -0.75);
        } else if (s.phase === 3) {
          // Close-up side framing of torch nozzle & flame tuning!
          desiredCamPos.set(0.35 + gyroYaw * 0.6, 1.38 + gyroPitch * 0.4, 2.25);
          desiredLook.set(0.05, 1.15, 0.25);
        } else if (handheldAR) {
          // Handheld Camera-Passthrough AR: moving phone around pipe orbits 360° & pushing phone forward/back changes distance!
          const arS = Math.max(0.15, this.arScale);
          // Map torch.distanceMm (1.2..24mm) directly to physical phone-to-pipe camera proximity
          const camDist = (0.65 + (t.distanceMm / 24.0) * 1.45) * (0.65 + arS * 0.7);
          const hoverAz = t.cameraAzimuth + gyroOrbit;
          const hoverX = Math.max(-1.15, Math.min(1.15, t.axialPos));
          desiredCamPos.set(
            hoverX,
            PIPE_Y + Math.sin(hoverAz) * camDist,
            Math.cos(hoverAz) * camDist
          );
          desiredLook.set(hoverX * 0.85, PIPE_Y, 0.0);
        } else {
          // Orbit around pipe centerline (X-axis) while keeping camera clear above workbench!
          const camR = s.phase === 5 ? 2.55 : 2.35;
          const az = t.cameraAzimuth + gyroPitch * 0.85;
          const sinA = Math.sin(az);
          const cosA = Math.cos(az);
          // Prevent clipping below the firebricks in 3D mode (in AR mode, underside is completely open!)
          const rawY = PIPE_Y + sinA * camR * 0.82 + 0.22;
          const safeY = this.isARMode ? rawY : Math.max(0.24, rawY);
          const safeZ = !this.isARMode && Math.abs(cosA) < 0.22 && rawY < 0.24 ? (cosA >= 0 ? 1.45 : -1.45) : cosA * camR;
          desiredCamPos.set(
            (s.phase === 1 ? 0.35 : 0.18) + gyroYaw * 0.85,
            safeY,
            safeZ
          );
          desiredLook.set(0.0, PIPE_Y, 0.0);
        }

        this.camPosCurrent.lerp(desiredCamPos, Math.min(1, dt * 7.5));
        this.camLookAt.lerp(desiredLook, Math.min(1, dt * 7.5));
        this.camera.position.copy(this.camPosCurrent);
        this.orientCamera(dt);
      }
      if (s.phase === 4) this.trackWorkPointer(dt);

      // 4. Torch Positioning & Aiming
      if (handheldAR && this.renderer.xr.isPresenting) {
        // --- TRUE 6-DoF WEBXR HANDHELD PHONE-AS-TORCH ---
        // Torch physically moves with the user's hand holding the phone!
        const xrCam = this.renderer.xr.getCamera();
        xrCam.updateMatrixWorld();
        const camPos = new THREE.Vector3();
        const camQuat = new THREE.Quaternion();
        xrCam.matrixWorld.decompose(camPos, camQuat, new THREE.Vector3());

        // Ergonomic handheld torch position just below-right of phone screen, aiming straight forward
        const handOffsetWorld = new THREE.Vector3(0.045, -0.065, -0.22).applyQuaternion(camQuat);
        const tipWorld = camPos.clone().add(handOffsetWorld);

        // Convert world tip into arRoot local space (pipe coordinates)
        const tipLocal = tipWorld.clone();
        this.arRoot.worldToLocal(tipLocal);
        this.torchGroup.position.lerp(tipLocal, Math.min(1, dt * 22));

        // Flame points straight along the phone's forward aiming vector (slightly angled toward screen center)
        const aimDirWorld = new THREE.Vector3(-0.14, 0.18, -1.0).normalize().applyQuaternion(camQuat);
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), aimDirWorld);
        this.torchGroup.quaternion.slerp(quat, Math.min(1, dt * 22));

        // Compute real 3D physical distance & 360° angle from phone-held torch tip to copper pipe surface!
        const dy = tipLocal.y - PIPE_Y;
        const dz = tipLocal.z;
        const radialDist = Math.hypot(dy, dz);
        const gapUnits = radialDist - OUTER_RADIUS;

        t.axialPos = Math.max(-1.65, Math.min(1.65, tipLocal.x));
        t.angleRad = Math.atan2(dy, dz);
        t.distanceMm = Math.max(1.0, Math.min(32.0, gapUnits * 40.0));
      } else if (handheldAR) {
        // --- CAMERA-PASSTHROUGH HANDHELD AR (iPad / iPhone / Android) ---
        // Torch stays held in the user's hand at bottom-right of phone view and aims directly at the copper seam!
        const gyroOrbit = ns.AR && ns.AR.gyroEnabled ? ns.AR.gyroOrbitRad : 0;
        const gyroYaw = ns.AR && ns.AR.gyroEnabled ? ns.AR.gyroOffsetYaw : 0;

        // If desktop mouse is active (no gyro), allow gentle mouse sweep to complement phone motion
        // (sentuhan & giroskop guna kedudukan asas + offset mutlak, jadi sumpitan tidak hanyut / melantun)
        const useMouse = !ns.AR.gyroEnabled && !this.lastInputTouch;
        const aimAxial = useMouse
          ? Math.max(-1.15, Math.min(1.15, this.pointerNormX * 1.15 * this.viewSign))
          : Math.max(-1.15, Math.min(1.15, ns.AR.axialBase + gyroYaw * 1.6 * this.viewSign));
        const aimAngle = t.cameraAzimuth + gyroOrbit + (useMouse ? this.pointerNormY * 0.45 * this.viewSign : 0);

        t.axialPos += (aimAxial - t.axialPos) * Math.min(1, dt * 12);
        t.angleRad = aimAngle;

        const distWorld = OUTER_RADIUS + 0.055 + (t.distanceMm / 25.0) * 0.58;
        const ny = Math.sin(t.angleRad);
        const nz = Math.cos(t.angleRad);

        const surfacePt = new THREE.Vector3(t.axialPos, PIPE_Y + ny * OUTER_RADIUS, nz * OUTER_RADIUS);
        const tipPos = new THREE.Vector3(
          t.axialPos + 0.14,
          PIPE_Y + ny * distWorld - 0.04,
          nz * distWorld
        );
        this.torchGroup.position.lerp(tipPos, Math.min(1, dt * 16));

        const aimDir = new THREE.Vector3().subVectors(surfacePt, tipPos).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), aimDir);
        this.torchGroup.quaternion.slerp(quat, Math.min(1, dt * 18));
      } else if (s.phase === 4) {
        // Map pointer onto axial X (-1.15 to +1.15) & circumferential offset relative to current camera view
        const targetAxial = Math.max(-1.15, Math.min(1.15, this.pointerNormX * 1.15 * this.viewSign));
        t.axialPos += (targetAxial - t.axialPos) * Math.min(1, dt * 14);

        const targetAngle = t.cameraAzimuth + this.pointerNormY * 0.72 * this.viewSign;
        t.angleRad = targetAngle;

        // Place torch tip at distanceMm away from copper surface
        const distWorld = OUTER_RADIUS + 0.06 + (t.distanceMm / 25.0) * 0.58;
        const ny = Math.sin(t.angleRad);
        const nz = Math.cos(t.angleRad);

        // Aim flame inward toward pipe surface at ~45 deg axial sweep
        const surfacePt = new THREE.Vector3(t.axialPos, PIPE_Y + ny * OUTER_RADIUS, nz * OUTER_RADIUS);
        const tipPos = new THREE.Vector3(
          t.axialPos + 0.16, // ~35-45 deg tilt along pipe
          PIPE_Y + ny * distWorld,
          nz * distWorld
        );
        this.torchGroup.position.copy(tipPos);

        // Align local +Y of torchGroup to point from tipPos -> surfacePt
        const aimDir = new THREE.Vector3().subVectors(surfacePt, tipPos).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), aimDir);
        this.torchGroup.quaternion.slerp(quat, Math.min(1, dt * 16));
      } else if (s.phase === 3) {
        // Inspection horizontal pose so flame cones & feather are super clear!
        this.torchGroup.position.lerp(new THREE.Vector3(-0.35, 1.18, 0.45), Math.min(1, dt * 6));
        const aimDir = new THREE.Vector3(1, 0.05, -0.05).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), aimDir);
        this.torchGroup.quaternion.slerp(quat, Math.min(1, dt * 8));
      } else {
        // Resting parked pose to the side during Phase 1, 2, 5
        this.torchGroup.position.lerp(new THREE.Vector3(1.55, 0.35, 0.85), Math.min(1, dt * 5));
        const restDir = new THREE.Vector3(-0.4, 0.85, -0.2).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), restDir);
        this.torchGroup.quaternion.slerp(quat, Math.min(1, dt * 6));
      }

      // Spin valve knobs on 3D torch handle
      this.torchO2Knob.rotation.x = t.o2Valve * Math.PI * 3;
      this.torchC2Knob.rotation.x = t.c2h2Valve * Math.PI * 3;

      // 5. Update Dynamic Flame Visuals & Lighting
      const isLit = t.lit;
      this.innerConeMesh.visible = isLit;
      this.outerConeMesh.visible = isLit;
      this.featherConeMesh.visible = isLit && t.featherLen > 0.02;

      let flameLightColor = new THREE.Color(0x4ea8ff);
      let flameLightIntensity = 0;

      if (isLit) {
        this.innerFlameMat.uniforms.uTime.value = elapsed;
        this.featherFlameMat.uniforms.uTime.value = elapsed;
        this.outerFlameMat.uniforms.uTime.value = elapsed;

        const backfireFlash = s.brazing.backfireTimer > 0 ? 1.8 : 1.0;

        this.innerConeMesh.scale.set(1.0, Math.max(0.08, t.innerConeLen * 0.72), 1.0);
        this.featherConeMesh.scale.set(1.0, Math.max(0.05, t.featherLen * 0.88), 1.0);
        this.outerConeMesh.scale.set(1.0, Math.max(0.2, t.outerFlameLen * 0.65), 1.0);

        if (t.flameType === 'carburizing') {
          this.innerFlameMat.uniforms.uColorCore.value.setHex(0xfff3c4);
          this.innerFlameMat.uniforms.uColorTip.value.setHex(0xf59e0b);
          this.outerFlameMat.uniforms.uColorCore.value.setHex(0xf97316);
          this.outerFlameMat.uniforms.uColorTip.value.setHex(0xb45309);
          this.outerFlameMat.uniforms.uOpacity.value = 0.62;
          flameLightColor.setHex(0xff8c2b);
          flameLightIntensity = 1.6 * t.flamePower * backfireFlash;
        } else if (t.flameType === 'neutral') {
          this.innerFlameMat.uniforms.uColorCore.value.setHex(0xf0fbff);
          this.innerFlameMat.uniforms.uColorTip.value.setHex(0x38bdf8);
          this.outerFlameMat.uniforms.uColorCore.value.setHex(0x2563eb);
          this.outerFlameMat.uniforms.uColorTip.value.setHex(0x6366f1);
          this.outerFlameMat.uniforms.uOpacity.value = 0.42;
          flameLightColor.setHex(0x60a5fa);
          flameLightIntensity = 2.0 * t.flamePower * backfireFlash;
        } else {
          // Oxidizing: sharp pale violet-blue cone
          this.innerFlameMat.uniforms.uColorCore.value.setHex(0xe0e7ff);
          this.innerFlameMat.uniforms.uColorTip.value.setHex(0x818cf8);
          this.outerFlameMat.uniforms.uColorCore.value.setHex(0x4f46e5);
          this.outerFlameMat.uniforms.uColorTip.value.setHex(0x312e81);
          this.outerFlameMat.uniforms.uOpacity.value = 0.36;
          flameLightColor.setHex(0x818cf8);
          flameLightIntensity = 2.3 * t.flamePower * backfireFlash;
        }

        // Emit soot smoke in carburizing flame (in arRoot local space)
        if (t.flameType === 'carburizing' && Math.random() < 0.35) {
          const tipLocal = new THREE.Vector3(0, t.outerFlameLen * 0.55, 0);
          this.torchGroup.localToWorld(tipLocal);
          this.arRoot.worldToLocal(tipLocal);
          for (let i = 0; i < this.maxSmoke; i++) {
            if (!this.smokeData[i].alive) {
              this.smokeData[i].alive = true;
              this.smokeData[i].life = 0;
              this.smokeData[i].pos.copy(tipLocal);
              this.smokeData[i].vel.set((Math.random() - 0.5) * 0.25, 0.7 + Math.random() * 0.4, (Math.random() - 0.5) * 0.25);
              break;
            }
          }
        }
      }

      // Position dynamic torch PointLight at flame tip (local inside arRoot) & world pos for shaders
      const flameTipWorld = new THREE.Vector3(0, 0.16, 0);
      this.torchGroup.localToWorld(flameTipWorld);
      const flameTipArLocal = flameTipWorld.clone();
      this.arRoot.worldToLocal(flameTipArLocal);
      this.torchLight.position.copy(flameTipArLocal);
      this.torchLight.color.copy(flameLightColor);
      this.torchLight.intensity = flameLightIntensity;

      // 6. Update Copper Pipe Shader Uniforms & Hot Bounce Glow
      const targetCleaned = s.prep.cleaned ? 1.0 : 0.0;
      const targetXRay = s.xrayMode ? 1.0 : 0.0;
      const activeArScale = this.isARMode ? this.arScale : 1.0;
      [this.outerPipeMat, this.innerPipeMat].forEach((mat) => {
        mat.uniforms.uCleaned.value += (targetCleaned - mat.uniforms.uCleaned.value) * Math.min(1, dt * 5);
        mat.uniforms.uXRay.value += (targetXRay - mat.uniforms.uXRay.value) * Math.min(1, dt * 7);
        mat.uniforms.uTorchPos.value.copy(flameTipWorld);
        mat.uniforms.uTorchColor.value.copy(flameLightColor);
        mat.uniforms.uTorchIntensity.value = flameLightIntensity;
        mat.uniforms.uTime.value = elapsed;
        mat.uniforms.uArScale.value = activeArScale;
        mat.uniforms.uArOffset.value.copy(this.arOffset);
      });

      // Compute peak joint temperature for ambient red bounce light
      let maxJointT = 26;
      for (let th = 0; th < g.NTHETA; th++) {
        const jt = g.temp[g.JOINT_IX * g.NTHETA + th];
        if (jt > maxJointT) maxJointT = jt;
      }
      this.pipeGlowLight.intensity = maxJointT > 480 ? Math.min(2.2, ((maxJointT - 480) / 400) * 1.8) : 0;

      // Guide ring visibility
      this.jointGuideRing.visible = s.mode === 'guided' && s.phase === 4;
      if (this.jointGuideRing.visible) {
        const jt = this.engine.getJointTempAtTorchAngle();
        if (jt >= 645 && jt <= 860) {
          this.jointGuideRing.material.color.setHex(0x22c55e); // Green: ready to feed Sil-Fos!
        } else if (jt > 860) {
          this.jointGuideRing.material.color.setHex(0xef4444); // Red: overheating!
        } else {
          this.jointGuideRing.material.color.setHex(0x38bdf8); // Blue: preheating
        }
      }

      // 7. Update 3D Sil-Fos Rod Position & Melt Glow
      if (s.phase === 4 && s.brazing.rodRemaining > 0.5) {
        this.rodGroup.visible = true;
        const ny = Math.sin(t.angleRad);
        const nz = Math.cos(t.angleRad);
        const feedDist = s.brazing.rodFeeding ? OUTER_RADIUS + 0.015 : OUTER_RADIUS + 0.34;
        const rodTarget = new THREE.Vector3(
          Math.max(-0.22, Math.min(0.28, t.axialPos - 0.02)),
          PIPE_Y + ny * feedDist,
          nz * feedDist
        );
        this.rodGroup.position.lerp(rodTarget, Math.min(1, dt * 18));

        // Angle rod away from torch (opposite X side) so torch & rod never clip each other
        const awayDir = new THREE.Vector3(-0.62, ny * 0.8 + 0.15, nz * 0.8).normalize();
        const rodQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), awayDir);
        this.rodGroup.quaternion.slerp(rodQuat, Math.min(1, dt * 14));

        // Shorten rod gradually as consumed
        const remScale = Math.max(0.25, s.brazing.rodRemaining / 100);
        this.rodMesh.scale.y = remScale;
        const melting = s.brazing.rodMeltingNow;
        this.rodTipMat.emissiveIntensity = melting ? 2.6 : 0.0;
        this.rodTip.scale.set(melting ? 1.15 : 1.0, melting ? 1.35 : 1.0, 1.0);
        this.meltBridgeMat.opacity = melting ? 0.72 + Math.sin(elapsed * 28) * 0.18 : 0.0;
      } else {
        this.rodGroup.visible = false;
      }

      // 8. Sync Continuous 360° Concave Meniscus Fillet Shader & Internal X-Ray Capillary Sleeves
      if (this.filletMat) {
        this.filletMat.uniforms.uTorchPos.value.copy(flameTipWorld);
        this.filletMat.uniforms.uTorchColor.value.copy(flameLightColor);
        this.filletMat.uniforms.uTorchIntensity.value = flameLightIntensity;
        this.filletMat.uniforms.uTime.value = elapsed;
        this.filletMat.uniforms.uArScale.value = activeArScale;
      }

      for (let th = 0; th < g.NTHETA; th++) {
        const f = g.fillet[th];
        const cold = g.coldJoint[th];
        const cap = g.capillary[th];
        const T = g.temp[g.JOINT_IX * g.NTHETA + th];
        const tNorm = Math.max(0, Math.min(1, (T - 26.0) / 1174.0));

        // Update 1D fillet DataTexture (LinearFilter interpolates smoothly across all 144 mesh segments)
        this.filletBuffer[th * 4] = Math.min(255, Math.round(f * 255));
        this.filletBuffer[th * 4 + 1] = Math.min(255, Math.round(cold * 255));
        this.filletBuffer[th * 4 + 2] = Math.min(255, Math.round(tNorm * 255));
        this.filletBuffer[th * 4 + 3] = Math.min(255, Math.round(cap * 255));

        // X-Ray internal capillary bar
        const capMesh = this.capillaryMeshes[th];
        if (s.xrayMode && cap > 0.04) {
          capMesh.visible = true;
          capMesh.scale.x = Math.max(0.1, cap);
          capMesh.position.x = 0.02 - cap * 0.12;
          capMesh.material.opacity = 0.85;
          capMesh.material.emissiveIntensity = T > 550 ? 1.5 : 0.3;
        } else {
          capMesh.visible = false;
        }
      }
      if (this.filletTexture) {
        this.filletTexture.needsUpdate = true;
      }

      // 9. Trigger Burn-Through / Backfire Sparks
      if (s.brazing.burnThroughNow && Math.random() < 0.45) {
        const ny = Math.sin(t.angleRad);
        const nz = Math.cos(t.angleRad);
        this.spawnSparks(new THREE.Vector3(0.02, PIPE_Y + ny * OUTER_RADIUS, nz * OUTER_RADIUS), 4, 1.8);
      }
      if (s.brazing.backfireTimer > 0.48) {
        this.triggerSparkBurst();
      }

      // 10. Update All Particles (Sparks, Smoke, Leak Test Soap Bubbles)
      this.updateParticles(dt, s);

      // Sync GPU thermal DataTexture
      this.syncHeatTexture();
    }

    updateParticles(dt, s) {
      // Sparks
      const spArr = this.sparkPoints.geometry.attributes.position.array;
      for (let i = 0; i < this.maxSparks; i++) {
        const sp = this.sparkData[i];
        if (sp.alive) {
          sp.life += dt;
          if (sp.life >= sp.maxLife) {
            sp.alive = false;
            spArr[i * 3 + 1] = -50;
          } else {
            sp.vel.y -= 5.8 * dt; // gravity
            sp.pos.addScaledVector(sp.vel, dt);
            spArr[i * 3] = sp.pos.x;
            spArr[i * 3 + 1] = sp.pos.y;
            spArr[i * 3 + 2] = sp.pos.z;
          }
        }
      }
      this.sparkPoints.geometry.attributes.position.needsUpdate = true;

      // Smoke
      const smArr = this.smokePoints.geometry.attributes.position.array;
      for (let i = 0; i < this.maxSmoke; i++) {
        const sm = this.smokeData[i];
        if (sm.alive) {
          sm.life += dt;
          if (sm.life > 1.2) {
            sm.alive = false;
            smArr[i * 3 + 1] = -50;
          } else {
            sm.pos.addScaledVector(sm.vel, dt);
            smArr[i * 3] = sm.pos.x;
            smArr[i * 3 + 1] = sm.pos.y;
            smArr[i * 3 + 2] = sm.pos.z;
          }
        }
      }
      this.smokePoints.geometry.attributes.position.needsUpdate = true;

      // Soap Leak Test 3D Bubbles
      const leaks = s.leakTest.leakAngles;
      const showBubbles = s.phase === 5 && s.leakTest.soapSprayed && leaks.length > 0;
      const segArc = (Math.PI * 2) / s.grid.NTHETA;

      if (showBubbles && Math.random() < 0.72) {
        // Spawn a new soap bubble directly from one of the leaking 360° angles!
        const leakTh = leaks[Math.floor(Math.random() * leaks.length)];
        const ang = leakTh * segArc;
        const ny = Math.sin(ang);
        const nz = Math.cos(ang);

        for (let i = 0; i < this.maxBubbles; i++) {
          const b = this.bubbleData[i];
          if (!b.alive) {
            b.alive = true;
            b.life = 0;
            b.maxLife = 1.2 + Math.random() * 0.9;
            b.scale = 0.55 + Math.random() * 0.95;
            b.pos.set(
              0.04 + (Math.random() - 0.5) * 0.05,
              PIPE_Y + ny * (OUTER_RADIUS + 0.025),
              nz * (OUTER_RADIUS + 0.025)
            );
            b.vel.set(
              (Math.random() - 0.5) * 0.16,
              0.38 + Math.random() * 0.35 + ny * 0.18,
              nz * 0.25 + (Math.random() - 0.5) * 0.14
            );
            break;
          }
        }
      }

      for (let i = 0; i < this.maxBubbles; i++) {
        const b = this.bubbleData[i];
        if (b.alive) {
          b.life += dt;
          if (!showBubbles || b.life >= b.maxLife) {
            b.alive = false;
            this.bubbleDummy.position.set(0, -50, 0);
            this.bubbleDummy.scale.set(0.001, 0.001, 0.001);
          } else {
            b.pos.addScaledVector(b.vel, dt);
            b.pos.x += Math.sin(b.life * 8 + i) * 0.002;
            const popScale = b.scale * Math.min(1, b.life * 4.5) * (1 - Math.max(0, (b.life / b.maxLife - 0.85) * 5));
            this.bubbleDummy.position.copy(b.pos);
            this.bubbleDummy.scale.setScalar(Math.max(0.01, popScale));
          }
          this.bubbleDummy.updateMatrix();
          this.bubbleInstanced.setMatrixAt(i, this.bubbleDummy.matrix);
        }
      }
      this.bubbleInstanced.instanceMatrix.needsUpdate = true;
    }

    animate() {
      const dt = this.clock.getDelta();
      const elapsed = this.clock.getElapsedTime();

      this.engine.step(dt);
      this.updateSceneVisuals(dt, elapsed);
      this.renderer.render(this.scene, this.camera);

      if (ns.UI && ns.UI.onFrame) {
        ns.UI.onFrame(this.engine.state);
      }
    }
  }

  ns.Scene3D = WorkshopScene3D;
})(window.SilfosSim);
