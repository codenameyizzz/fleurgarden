import { useFrame } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette, DepthOfField } from '@react-three/postprocessing'
import { useRef } from 'react'
import { Terrain, Grass, SpriteFlowers, LeafSprites, SpriteScale, Sky, Clouds, SUN, FOG } from './world/Landscape'
import { Pollen, DriftingPetals, LightRays } from './world/Atmosphere'
import Flowers from './flowers/Flowers'
import PhotoFlowers from './garden/PhotoFlowers'
import Butterflies from './creatures/Butterflies'
import Rabbits from './creatures/Rabbits'
import CameraDirector from './camera/CameraDirector'
import { windUniforms } from './shaders/wind'
import { live, useValley } from './store'
import { REEL, RENDER, MOON, reel, tod } from './night/tod'
import { NightGrade } from './night/NightGrade'
import Fireflies from './night/Fireflies'
import NightFlowers from './night/NightFlowers'
import FireflyHearts from './night/FireflyHearts'
import DayNightFlowers from './night/DayNightFlowers'
import RealGrass from './night/RealGrass'
import { ReelDriver, ReelCamera, updateOverlay } from './night/Reel'
import * as THREE from 'three'

const QUALITY = {
  low: { flowers: 0.3, grass: 28000, realGrass: 45000, sprites: 65000, leaves: 35000, butterflies: 10, pollen: 500, petals: 60, fireflies: 600, shadows: 0, dof: false, msaa: 0 },
  medium: { flowers: 0.5, grass: 55000, realGrass: 85000, sprites: 130000, leaves: 70000, butterflies: 14, pollen: 900, petals: 100, fireflies: 900, shadows: 1024, dof: false, msaa: 0 },
  high: { flowers: 1, grass: 140000, realGrass: 200000, sprites: 380000, leaves: 240000, butterflies: 24, pollen: 1600, petals: 160, fireflies: 1400, shadows: 2048, dof: true, msaa: RENDER ? 4 : 0 },
}

const SUN_DAY_DIR = new THREE.Vector3(-0.5, 0.2, -0.84).normalize()
const FOG_DAY_C = new THREE.Color('#e9c59a'), FOG_DUSK_C = new THREE.Color('#e0957f'), FOG_NIGHT_C = new THREE.Color('#7a7f96')

function Clock() {
  useFrame(({ scene }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05)
    live.time = REEL ? 40 + reel.t : live.time + dt   // reel mode: time comes from the frame number
    windUniforms.uTime.value = live.time
    if (REEL) {
      updateOverlay(reel.t)
    } else {
      const isNight = useValley.getState().night
      const n = THREE.MathUtils.damp(tod.uNight.value, isNight ? 1 : 0, 1.4, dt)
      tod.uNight.value = n
      const d = Math.sin(n * Math.PI) * 0.85
      tod.uDusk.value = d
      if (isNight) {
        live.nightT = Math.min(20, live.nightT + dt * 1.15)
        tod.uBloomT.value = Math.max(0, live.nightT - 12.8)
      } else {
        live.nightT = 12.8
        tod.uBloomT.value = 0
      }
      SUN.copy(SUN_DAY_DIR).lerp(MOON, n).normalize()
      FOG.color.copy(FOG_DAY_C).lerp(FOG_DUSK_C, d).lerp(FOG_NIGHT_C, n)
      if (scene?.fog) scene.fog.color.copy(FOG.color)
    }
  }, -10)
  return null
}

const SUNSET_C = new THREE.Color('#ff7a4a'), MOON_C = new THREE.Color('#bcd0ff')
/** warm sun whose shadow frustum follows the camera (rabbits and butterflies cast soft shadows) */
function Sun({ mapSize }) {
  const light = useRef()
  useFrame(({ camera }) => {
    const l = light.current
    if (!l) return
    if (mapSize > 0) {
      l.target.position.set(camera.position.x, camera.position.y - 1, camera.position.z - 6)
      l.position.copy(l.target.position).addScaledVector(SUN, 40)
      l.target.updateMatrixWorld()
    } else {
      l.position.copy(SUN).multiplyScalar(40)
    }
    const n = tod.uNight.value, d = tod.uDusk.value
    l.intensity = 2.3 * (1 - 0.35 * d) * (1 - 0.25 * n)
    l.color.set('#ffb877').lerp(SUNSET_C, d).lerp(MOON_C, n)
  })
  return (
    <directionalLight
      ref={light} intensity={2.3} color="#ffb877" castShadow={mapSize > 0}
      shadow-mapSize={[mapSize || 512, mapSize || 512]} shadow-bias={-0.0004} shadow-normalBias={0.02}
      shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={14} shadow-camera-bottom={-14} shadow-camera-near={1} shadow-camera-far={90}
    />
  )
}

const FX = new URLSearchParams(window.location.search).get('fx') !== '0' // ?fx=0 turns off post effects (debugging)
const SUNFLOWER_ONLY = ['sunflower']

export default function World({ quality = 'high' }) {
  const q = QUALITY[quality] || QUALITY.high
  const night = useValley((s) => s.night)
  return (
    <>
      <Clock />
      <SpriteScale />
      <fog attach="fog" args={[FOG.color, FOG.near, FOG.far]} />
      <hemisphereLight args={['#ffd9b4', '#4f6a2a', 1.05]} />
      <Sun mapSize={q.shadows} />
      <Sky />
      <Clouds />
      <Terrain />
      <Grass count={REEL ? Math.round(q.grass * 0.5) : q.grass} />
      {REEL && !location.search.includes('nog') && <RealGrass blades={q.realGrass} />}
      <LeafSprites count={q.leaves} />
      <SpriteFlowers count={q.sprites} />
      {/* hand-built 3D species are now a supporting cast; the photo library leads (sunflowers also bloom in reel mode) */}
      <Flowers density={q.flowers * 0.5} only={REEL ? SUNFLOWER_ONLY : undefined} />
      <PhotoFlowers quality={quality} msaa={q.msaa > 0} />
      {!REEL && <Rabbits />}
      {!location.search.includes('nob') && <Butterflies count={q.butterflies} />}
      <Pollen count={q.pollen} />
      <DriftingPetals count={q.petals} />
      <LightRays />
      {REEL ? <><ReelDriver /><ReelCamera /></> : <CameraDirector />}
      {(REEL || night) && <DayNightFlowers />}
      <NightFlowers />
      <Fireflies count={q.fireflies} />
      {(REEL || night) && <FireflyHearts quality={quality} />}
      {FX && <EffectComposer multisampling={q.msaa}>
        {q.dof ? <DepthOfField worldFocusDistance={4.5} worldFocusRange={9} bokehScale={2.2} /> : <></>}
        <NightGrade />
        <Bloom mipmapBlur luminanceThreshold={0.82} luminanceSmoothing={0.25} intensity={0.45} radius={0.65} />
        <Vignette eskil={false} offset={0.35} darkness={0.42} />
      </EffectComposer>}
    </>
  )
}
