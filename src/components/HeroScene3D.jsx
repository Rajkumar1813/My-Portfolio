import { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Float, PointMaterial, Points } from '@react-three/drei';
import * as THREE from 'three';

const FALLBACK_PORTRAIT = '/rajkumar-portrait.png';
const PLANE_WIDTH = 2.45;
const PLANE_HEIGHT = 3.45;
const CURVE_DEPTH = 0.24;

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function createCurvedPlaneGeometry(width, height, widthSegments = 28, heightSegments = 16, curve = CURVE_DEPTH) {
  const geometry = new THREE.PlaneGeometry(width, height, widthSegments, heightSegments);
  const pos = geometry.attributes.position;
  const halfW = width / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = x / halfW;
    pos.setZ(i, curve * (1 - nx * nx));
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function applyCoverUV(texture, planeWidth, planeHeight, focusY = 0.34) {
  const img = texture.image;
  if (!img || !img.width || !img.height) return;
  const planeAspect = planeWidth / planeHeight;
  const imgAspect = img.width / img.height;

  if (imgAspect > planeAspect) {
    const repeatX = planeAspect / imgAspect;
    texture.repeat.set(repeatX, 1);
    texture.offset.set((1 - repeatX) * 0.5, 0);
  } else {
    const repeatY = imgAspect / planeAspect;
    texture.repeat.set(1, repeatY);
    texture.offset.set(0, (1 - repeatY) * (1 - focusY));
  }
  texture.needsUpdate = true;
}

function usePortraitTexture(photoUrl) {
  const [texture, setTexture] = useState(null);
  const textureRef = useRef(null);
  const { gl } = useThree();

  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');

    const maxAniso = Math.min(4, gl.capabilities.getMaxAnisotropy?.() || 1);

    const handleLoaded = (tex) => {
      if (!active) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      applyCoverUV(tex, PLANE_WIDTH, PLANE_HEIGHT, 0.34);
      const prev = textureRef.current;
      textureRef.current = tex;
      setTexture(tex);
      if (prev && prev !== tex) prev.dispose();
    };

    const primaryUrl = photoUrl || FALLBACK_PORTRAIT;
    loader.load(
      primaryUrl,
      handleLoaded,
      undefined,
      () => {
        if (primaryUrl !== FALLBACK_PORTRAIT && active) {
          loader.load(FALLBACK_PORTRAIT, handleLoaded);
        }
      }
    );

    return () => {
      active = false;
    };
  }, [photoUrl, gl]);

  useEffect(() => {
    return () => {
      if (textureRef.current) {
        textureRef.current.dispose();
        textureRef.current = null;
      }
    };
  }, []);

  return texture;
}

function CurvedPortrait({ photoUrl, accentColor, pointerRef, scrollProgress, handoffRef }) {
  const groupRef = useRef();
  const texture = usePortraitTexture(photoUrl);

  const { frontGeo, backGeo, rimGeo } = useMemo(() => {
    const front = createCurvedPlaneGeometry(PLANE_WIDTH, PLANE_HEIGHT, 28, 16, CURVE_DEPTH);
    const back = createCurvedPlaneGeometry(PLANE_WIDTH + 0.08, PLANE_HEIGHT + 0.08, 28, 16, CURVE_DEPTH * 0.92);
    const rim = new THREE.EdgesGeometry(back, 22);
    return { frontGeo: front, backGeo: back, rimGeo: rim };
  }, []);

  useEffect(() => {
    return () => {
      frontGeo.dispose();
      backGeo.dispose();
      rimGeo.dispose();
    };
  }, [frontGeo, backGeo, rimGeo]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const scroll = scrollProgress ? scrollProgress.get() : 0;
    const handoff = handoffRef.current;

    const targetRotY = pointerRef.current.x * 0.24 + Math.sin(t * 0.45) * 0.03 + scroll * 0.22;
    const targetRotX = -pointerRef.current.y * 0.16 + Math.cos(t * 0.38) * 0.02 - scroll * 0.14;
    const targetPosX = pointerRef.current.x * 0.16;
    const targetPosY = 0.04 + Math.sin(t * 0.7) * 0.05 - scroll * 0.45 - (1 - handoff) * 0.25;
    const targetPosZ = (1 - handoff) * -1.4 - scroll * 0.9;

    const damp = 1 - Math.exp(-5.5 * dt);
    group.rotation.y = THREE.MathUtils.lerp(group.rotation.y, targetRotY, damp);
    group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, targetRotX, damp);
    group.position.x = THREE.MathUtils.lerp(group.position.x, targetPosX, damp);
    group.position.y = THREE.MathUtils.lerp(group.position.y, targetPosY, damp);
    group.position.z = THREE.MathUtils.lerp(group.position.z, targetPosZ, damp);

    const scale = 0.92 + handoff * 0.08;
    group.scale.setScalar(scale);
  });

  return (
    <group ref={groupRef} position={[0, 0.04, 0]}>
      <mesh geometry={backGeo} position={[0, 0, -0.045]}>
        <meshStandardMaterial color="#121212" roughness={0.65} metalness={0.35} />
      </mesh>
      <lineSegments geometry={rimGeo} position={[0, 0, -0.04]}>
        <lineBasicMaterial color={accentColor} transparent opacity={0.38} />
      </lineSegments>
      <mesh geometry={frontGeo}>
        <meshStandardMaterial
          map={texture}
          color={texture ? '#ffffff' : '#1b1b1b'}
          roughness={0.55}
          metalness={0.08}
        />
      </mesh>
    </group>
  );
}

function CodeBrackets({ accentColor, position, scale = 1, pointerRef, scrollProgress }) {
  const groupRef = useRef();

  const barGeo = useMemo(() => new THREE.BoxGeometry(0.055, 0.34, 0.055), []);
  const slashGeo = useMemo(() => new THREE.BoxGeometry(0.05, 0.56, 0.055), []);

  useEffect(() => {
    return () => {
      barGeo.dispose();
      slashGeo.dispose();
    };
  }, [barGeo, slashGeo]);

  useFrame((state, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const scroll = scrollProgress ? scrollProgress.get() : 0;
    const damp = 1 - Math.exp(-4 * dt);

    g.rotation.y = THREE.MathUtils.lerp(
      g.rotation.y,
      Math.sin(t * 0.55) * 0.25 + pointerRef.current.x * 0.35 + scroll * 0.8,
      damp
    );
    g.rotation.x = THREE.MathUtils.lerp(
      g.rotation.x,
      Math.cos(t * 0.45) * 0.14 - pointerRef.current.y * 0.2,
      damp
    );
  });

  return (
    <Float speed={1.5} rotationIntensity={0.25} floatIntensity={0.45}>
      <group ref={groupRef} position={position} scale={scale}>
        {/* Left bracket '<' */}
        <group position={[-0.36, 0, 0]}>
          <mesh geometry={barGeo} position={[0, 0.1, 0]} rotation={[0, 0, -0.68]}>
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.25} roughness={0.3} metalness={0.6} />
          </mesh>
          <mesh geometry={barGeo} position={[0, -0.1, 0]} rotation={[0, 0, 0.68]}>
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.25} roughness={0.3} metalness={0.6} />
          </mesh>
        </group>

        {/* Center slash '/' */}
        <mesh geometry={slashGeo} rotation={[0, 0, -0.32]}>
          <meshStandardMaterial color="#ffffff" roughness={0.35} metalness={0.5} />
        </mesh>

        {/* Right bracket '>' */}
        <group position={[0.36, 0, 0]}>
          <mesh geometry={barGeo} position={[0, 0.1, 0]} rotation={[0, 0, 0.68]}>
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.25} roughness={0.3} metalness={0.6} />
          </mesh>
          <mesh geometry={barGeo} position={[0, -0.1, 0]} rotation={[0, 0, -0.68]}>
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.25} roughness={0.3} metalness={0.6} />
          </mesh>
        </group>
      </group>
    </Float>
  );
}

function OrbitingGeometry({ accentColor, pointerRef, scrollProgress }) {
  const torusOneRef = useRef();
  const torusTwoRef = useRef();
  const icoOneRef = useRef();
  const icoTwoRef = useRef();
  const icoThreeRef = useRef();

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    const scroll = scrollProgress ? scrollProgress.get() : 0;
    const px = pointerRef.current.x;
    const py = pointerRef.current.y;
    const damp = 1 - Math.exp(-3.5 * dt);

    if (torusOneRef.current) {
      torusOneRef.current.rotation.z = t * 0.12 + scroll * 0.7;
      torusOneRef.current.rotation.x = THREE.MathUtils.lerp(torusOneRef.current.rotation.x, 1.15 - py * 0.25, damp);
      torusOneRef.current.rotation.y = THREE.MathUtils.lerp(torusOneRef.current.rotation.y, -0.35 + px * 0.25, damp);
    }
    if (torusTwoRef.current) {
      torusTwoRef.current.rotation.z = -t * 0.09 - scroll * 0.6;
      torusTwoRef.current.rotation.x = THREE.MathUtils.lerp(torusTwoRef.current.rotation.x, 0.75 + py * 0.2, damp);
      torusTwoRef.current.rotation.y = THREE.MathUtils.lerp(torusTwoRef.current.rotation.y, 0.65 - px * 0.2, damp);
    }
    if (icoOneRef.current) {
      icoOneRef.current.rotation.x = t * 0.22 + scroll * 1.1;
      icoOneRef.current.rotation.y = t * 0.3;
      icoOneRef.current.position.y = 1.25 + Math.sin(t * 0.8) * 0.12 + scroll * 0.8;
    }
    if (icoTwoRef.current) {
      icoTwoRef.current.rotation.x = -t * 0.25;
      icoTwoRef.current.rotation.y = t * 0.18 - scroll * 0.9;
      icoTwoRef.current.position.y = -1.35 + Math.cos(t * 0.7) * 0.12 - scroll * 0.6;
    }
    if (icoThreeRef.current) {
      icoThreeRef.current.rotation.y = t * 0.26;
      icoThreeRef.current.rotation.z = t * 0.19;
    }
  });

  return (
    <group>
      {/* Torus Rings */}
      <mesh ref={torusOneRef} position={[0, 0.05, -0.45]}>
        <torusGeometry args={[2.28, 0.012, 12, 64]} />
        <meshStandardMaterial color={accentColor} transparent opacity={0.42} roughness={0.3} metalness={0.7} />
      </mesh>
      <mesh ref={torusTwoRef} position={[0, 0.05, -0.65]}>
        <torusGeometry args={[2.68, 0.01, 10, 64]} />
        <meshStandardMaterial color="#ffffff" transparent opacity={0.22} roughness={0.4} metalness={0.5} />
      </mesh>

      {/* Low-poly / wireframe Icosahedrons */}
      <mesh ref={icoOneRef} position={[-2.75, 1.25, -0.8]}>
        <icosahedronGeometry args={[0.38, 0]} />
        <meshStandardMaterial color={accentColor} wireframe transparent opacity={0.6} />
      </mesh>

      <mesh ref={icoTwoRef} position={[2.85, -1.35, -0.6]}>
        <icosahedronGeometry args={[0.46, 0]} />
        <meshStandardMaterial color="#ffffff" wireframe transparent opacity={0.28} />
      </mesh>

      <mesh ref={icoThreeRef} position={[2.55, 1.55, -1.5]}>
        <icosahedronGeometry args={[0.26, 0]} />
        <meshStandardMaterial color={accentColor} roughness={0.35} metalness={0.75} flatShading />
      </mesh>
    </group>
  );
}

function ParticleField({ accentColor, scrollProgress }) {
  const pointsRef = useRef();

  const positions = useMemo(() => {
    const count = 140;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      arr[i3] = (Math.random() - 0.5) * 11;
      arr[i3 + 1] = (Math.random() - 0.5) * 7.5;
      arr[i3 + 2] = (Math.random() - 0.5) * 4.5 - 1.2;
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (!pointsRef.current) return;
    const t = state.clock.elapsedTime;
    const scroll = scrollProgress ? scrollProgress.get() : 0;
    pointsRef.current.rotation.y = t * 0.025 + scroll * 0.35;
    pointsRef.current.rotation.x = Math.sin(t * 0.08) * 0.05 - scroll * 0.15;
  });

  return (
    <Points ref={pointsRef} positions={positions} stride={3} frustumCulled={false}>
      <PointMaterial
        transparent
        color={accentColor}
        size={0.036}
        sizeAttenuation
        depthWrite={false}
        opacity={0.55}
      />
    </Points>
  );
}

function SceneContent({ photoUrl, accentColor, scrollProgress, loaderDone, pointerRef }) {
  const { camera } = useThree();
  const handoffRef = useRef(loaderDone ? 1 : 0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetHandoff = loaderDone ? 1 : 0;
    handoffRef.current = THREE.MathUtils.lerp(handoffRef.current, targetHandoff, 1 - Math.exp(-3.8 * dt));

    const scroll = scrollProgress ? scrollProgress.get() : 0;
    const targetCamX = pointerRef.current.x * 0.28;
    const targetCamY = -pointerRef.current.y * 0.18 + scroll * 0.9;
    const targetCamZ = 6.2 - handoffRef.current * 0.35 + scroll * 1.45;

    const damp = 1 - Math.exp(-4.5 * dt);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, damp);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, damp);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, damp);
    camera.lookAt(0, -scroll * 0.25, 0);
  });

  return (
    <>
      <ambientLight intensity={0.85} />
      <hemisphereLight args={['#ffffff', '#141414', 0.65]} />
      <directionalLight position={[3, 4, 5]} intensity={1.15} color="#ffffff" />
      <pointLight position={[-3.5, 2, 2.5]} intensity={1.8} color={accentColor} distance={10} />
      <pointLight position={[3.2, -2, 2]} intensity={0.9} color="#ffffff" distance={9} />

      <CurvedPortrait
        photoUrl={photoUrl}
        accentColor={accentColor}
        pointerRef={pointerRef}
        scrollProgress={scrollProgress}
        handoffRef={handoffRef}
      />

      <CodeBrackets
        accentColor={accentColor}
        position={[2.05, 1.05, 0.35]}
        scale={0.72}
        pointerRef={pointerRef}
        scrollProgress={scrollProgress}
      />

      <CodeBrackets
        accentColor="#ffffff"
        position={[-2.15, 1.05, -0.45]}
        scale={0.48}
        pointerRef={pointerRef}
        scrollProgress={scrollProgress}
      />

      <OrbitingGeometry
        accentColor={accentColor}
        pointerRef={pointerRef}
        scrollProgress={scrollProgress}
      />

      <ParticleField accentColor={accentColor} scrollProgress={scrollProgress} />
    </>
  );
}

export default function HeroScene3D({
  photoUrl,
  accentColor = '#F3E9A8',
  scrollProgress,
  loaderDone = true,
  isInView = true,
  fallback,
}) {
  const pointerRef = useRef({ x: 0, y: 0 });
  const [pageVisible, setPageVisible] = useState(
    typeof document === 'undefined' ? true : !document.hidden
  );

  useEffect(() => {
    const onPointerMove = (e) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      pointerRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };

    const onOrientation = (e) => {
      if (e.gamma == null || e.beta == null) return;
      const gx = THREE.MathUtils.clamp(e.gamma / 30, -1, 1);
      const gy = THREE.MathUtils.clamp((e.beta - 45) / 30, -1, 1);
      pointerRef.current.x = gx;
      pointerRef.current.y = gy;
    };

    const onVisibility = () => setPageVisible(!document.hidden);

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('deviceorientation', onOrientation, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('deviceorientation', onOrientation);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const active = isInView && pageVisible;

  return (
    <WebGLErrorBoundary fallback={fallback}>
      <div className="hero-3d-stage" aria-hidden="true">
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0, 6.2], fov: 40, near: 0.1, far: 40 }}
          frameloop={active ? 'always' : 'never'}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          shadows={false}
        >
          <SceneContent
            photoUrl={photoUrl}
            accentColor={accentColor}
            scrollProgress={scrollProgress}
            loaderDone={loaderDone}
            pointerRef={pointerRef}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
