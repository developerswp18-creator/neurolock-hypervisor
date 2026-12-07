"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { POISONED, clamp, damp, layerY, lerp, phases, smoothstep } from "@/lib/layout";
import { useStore } from "@/lib/store";
import type { StationId } from "@/lib/types";
import { Monolith } from "./Monolith";

/** Camera poses used when a station is expanded. Each frames a different Monolith zone. */
export const FOCUS_POSES: Record<StationId, { pos: [number, number, number]; look: [number, number, number] }> = {
  "mcp-station": { pos: [4.6, 0.4, 8.2], look: [0, layerY(14), 0] },
  "entropy-station": { pos: [-8.6, 0.8, 10.4], look: [0, 0, 0] },
  "redteam-station": { pos: [3.5, layerY(POISONED) + 0.8, 5.4], look: [0, layerY(POISONED), 0] },
  "guardrail-station": { pos: [-2.4, layerY(POISONED) + 0.5, 4.3], look: [0, layerY(POISONED), 0] },
};

function Beam() {
  const grp = useRef<THREE.Group>(null);
  const core = useRef<THREE.MeshBasicMaterial>(null);
  const halo = useRef<THREE.MeshBasicMaterial>(null);
  const pS = useRef(0);
  const L = 22;

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    pS.current = lerp(pS.current, useStore.getState().progress, damp(5, dt));
    const b = phases.beam(pS.current);
    if (grp.current) grp.current.visible = b > 0.003;
    if (core.current) core.current.opacity = b * 0.95;
    if (halo.current) halo.current.opacity = b * 0.22;
  });

  return (
    <group ref={grp} rotation-z={-0.26} visible={false}>
      <mesh position={[-L / 2, 0, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.035, 0.035, L, 12, 1, true]} />
        <meshBasicMaterial ref={core} color="#FCD9A0" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh position={[-L / 2, 0, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.2, 0.2, L, 16, 1, true]} />
        <meshBasicMaterial ref={halo} color="#F59E0B" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function CameraRig() {
  const look = useRef(new THREE.Vector3(0, 0, 0));
  const want = useRef(new THREE.Vector3());
  const wantLook = useRef(new THREE.Vector3());
  const pS = useRef(0);
  const shift = useRef(0);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const cam = state.camera as THREE.PerspectiveCamera;
    const { progress, focus } = useStore.getState();
    pS.current = lerp(pS.current, progress, damp(5, dt));
    const p = pS.current;
    const t = state.clock.elapsedTime;

    if (focus) {
      const f = FOCUS_POSES[focus];
      want.current.set(...f.pos);
      wantLook.current.set(...f.look);
    } else {
      const a2 = clamp((p - 0.3) / 0.3);
      const arc = Math.sin(a2 * Math.PI); // 0 at 30% and 60%, 1 at 45%
      const dolly = lerp(18.5, 15.5, smoothstep(0.18, 0.3, p));
      const radius = lerp(dolly, 8.8, arc);
      const theta = arc * 0.95;
      const actPos = new THREE.Vector3(Math.sin(theta) * radius, arc * 1.3, Math.cos(theta) * radius);
      const actLook = new THREE.Vector3(0, layerY(POISONED) * 0.75 * arc * smoothstep(0.38, 0.47, p), 0);
      const ch = phases.chamber(p);
      const overview = new THREE.Vector3(Math.sin(t * 0.1) * 0.6, 0.8 + Math.sin(t * 0.13) * 0.2, 16.8);
      want.current.copy(actPos).lerp(overview, ch);
      wantLook.current.copy(actLook).lerp(new THREE.Vector3(0, 0, 0), ch);
    }

    const k = damp(focus ? 2.8 : 4, dt);
    cam.position.lerp(want.current, k);
    look.current.lerp(wantLook.current, k);
    cam.lookAt(look.current);

    // Shift the projected image right while a station is fullscreen, so the Monolith stays visible beside the panel.
    shift.current = lerp(shift.current, focus ? 1 : 0, damp(3, dt));
    const { width, height } = state.size;
    if (shift.current > 0.002) {
      cam.setViewOffset(width, height, -width * 0.19 * shift.current, 0, width, height);
    } else if (cam.view?.enabled) {
      cam.clearViewOffset();
    }
  });
  return null;
}

export default function Scene({ active }: { active: boolean }) {
  const camera = useMemo(() => ({ position: [0, 0, 18.5] as [number, number, number], fov: 40, near: 0.1, far: 80 }), []);
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={[1, 1.75]}
      camera={camera}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      style={{ position: "absolute", inset: 0 }}
    >
      <Beam />
      <Monolith />
      <Sparkles count={110} scale={[12, 11, 7]} size={2.2} speed={0.22} opacity={0.5} color="#E2E8F0" />
      <CameraRig />
    </Canvas>
  );
}
