import { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Float, PointMaterial, Points } from '@react-three/drei';
import * as THREE from 'three';

const FALLBACK_PORTRAIT = '/rajkumar-portrait.png';
const TARGET_HEIGHT = 3.45;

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

function usePortraitTexture(photoUrl, onStatusChange) {
  const [texture, setTexture] = useState(null);
  const [aspect, setAspect] = useState(0.75);
  const textureRef = useRef(null);
  const { gl } = useThree();

  useEffect(() => {
    let active = true;
    onStatusChange?.('loading');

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
      tex.needsUpdate = true;

      if (tex.image?.width && tex.image?.height) {
        setAspect(tex.image.width / tex.image.height);
      }

      const prev = textureRef.current;
      textureRef.current = tex;
      setTexture(tex);
      onStatusChange?.('ready');
      if (prev && prev !== tex) prev.dispose();
    };

    const primaryUrl = (photoUrl || '').trim() || FALLBACK_PORTRAIT;
    loader.load(
      primaryUrl,
      handleLoaded,
      undefined,
      () => {
        if (!active) return;
        if (primaryUrl !== FALLBACK_PORTRAIT) {
          loader.load(
            FALLBACK_PORTRAIT,
            handleLoaded,
            undefined,
            () => {
              if (active) onStatusChange?.('error');
            }
          );
        } else {
          onStatusChange?.('error');
        }
      }
    );

    return () => {
      active = false;
    };
  }, [photoUrl, gl, onStatusChange]);

  useEffect(() => {
    return () => {
      if (textureRef.current) {
        textureRef.current.dispose();
        textureRef.current = null;
      }
    };
  }, []);

  return { texture, aspect };
}

function CutoutPortrait({ photoUrl, pointerRef, scrollProgress, handoffRef, onStatusChange, isCompact }) {
  const groupRef = useRef();
  const { texture, aspect } = usePortraitTexture(photoUrl, onStatusChange);

  const planeWidth = useMemo(() => {
    return THREE.MathUtils.clamp(TARGET_HEIGHT * aspect, 1.8, 3.6);
  }, [aspect]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const scroll = scrollProgress ? scrollProgress.get() : 0;
    const handoff = handoffRef.current;

    // Subtle mouse tilt and gentle parallax keeping the cutout centered
    const targetRotY = pointerRef.current.x * (isCompact ? 0.05 : 0.08) + Math.sin(t * 0.4) * 0.015;
    const targetRotX = -pointerRef.current.y * (isCompact ? 0.03 : 0.05) + Math.cos(t * 0.35) * 0.01;
    const targetPosX = pointerRef.current.x * (isCompact ? 0.05 : 0.1);
    const targetPosY = -0.05 + Math.sin(t * 0.65) * 0.025 - scroll * 0.35 - (1 - handoff) * 0.2;
    const targetPosZ = 0.25 + (1 - handoff) * -1.1 - scroll * 0.65;

    const damp = 1 - Math.exp(-6 * dt);
    group.rotation.y = THREE.MathUtils.lerp(group.rotation.y, targetRotY, damp);
    group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, targetRotX, damp);
    group.position.x = THREE.MathUtils.lerp(group.position.x, targetPosX, damp);
    group.position.y = THREE.MathUtils.lerp(group.position.y, targetPosY, damp);
    group.position.z = THREE.MathUtils.lerp(group.position.z, targetPosZ, damp);

    const baseScale = isCompact ? 0.92 : 1;
    const scale = baseScale * (0.94 + handoff * 0.06);
    group.scale.setScalar(scale);
  });

  if (!texture) return null;

  return (
    <group ref={groupRef} position={[0, -0.05, 0.25]}>
      <mesh>
        <planeGeometry args={[planeWidth, TARGET_HEIGHT, 1, 1]} />
        <meshBasicMaterial
          key={texture.uuid}
          map={texture}
          transparent
          alphaTest={0.08}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

function CodeBrackets({ accentColor, secondaryColor = '#ffffff', position, scale = 1, pointerRef, scrollProgress }) {
  const groupRef = useRef();

  const barGeo = useMemo(() => new THREE.BoxGeometry(0.05, 0.32, 0.05), []);
  const slashGeo = useMemo(() => new THREE.BoxGeometry(0.045, 0.52, 0.05), []);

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
      Math.sin(t * 0.5) * 0.2 + pointerRef.current.x * 0.25 + scroll * 0.6,
      damp
    );
    g.rotation.x = THREE.MathUtils.lerp(
      g.rotation.x,
      Math.cos(t * 0.4) * 0.1 - pointerRef.current.y * 0.15,
      damp
    );
  });

  return (
    <Float speed={1.3} rotationIntensity={0.2} floatIntensity={0.35}>
      <group ref={groupRef} position={position} scale={scale}>
        <group position={[-0.34, 0, 0]}>
          <mesh geometry={barGeo} position={[0, 0.095, 0]} rotation={[0, 0, -0.68]}>
            <meshStandardMaterial color={accentColor} roughness={0.35} metalness={0.5} />
          </mesh>
          <mesh geometry={barGeo} position={[0, -0.095, 0]} rotation={[0, 0, 0.68]}>
            <meshStandardMaterial color={accentColor} roughness={0.35} metalness={0.5} />
          </mesh>
        </group>

        <mesh geometry={slashGeo} rotation={[0, 0, -0.32]}>
          <meshStandardMaterial color={secondaryColor} roughness={0.35} metalness={0.5} />
        </mesh>

        <group position={[0.34, 0, 0]}>
          <mesh geometry={barGeo} position={[0, 0.095, 0]} rotation={[0, 0, 0.68]}>
            <meshStandardMaterial color={accentColor} roughness={0.35} metalness={0.5} />
          </mesh>
          <mesh geometry={barGeo} position={[0, -0.095, 0]} rotation={[0, 0, -0.68]}>
            <meshStandardMaterial color={accentColor} roughness={0.35} metalness={0.5} />
          </mesh>
        </group>
      </group>
    </Float>
  );
}

function PeripheralGeometry({ accentColor, secondaryColor = '#ffffff', scrollProgress, spread = 1 }) {
  const icoOneRef = useRef();
  const icoTwoRef = useRef();

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const scroll = scrollProgress ? scrollProgress.get() : 0;

    if (icoOneRef.current) {
      icoOneRef.current.rotation.x = t * 0.18 + scroll * 0.9;
      icoOneRef.current.rotation.y = t * 0.24;
      icoOneRef.current.position.y = 1.35 + Math.sin(t * 0.7) * 0.1 + scroll * 0.6;
    }
    if (icoTwoRef.current) {
      icoTwoRef.current.rotation.x = -t * 0.2;
      icoTwoRef.current.rotation.y = t * 0.16 - scroll * 0.7;
      icoTwoRef.current.position.y = -1.25 + Math.cos(t * 0.65) * 0.1 - scroll * 0.5;
    }
  });

  return (
    <group>
      <mesh ref={icoOneRef} position={[-3.15 * spread, 1.35, -1.4]}>
        <icosahedronGeometry args={[0.34, 0]} />
        <meshStandardMaterial color={accentColor} wireframe transparent opacity={0.45} />
      </mesh>

      <mesh ref={icoTwoRef} position={[3.25 * spread, -1.25, -1.3]}>
        <icosahedronGeometry args={[0.4, 0]} />
        <meshStandardMaterial color={secondaryColor} wireframe transparent opacity={0.22} />
      </mesh>
    </group>
  );
}

function ParticleField({ accentColor, scrollProgress, isCompact }) {
  const pointsRef = useRef();

  const positions = useMemo(() => {
    const count = isCompact ? 45 : 110;
    const width = isCompact ? 6.5 : 11;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      arr[i3] = (Math.random() - 0.5) * width;
      arr[i3 + 1] = (Math.random() - 0.5) * 7.5;
      arr[i3 + 2] = (Math.random() - 0.5) * 3.5 - 1.8;
    }
    return arr;
  }, [isCompact]);

  useFrame((state) => {
    if (!pointsRef.current) return;
    const t = state.clock.elapsedTime;
    const scroll = scrollProgress ? scrollProgress.get() : 0;
    pointsRef.current.rotation.y = t * 0.02 + scroll * 0.3;
    pointsRef.current.rotation.x = Math.sin(t * 0.07) * 0.04 - scroll * 0.12;
  });

  return (
    <Points ref={pointsRef} positions={positions} stride={3} frustumCulled={false}>
      <PointMaterial
        transparent
        color={accentColor}
        size={0.032}
        sizeAttenuation
        depthWrite={false}
        opacity={0.45}
      />
    </Points>
  );
}

function SceneContent({ photoUrl, accentColor, paperColor, scrollProgress, loaderDone, pointerRef, onStatusChange, isCompact }) {
  const { camera, size } = useThree();
  const handoffRef = useRef(loaderDone ? 1 : 0);
  const aspect = size.height > 0 ? size.width / size.height : 1.5;
  const spread = aspect < 0.85 ? 0.52 : aspect < 1.15 ? 0.74 : 1;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetHandoff = loaderDone ? 1 : 0;
    handoffRef.current = THREE.MathUtils.lerp(handoffRef.current, targetHandoff, 1 - Math.exp(-4 * dt));

    const scroll = scrollProgress ? scrollProgress.get() : 0;
    const targetCamX = pointerRef.current.x * (isCompact ? 0.08 : 0.14);
    const targetCamY = -pointerRef.current.y * (isCompact ? 0.06 : 0.09) + scroll * 0.7;
    const baseZ = aspect < 0.8 ? 6.5 : 6.2;
    const targetCamZ = baseZ - handoffRef.current * 0.3 + scroll * 1.25;

    const damp = 1 - Math.exp(-4.5 * dt);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, damp);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, damp);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, damp);
    camera.lookAt(0, -scroll * 0.2, 0);
  });

  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 4, 5]} intensity={1.0} color="#ffffff" />
      <pointLight position={[-3.5, 2, 2.5]} intensity={1.3} color={accentColor} distance={10} />

      <CutoutPortrait
        photoUrl={photoUrl}
        pointerRef={pointerRef}
        scrollProgress={scrollProgress}
        handoffRef={handoffRef}
        onStatusChange={onStatusChange}
        isCompact={isCompact}
      />

      <CodeBrackets
        accentColor={accentColor}
        secondaryColor={paperColor}
        position={[2.75 * spread, 1.15, -0.8]}
        scale={isCompact ? 0.48 : 0.62}
        pointerRef={pointerRef}
        scrollProgress={scrollProgress}
      />

      <CodeBrackets
        accentColor={paperColor}
        secondaryColor={paperColor}
        position={[-2.8 * spread, 1.05, -1.0]}
        scale={isCompact ? 0.36 : 0.44}
        pointerRef={pointerRef}
        scrollProgress={scrollProgress}
      />

      <PeripheralGeometry accentColor={accentColor} secondaryColor={paperColor} scrollProgress={scrollProgress} spread={spread} />
      <ParticleField accentColor={accentColor} scrollProgress={scrollProgress} isCompact={isCompact} />
    </>
  );
}

export default function HeroScene3D({
  photoUrl,
  accentColor = '#F3E9A8',
  paperColor = '#FFFFFF',
  scrollProgress,
  loaderDone = true,
  isInView = true,
  isCompact = false,
  fallback,
}) {
  const pointerRef = useRef({ x: 0, y: 0 });
  const [textureStatus, setTextureStatus] = useState('loading');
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

  if (textureStatus === 'error') {
    return fallback;
  }

  const active = isInView && pageVisible;

  return (
    <WebGLErrorBoundary fallback={fallback}>
      <div className="hero-3d-stage" aria-hidden="true">
        {textureStatus === 'loading' && <div className="portrait-loading-shimmer" />}
        <Canvas
          dpr={isCompact ? [1, 1.25] : [1, 1.5]}
          camera={{ position: [0, 0, 6.2], fov: 40, near: 0.1, far: 40 }}
          frameloop={active ? 'always' : 'never'}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          shadows={false}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener(
              'webglcontextlost',
              (e) => {
                e.preventDefault();
                setTextureStatus('error');
              },
              false
            );
          }}
        >
          <SceneContent
            photoUrl={photoUrl}
            accentColor={accentColor}
            paperColor={paperColor}
            scrollProgress={scrollProgress}
            loaderDone={loaderDone}
            pointerRef={pointerRef}
            onStatusChange={setTextureStatus}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
