import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import gsap from 'gsap'
import { PATH, heightAt } from '../world/terrain'
import { useValley, live } from '../store'
import { windUniforms } from '../shaders/wind'
import { SPECIES } from '../flowers/geometry'

const damp = THREE.MathUtils.damp

/**
 * Free 360° camera with OrbitControls + aerial/garden POV + click-to-focus + WASD/Arrows:
 *  - Left-drag / 1-finger drag: orbit 360° around any angle, all the way up to top-down aerial POV
 *  - Right-drag / Shift+drag / 2-finger drag: pan anywhere across the valley
 *  - Scroll wheel / pinch: zoom smoothly from close-up flowers to wide sky view
 *  - WASD / Arrow keys / Q-E: glide freely over the meadow
 *  - Click / tap a flower: zoom in to inspect it; drag, scroll, Esc, or button to return
 */
export default function CameraDirector() {
  const { camera, gl } = useThree()
  const ctrl = useRef()
  const focus = useValley((s) => s.focus)
  const pov = useValley((s) => s.pov)

  const s = useMemo(() => ({
    pointerT: 0,
    down: null,
    keys: new Set(),
    camTween: null,
  }), [])

  const tmp = useMemo(() => ({
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    c: new THREE.Vector3(),
    ray: new THREE.Raycaster(),
    ndc: new THREE.Vector2(),
    q: new THREE.Vector3(),
  }), [])

  const stopTween = () => {
    if (s.camTween) { s.camTween.kill(); s.camTween = null }
  }

  const flyTo = (camPos, targetPos, duration = 2.0, onDone) => {
    const c = ctrl.current
    if (!c) return
    stopTween()
    const state = {
      cx: camera.position.x, cy: camera.position.y, cz: camera.position.z,
      tx: c.target.x, ty: c.target.y, tz: c.target.z,
    }
    s.camTween = gsap.to(state, {
      cx: camPos.x, cy: camPos.y, cz: camPos.z,
      tx: targetPos.x, ty: targetPos.y, tz: targetPos.z,
      duration,
      ease: 'power3.inOut',
      onUpdate: () => {
        camera.position.set(state.cx, state.cy, state.cz)
        c.target.set(state.tx, state.ty, state.tz)
        c.update()
      },
      onComplete: () => { s.camTween = null; onDone?.() },
    })
  }

  // Initial aerial-to-garden intro glide (yields immediately if user interacts)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const pStart = q.has('p') ? THREE.MathUtils.clamp(Number(q.get('p')) || 0, 0, 0.99) : 0.14
    const p0 = PATH.getPointAt(pStart)
    const ahead = PATH.getPointAt(Math.min(pStart + 0.05, 1))
    const dir = ahead.clone().sub(p0).setY(0).normalize()
    const gy = heightAt(p0.x, p0.z)

    const gardenTarget = new THREE.Vector3(p0.x + dir.x * 5, gy + 0.75, p0.z + dir.z * 5)
    const gardenCam = new THREE.Vector3(p0.x - dir.x * 2.5, gy + 1.45, p0.z - dir.z * 2.5)

    if (q.has('p')) {
      camera.position.copy(gardenCam)
      if (ctrl.current) { ctrl.current.target.copy(gardenTarget); ctrl.current.update() }
      useValley.getState().set({ started: true })
      return
    }

    const skyCam = new THREE.Vector3(p0.x + 14, gy + 24, p0.z + 24)
    const skyTarget = new THREE.Vector3(p0.x, gy + 0.5, p0.z - 8)
    camera.position.copy(skyCam)
    if (ctrl.current) { ctrl.current.target.copy(skyTarget); ctrl.current.update() }

    const t = setTimeout(() => {
      flyTo(gardenCam, gardenTarget, 4.5, () => useValley.getState().set({ started: true }))
    }, 350)
    return () => { clearTimeout(t); stopTween() }
  }, [camera])

  // POV preset transitions (Aerial / Garden)
  useEffect(() => {
    if (!pov || !ctrl.current) return
    useValley.getState().set({ focus: null, started: true })
    if (pov.mode === 'aerial') {
      const mid = PATH.getPointAt(0.24)
      const gy = heightAt(mid.x, mid.z)
      flyTo(
        new THREE.Vector3(mid.x + 10, gy + 38, mid.z + 20),
        new THREE.Vector3(mid.x, gy + 0.5, mid.z - 4),
        1.8
      )
    } else if (pov.mode === 'garden') {
      const p0 = PATH.getPointAt(0.18)
      const ahead = PATH.getPointAt(0.24)
      const dir = ahead.clone().sub(p0).setY(0).normalize()
      const gy = heightAt(p0.x, p0.z)
      flyTo(
        new THREE.Vector3(p0.x - dir.x * 2, gy + 1.35, p0.z - dir.z * 2),
        new THREE.Vector3(p0.x + dir.x * 5, gy + 0.75, p0.z + dir.z * 5),
        1.8
      )
    }
  }, [pov])

  // Flower click focus
  useEffect(() => {
    if (!ctrl.current) return
    if (focus) {
      const h = focus.position
      const dir = tmp.a.set(camera.position.x - h.x, 0, camera.position.z - h.z)
      if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1)
      dir.normalize()
      flyTo(
        new THREE.Vector3(h.x + dir.x * 0.85, h.y + 0.34, h.z + dir.z * 0.85),
        new THREE.Vector3(h.x, h.y + 0.02, h.z),
        1.4
      )
    }
  }, [focus])

  // Pointer wind, flower picking, and keyboard movement
  useEffect(() => {
    const el = gl.domElement
    const pointerToRay = (e) => {
      const r = el.getBoundingClientRect()
      tmp.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      tmp.ray.setFromCamera(tmp.ndc, camera)
      return tmp.ray.ray
    }
    const groundHit = (ray) => {
      let prev = 0
      for (let t = 0.5; t < 90; t += t < 10 ? 0.2 : 0.7) {
        ray.at(t, tmp.q)
        if (tmp.q.y < heightAt(tmp.q.x, tmp.q.z) + 0.35) {
          ray.at((t + prev) / 2, tmp.q)
          return tmp.q
        }
        prev = t
      }
      return null
    }
    const nearestFlower = (ray) => {
      let best = null, bd = 1e9
      const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z
      const dx = ray.direction.x, dy = ray.direction.y, dz = ray.direction.z
      for (const h of live.flowerHeads) {
        const bx = h.x - cx, by = h.y - cy, bz = h.z - cz
        const along = bx * dx + by * dy + bz * dz
        if (along < 0.3 || along > 26 || along >= bd) continue
        const perpSq = Math.max(0, bx * bx + by * by + bz * bz - along * along)
        const tol = 0.06 + 0.1 * h.s + along * 0.004
        if (perpSq < tol * tol) { bd = along; best = h }
      }
      return best
    }

    let lastProbe = 0
    const onDown = (e) => {
      if (e.button === 0) s.down = { x: e.clientX, y: e.clientY }
    }
    const onMove = (e) => {
      if (e.buttons > 0) return
      const now = performance.now()
      if (now - lastProbe < 32) return
      lastProbe = now
      const ray = pointerToRay(e)
      const hit = groundHit(ray)
      if (hit) {
        windUniforms.uPointer.value.copy(hit)
        s.pointerT = live.time
      }
      el.style.cursor = nearestFlower(ray) ? 'pointer' : 'grab'
    }
    const onUp = (e) => {
      if (!s.down || e.button !== 0) return
      const moved = Math.hypot(e.clientX - s.down.x, e.clientY - s.down.y)
      s.down = null
      if (moved >= 6) return
      const h = nearestFlower(pointerToRay(e))
      if (h) {
        const sp = SPECIES[h.type]
        useValley.getState().set({ focus: { name: sp.name, latin: sp.latin, position: { x: h.x, y: h.y, z: h.z }, id: Math.random() }, started: true })
      } else if (useValley.getState().focus) {
        useValley.getState().set({ focus: null })
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && useValley.getState().focus) useValley.getState().set({ focus: null })
      s.keys.add(e.key.toLowerCase())
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'q', 'e'].includes(e.key.toLowerCase())) {
        stopTween()
        useValley.getState().set({ started: true })
      }
    }
    const onKeyUp = (e) => s.keys.delete(e.key.toLowerCase())

    el.style.cursor = 'grab'
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [camera, gl])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05)
    windUniforms.uPointerOn.value = damp(windUniforms.uPointerOn.value, live.time - s.pointerT < 1.5 ? 1 : 0, 3, dt)
    const c = ctrl.current
    if (!c) return

    // Keyboard free-flight movement (WASD / Arrow keys / Q-E)
    if (s.keys.size > 0) {
      const fwd = tmp.a.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize()
      const right = tmp.b.set(fwd.z, 0, -fwd.x)
      const move = tmp.c.set(0, 0, 0)
      if (s.keys.has('w') || s.keys.has('arrowup')) move.add(fwd)
      if (s.keys.has('s') || s.keys.has('arrowdown')) move.sub(fwd)
      if (s.keys.has('d') || s.keys.has('arrowright')) move.add(right)
      if (s.keys.has('a') || s.keys.has('arrowleft')) move.sub(right)
      let dy = 0
      if (s.keys.has('e')) dy += 1
      if (s.keys.has('q')) dy -= 1
      const dist = camera.position.distanceTo(c.target)
      const speed = Math.max(4, Math.min(28, dist * 0.65)) * dt
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(speed)
        camera.position.add(move)
        c.target.add(move)
      }
      if (dy !== 0) {
        camera.position.y += dy * speed
        c.target.y += dy * speed * 0.5
      }
    }

    // Keep target and camera within valley bounds and safely above terrain
    let changed = s.keys.size > 0
    const nx = THREE.MathUtils.clamp(c.target.x, -95, 95)
    const nz = THREE.MathUtils.clamp(c.target.z, -130, 75)
    if (nx !== c.target.x || nz !== c.target.z) { c.target.x = nx; c.target.z = nz; changed = true }
    const minTY = heightAt(c.target.x, c.target.z) - 0.25
    if (c.target.y < minTY) { c.target.y = minTY; changed = true }
    const minCY = heightAt(camera.position.x, camera.position.z) + 0.35
    if (camera.position.y < minCY) { camera.position.y = minCY; changed = true }
    if (changed) c.update()
  })

  return (
    <OrbitControls
      ref={ctrl}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      enablePan
      screenSpacePanning={false}
      enableZoom
      zoomSpeed={1.05}
      minDistance={0.55}
      maxDistance={150}
      enableRotate
      rotateSpeed={0.75}
      minPolarAngle={0.05}
      maxPolarAngle={Math.PI * 0.488}
      onStart={() => {
        stopTween()
        const st = useValley.getState()
        if (!st.started || st.focus) st.set({ started: true, focus: null })
      }}
    />
  )
}
