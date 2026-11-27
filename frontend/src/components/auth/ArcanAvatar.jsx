// Live 3D Arcan (the AI assistant's avatar) for the login circle.
// Ported from ~/lnp/arcan-avatar/src/components/Avatar.tsx, standing model only:
// head follows the pointer, blinks, breathes. Models are standing.glb run through `gltf-transform optimize --compress draco`:
//   arcan-hq.glb  --simplify false --texture-compress false  (full 1.6M tris, original 4K textures, 7.6 MB) — desktop
//   arcan.glb     --texture-size 2048 --simplify-ratio 0.08 --simplify-error 0.002  (129k tris, 1.2 MB) — phones
// 4K textures cost ~200 MB of GPU memory, too much for a phone.
import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useLoader } from '@react-three/fiber'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const MODEL = matchMedia('(pointer: fine) and (min-width: 1024px)').matches ? '/models/arcan-hq.glb' : '/models/arcan.glb'

// Soft studio reflections so the gold astrolabe and robe trim read as metal, not flat paint.
function addStudioLight(gl, scene) {
  const pmrem = new THREE.PMREMGenerator(gl)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.45
  pmrem.dispose()
}

// ponytail: eyeball-calibrated against standing.glb in the arcan-avatar repo; re-measure if the model changes.
// Fractions of mesh height from bbox center-x / bottom / center-z.
const RIG = {
  neckY: 0.655,
  neckBand: 0.02,
  eyes: [[-0.055, 0.763, 0.037, 0.031], [0.061, 0.763, 0.037, 0.031]],
  skin: '#e8b596',
  lash: '#3a2420',
}

const VERT_COMMON = /* glsl */ `
  varying vec3 vRest;
  uniform mat3 uHeadRot;
  uniform vec3 uPivot;
  uniform float uNeckBand;
  float headWeight(vec3 p){ return smoothstep(uPivot.y - uNeckBand, uPivot.y + uNeckBand, p.y); }
`
const FRAG_COMMON = /* glsl */ `
  varying vec3 vRest;
  uniform float uBlink;
  uniform vec4 uEyeL;
  uniform vec4 uEyeR;
  uniform float uEyeZ;
  uniform vec3 uSkin;
  uniform vec3 uLash;
  // 0 = open, 1 = lid fully down. Returns lid coverage and lash-line strength.
  vec2 lid(vec4 eye, vec3 p){
    vec2 e = (p.xy - eye.xy) / eye.zw;
    if (dot(e, e) > 1.0 || p.z < uEyeZ || uBlink <= 0.0) return vec2(0.0);
    float line = 1.0 - 2.0 * uBlink;
    return vec2(step(line, e.y), 1.0 - smoothstep(0.0, 0.18, abs(e.y - line)));
  }
`

function useArcan() {
  const gltf = useLoader(GLTFLoader, MODEL, (loader) => {
    const draco = new DRACOLoader()
    draco.setDecoderPath('/draco/')
    loader.setDRACOLoader(draco)
  })

  return useMemo(() => {
    const root = gltf.scene.clone(true)
    const box = new THREE.Box3().setFromObject(root)
    const center = box.getCenter(new THREE.Vector3())
    root.position.set(-center.x, -box.min.y, -center.z)

    const u = {
      uHeadRot: { value: new THREE.Matrix3() },
      uPivot: { value: new THREE.Vector3(0, 1e9, 0) },
      uNeckBand: { value: 1 },
      uBlink: { value: 0 },
      uEyeL: { value: new THREE.Vector4() },
      uEyeR: { value: new THREE.Vector4() },
      uEyeZ: { value: 0 },
      uSkin: { value: new THREE.Color(RIG.skin) },
      uLash: { value: new THREE.Color(RIG.lash) },
    }

    root.traverse((obj) => {
      if (!obj.isMesh) return
      obj.geometry.computeBoundingBox()
      const b = obj.geometry.boundingBox
      const h = b.max.y - b.min.y
      const cx = (b.min.x + b.max.x) / 2
      const cz = (b.min.z + b.max.z) / 2
      u.uPivot.value.set(cx, b.min.y + RIG.neckY * h, cz)
      u.uNeckBand.value = RIG.neckBand * h
      const eye = ([x, y, rx, ry]) => new THREE.Vector4(cx + x * h, b.min.y + y * h, rx * h, ry * h)
      u.uEyeL.value = eye(RIG.eyes[0])
      u.uEyeR.value = eye(RIG.eyes[1])
      u.uEyeZ.value = cz

      const mat = obj.material.clone()
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, u)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\n${VERT_COMMON}`)
          .replace('#include <beginnormal_vertex>',
            '#include <beginnormal_vertex>\nobjectNormal = mix(objectNormal, uHeadRot * objectNormal, headWeight(position));')
          .replace('#include <begin_vertex>',
            `#include <begin_vertex>
             vRest = position;
             transformed = mix(transformed, uPivot + uHeadRot * (transformed - uPivot), headWeight(position));`)
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\n${FRAG_COMMON}`)
          .replace('#include <map_fragment>',
            `#include <map_fragment>
             vec2 lidC = max(lid(uEyeL, vRest), lid(uEyeR, vRest));
             diffuseColor.rgb = mix(diffuseColor.rgb, mix(uSkin, uLash, lidC.y), lidC.x);`)
          .replace('#include <normal_fragment_maps>',
            '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, lidC.x));')
      }
      mat.customProgramCacheKey = () => 'arcan-rig'
      obj.material = mat
    })
    return { root, u }
  }, [gltf.scene])
}

function Arcan({ look, onReady }) {
  const { root, u } = useArcan()
  const group = useRef()
  const s = useRef({ t: 0, yaw: 0, pitch: 0, nextBlink: 2 })
  const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), [])
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  useEffect(() => { onReady?.() }, [onReady])

  useFrame((_, dt) => {
    const st = s.current
    st.t += dt
    // Head follows the pointer with a little lag; body turns a quarter as much.
    const k = 1 - Math.exp(-dt * 6)
    st.yaw += (look.current.yaw - st.yaw) * k
    st.pitch += (look.current.pitch - st.pitch) * k
    euler.set(st.pitch, st.yaw * 0.8, 0)
    u.uHeadRot.value.setFromMatrix4(m4.makeRotationFromEuler(euler))
    group.current.rotation.y = st.yaw * 0.25
    group.current.scale.y = 1 + Math.sin(st.t * 2.1) * 0.006 // breathing

    // Blink every 2-6 s, ~150 ms, sometimes a double blink.
    let blink = 0
    const since = st.t - st.nextBlink
    if (since > 0) {
      blink = Math.sin(Math.min(since / 0.15, 1) * Math.PI)
      if (since > 0.15) st.nextBlink = st.t + (Math.random() < 0.2 ? 0.12 : 2 + Math.random() * 4)
    }
    u.uBlink.value = blink
  })

  return <group ref={group}><primitive object={root} /></group>
}

// No WebGL (old phone, disabled GPU) -> keep the static portrait instead of a broken canvas.
class Fallback extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? null : this.props.children }
}

export default function ArcanAvatar() {
  const wrap = useRef(null)
  const look = useRef({ yaw: 0, pitch: 0 })
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const clamp = (v, m) => Math.max(-m, Math.min(m, v))
    const onMove = (e) => {
      const r = wrap.current?.getBoundingClientRect()
      if (!r) return
      look.current.yaw = clamp(Math.atan2(e.clientX - (r.left + r.width / 2), 500), 0.6)
      look.current.pitch = clamp(Math.atan2(e.clientY - (r.top + r.height * 0.35), 700), 0.3)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0 }}>
      <img src="/arcan-portrait.png" alt="" aria-hidden
        style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: ready ? 0 : 1, transition: 'opacity .4s' }} />
      <Fallback>
        <Canvas
          camera={{ fov: 30, position: [0, 1.42, 2.3] }}
          onCreated={({ camera, gl, scene }) => { camera.lookAt(0, 1.42, 0); addStudioLight(gl, scene) }}
          gl={{ alpha: true, antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
          dpr={[1, 2]}
          style={{ position: 'absolute', inset: 0, opacity: ready ? 1 : 0, transition: 'opacity .4s' }}>
          <hemisphereLight args={['#ffffff', '#445566', 0.6]} />
          <directionalLight position={[2, 4, 3]} intensity={1.8} />
          {/* rim light from behind-left separates the hair and cape from the circle */}
          <directionalLight position={[-3, 2.5, -2.5]} intensity={1.4} color="#d9c8ff" />
          <Suspense fallback={null}>
            <Arcan look={look} onReady={() => setReady(true)} />
          </Suspense>
        </Canvas>
      </Fallback>
    </div>
  )
}
