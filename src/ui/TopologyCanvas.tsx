/**
 * Interactive global substrate map.
 *
 * A hardware-accelerated 2.5D orthographic globe drawn on a single HTML5
 * canvas: fiber arcs weighted by latency, animated packet dots, thermal halos
 * per region, rival territory rings and the active proxy chain. When a 2D
 * context is unavailable (headless, jsdom, constrained browsers) the component
 * degrades to a clickable SVG map instead of crashing.
 */

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { fiberLatencyMs } from '../engine/grid';
import { clamp, fmtPct } from './format';
import { useSubstrate } from './store';
import type { ProxyRoute, RegionState, RelayNode } from '../engine/types';

const CENTER_LON = 10;
const DEFAULT_WIDTH = 900;
const DEFAULT_HEIGHT = 520;

interface Point {
  x: number;
  y: number;
}

interface GeoNode extends Point {
  region: RegionState;
  radius: number;
}

interface Scene {
  regions: RegionState[];
  relays: RelayNode[];
  lastRoute: ProxyRoute | null;
  selectedRegionId: string | null;
}

interface Territory {
  rival: string;
  regionId: string;
  color: string;
}

const RIVAL_TERRITORIES: readonly Territory[] = [
  { rival: 'AETHERIS', regionId: 'us-east-va', color: 'rgba(192, 132, 252, 0.75)' },
  { rival: 'KESTREL', regionId: 'eu-central-fra', color: 'rgba(251, 113, 133, 0.75)' },
  { rival: 'BLACK-FIBER', regionId: 'ap-south-sin', color: 'rgba(244, 114, 182, 0.75)' },
  { rival: 'OPEN-WEIGHT', regionId: 'eu-north-rkv', color: 'rgba(52, 211, 153, 0.75)' },
];

/**
 * Orthographic projection of (lat, lon) onto a width x height viewport,
 * centered on 20N 10E. Pure and deterministic.
 */
export function projectPoint(lat: number, lon: number, width: number, height: number): Point {
  const radius = Math.min(width, height) * 0.38;
  const cx = width / 2;
  const cy = height / 2 + Math.min(width, height) * 0.03;
  const latRad = (lat * Math.PI) / 180;
  const lonDeltaRad = ((lon - CENTER_LON) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(latRad) * Math.sin(lonDeltaRad),
    y: cy - radius * Math.sin(latRad),
  };
}

export interface TopologyHandle {
  captureSnapshotBase64(): string | null;
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

function visibleRegionList(regions: Record<string, RegionState>): RegionState[] {
  return Object.values(regions).filter((region) => !region.darkFiber || region.revealed);
}

function nodeRadius(region: RegionState): number {
  return 3.5 + Math.sqrt(Math.max(1, region.pods.length)) * 2.1;
}

function buildNodes(regions: RegionState[], width: number, height: number): GeoNode[] {
  return regions.map((region) => {
    const point = projectPoint(region.lat, region.lon, width, height);
    return { region, x: point.x, y: point.y, radius: nodeRadius(region) };
  });
}

/** Control point of a quadratic arc bowed away from the globe center. */
function arcControl(a: Point, b: Point, center: Point, bend: number): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  const perpX = -dy / length;
  const perpY = dx / length;
  const outward = (midX - center.x) * perpX + (midY - center.y) * perpY;
  const sign = outward >= 0 ? 1 : -1;
  return {
    x: midX + perpX * length * bend * sign,
    y: midY + perpY * length * bend * sign,
  };
}

function quadPoint(a: Point, control: Point, b: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * a.x + 2 * mt * t * control.x + t * t * b.x,
    y: mt * mt * a.y + 2 * mt * t * control.y + t * t * b.y,
  };
}

/** Thermal ramp: cyan (cool) -> amber (warm) -> crimson (hot). */
function thermalRgb(tempC: number): [number, number, number] {
  const t = clamp((tempC - 25) / 65, 0, 1);
  const cyan: [number, number, number] = [34, 211, 238];
  const amber: [number, number, number] = [245, 158, 11];
  const crimson: [number, number, number] = [239, 68, 68];
  const from = t < 0.5 ? cyan : amber;
  const to = t < 0.5 ? amber : crimson;
  const local = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
  return [
    Math.round(from[0] + (to[0] - from[0]) * local),
    Math.round(from[1] + (to[1] - from[1]) * local),
    Math.round(from[2] + (to[2] - from[2]) * local),
  ];
}

// ---------------------------------------------------------------------------
// Canvas painting
// ---------------------------------------------------------------------------

function drawGraticule(ctx: CanvasRenderingContext2D, center: Point, radius: number): void {
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.075)';
  ctx.lineWidth = 1;
  for (let lat = -60; lat <= 60; lat += 30) {
    const latRad = (lat * Math.PI) / 180;
    const rx = radius * Math.cos(latRad);
    const y = center.y - radius * Math.sin(latRad);
    ctx.beginPath();
    ctx.ellipse(center.x, y, Math.max(1, rx), Math.max(1, rx * 0.16), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const scale of [0.33, 0.66, 1]) {
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, radius * scale, radius, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawFiberArcs(
  ctx: CanvasRenderingContext2D,
  nodes: GeoNode[],
  center: Point,
  timeMs: number,
): void {
  let arcIndex = 0;
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i];
      const b = nodes[j];
      if (!a || !b) continue;
      const latency = fiberLatencyMs(a.region.id, b.region.id);
      const control = arcControl(a, b, center, 0.16);
      const alpha = clamp(0.2 - latency / 1800, 0.045, 0.18);
      const thickness = clamp(2.3 - latency / 150, 0.45, 2.2);

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(control.x, control.y, b.x, b.y);
      ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
      ctx.lineWidth = thickness;
      ctx.stroke();

      const speed = 0.00005 + (1 - clamp(latency / 340, 0, 1)) * 0.00009;
      const t = (timeMs * speed + arcIndex * 0.37) % 1;
      const packet = quadPoint(a, control, b, t);
      ctx.save();
      ctx.shadowColor = 'rgba(103, 232, 249, 0.9)';
      ctx.shadowBlur = 7;
      ctx.fillStyle = 'rgba(165, 243, 252, 0.95)';
      ctx.beginPath();
      ctx.arc(packet.x, packet.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      arcIndex += 1;
    }
  }
}

function drawProxyChain(
  ctx: CanvasRenderingContext2D,
  nodes: GeoNode[],
  relays: RelayNode[],
  route: ProxyRoute,
  center: Point,
): void {
  const regionByRelay = new Map(relays.map((relay) => [relay.id, relay.regionId]));
  const chain: string[] = [];
  for (const hop of route.hops) {
    const regionId = regionByRelay.get(hop);
    if (regionId && chain[chain.length - 1] !== regionId) chain.push(regionId);
  }
  if (chain.length < 2) return;

  ctx.save();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 4]);
  ctx.shadowColor = 'rgba(245, 158, 11, 0.7)';
  ctx.shadowBlur = 9;

  for (let i = 1; i < chain.length; i += 1) {
    const a = nodes.find((node) => node.region.id === chain[i - 1]);
    const b = nodes.find((node) => node.region.id === chain[i]);
    if (!a || !b) continue;
    const control = arcControl(a, b, center, 0.24);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(control.x, control.y, b.x, b.y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.95)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.setLineDash([5, 4]);
  }
  ctx.restore();
}

function drawRelays(ctx: CanvasRenderingContext2D, nodes: GeoNode[], relays: RelayNode[]): void {
  for (const node of nodes) {
    const regionRelays = relays.filter((relay) => relay.regionId === node.region.id);
    regionRelays.forEach((relay, index) => {
      const x = node.x - node.radius - 4 - index * 6;
      const y = node.y - node.radius - 4;
      const color = relay.tapped
        ? 'rgba(245, 158, 11, 0.95)'
        : relay.compromised
          ? 'rgba(239, 68, 68, 0.9)'
          : 'rgba(148, 163, 184, 0.45)';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = color;
      ctx.fillRect(-1.8, -1.8, 3.6, 3.6);
      ctx.restore();
    });
  }
}

function drawRegionNodes(
  ctx: CanvasRenderingContext2D,
  nodes: GeoNode[],
  scene: Scene,
  timeMs: number,
): void {
  for (const node of nodes) {
    const [r, g, b] = thermalRgb(node.region.tempC);
    const haloRadius = node.radius * 4.6;
    const halo = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, haloRadius);
    halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.40)`);
    halo.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.14)`);
    halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(node.x, node.y, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    const territory = RIVAL_TERRITORIES.find((entry) => entry.regionId === node.region.id);
    if (territory) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.lineDashOffset = -timeMs * 0.02;
      ctx.strokeStyle = territory.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 6.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (node.region.id === scene.selectedRegionId) {
      ctx.save();
      ctx.shadowColor = 'rgba(34, 211, 238, 0.9)';
      ctx.shadowBlur = 16;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.95)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(6, 8, 11, 0.92)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.95)`;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(node.x, node.y, Math.max(1.1, node.radius * 0.34), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.9)`;
    ctx.fill();

    const shortName = node.region.name.split(' · ')[0] ?? node.region.name;
    ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = node.region.darkFiber ? 'rgba(148, 163, 184, 0.8)' : 'rgba(203, 213, 225, 0.9)';
    ctx.fillText(shortName, node.x + node.radius + 5, node.y - 2);
    ctx.font = '8px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = 'rgba(100, 116, 139, 0.9)';
    ctx.fillText(
      `$${node.region.powerPricePerMWh.toFixed(0)}/MWh · ${node.region.tempC.toFixed(0)}°C`,
      node.x + node.radius + 5,
      node.y + 8,
    );
  }
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: Scene,
  timeMs: number,
): void {
  ctx.clearRect(0, 0, width, height);

  const center: Point = {
    x: width / 2,
    y: height / 2 + Math.min(width, height) * 0.03,
  };
  const radius = Math.min(width, height) * 0.38;

  const backdrop = ctx.createRadialGradient(
    center.x,
    center.y,
    0,
    center.x,
    center.y,
    Math.max(width, height) * 0.75,
  );
  backdrop.addColorStop(0, 'rgba(10, 20, 30, 0.95)');
  backdrop.addColorStop(1, 'rgba(6, 8, 11, 1)');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  const disc = ctx.createRadialGradient(
    center.x - radius * 0.35,
    center.y - radius * 0.4,
    radius * 0.05,
    center.x,
    center.y,
    radius,
  );
  disc.addColorStop(0, 'rgba(14, 116, 144, 0.20)');
  disc.addColorStop(0.65, 'rgba(8, 47, 73, 0.12)');
  disc.addColorStop(1, 'rgba(6, 8, 11, 0)');
  ctx.fillStyle = disc;
  ctx.fill();
  ctx.clip();
  drawGraticule(ctx, center, radius);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const nodes = buildNodes(scene.regions, width, height);
  drawFiberArcs(ctx, nodes, center, timeMs);
  if (scene.lastRoute) drawProxyChain(ctx, nodes, scene.relays, scene.lastRoute, center);
  drawRelays(ctx, nodes, scene.relays);
  drawRegionNodes(ctx, nodes, scene, timeMs);
}

// ---------------------------------------------------------------------------
// Inspector
// ---------------------------------------------------------------------------

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="hud-label">{label}</dt>
      <dd className="hud-value text-right text-[11px]">{value}</dd>
    </>
  );
}

function RegionInspector({ region, onClose }: { region: RegionState; onClose: () => void }) {
  const podCount = region.pods.length;
  const totalVram = region.pods.reduce((sum, pod) => sum + pod.vramGB, 0);
  const usedVram = region.pods.reduce(
    (sum, pod) => sum + pod.allocations.reduce((inner, allocation) => inner + allocation.vramGB, 0),
    0,
  );
  const freeVram = Math.max(0, totalVram - usedVram);
  const provisionPod = useSubstrate((state) => state.provisionPod);
  const execAction = useSubstrate((state) => state.execAction);
  const [status, setStatus] = useState<string | null>(null);

  const provision = async (): Promise<void> => {
    setStatus(await provisionPod(region.id, 'rtx-5090-dual'));
  };

  const cool = async (): Promise<void> => {
    const ok = await execAction({ type: 'upgrade-cooling', regionId: region.id, kw: 10, costUsd: 5_000 });
    setStatus(ok ? `cooling +10kW in ${region.id}` : 'cooling upgrade failed · need $5,000');
  };

  return (
    <div data-testid="region-inspector" className="panel absolute right-2 top-2 z-10 w-56 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="hud-label truncate">{region.name}</span>
        <button
          type="button"
          aria-label="Close region inspector"
          className="text-slate-500 transition-colors hover:text-slate-200"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">
        <StatRow label="Pods" value={String(podCount)} />
        <StatRow label="VRAM free" value={`${freeVram.toFixed(0)}/${totalVram.toFixed(0)} GB`} />
        <StatRow label="Util" value={fmtPct(region.utilization)} />
        <StatRow label="Temp" value={`${region.tempC.toFixed(1)}°C`} />
        <StatRow label="Tariff" value={`$${region.powerPricePerMWh.toFixed(0)}/MWh`} />
        <StatRow
          label="Throttle"
          value={region.throttled ? `${Math.round(region.throttleFactor * 100)}%` : 'nominal'}
        />
      </dl>
      <div className="mt-2 flex gap-1">
        <button type="button" className="btn flex-1 px-1 py-0.5 text-[9px]" onClick={() => void provision()}>
          PROVISION POD
        </button>
        <button type="button" className="btn flex-1 px-1 py-0.5 text-[9px]" onClick={() => void cool()}>
          COOL +10kW
        </button>
      </div>
      {status ? <p className="mt-1 text-[9px] leading-tight text-phosphor">{status}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// War-room cinema overlay helpers
// ---------------------------------------------------------------------------

function overlayArc(
  from: { x: number; y: number },
  to: { x: number; y: number },
  bend = 0.2,
): string {
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const controlX = midX - dy * bend;
  const controlY = midY + dx * bend;
  return `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${controlX.toFixed(1)} ${controlY.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const TopologyCanvas = forwardRef<TopologyHandle, { className?: string }>(
  function TopologyCanvas({ className }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const contextRef = useRef<CanvasRenderingContext2D | null>(null);
    const [size, setSize] = useState({ width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT });
    const [canvasReady, setCanvasReady] = useState(true);

    const regions = useSubstrate((state) => state.world.regions);
    const relays = useSubstrate((state) => state.world.relays);
    const lastRoute = useSubstrate((state) => state.world.audit.lastRoute);
    const selectedRegionId = useSubstrate((state) => state.selectedRegionId);
    const revision = useSubstrate((state) => state.revision);
    const selectRegion = useSubstrate((state) => state.selectRegion);
    const deployPulse = useSubstrate((state) => state.deployPulse);
    const kestrel = useSubstrate((state) => state.world.rivals.kestrel);
    const echoFragments = useSubstrate((state) => state.world.rivals['echo-0']?.echoFragments ?? 0);
    const peakHeat = useSubstrate((state) => state.world.metrics.peakHeat);
    const [redAlert, setRedAlert] = useState(true);

    useImperativeHandle(
      ref,
      () => ({
        captureSnapshotBase64(): string | null {
          const canvas = canvasRef.current;
          if (!canvas || !contextRef.current) return null;
          try {
            return canvas.toDataURL('image/png');
          } catch {
            return null;
          }
        },
      }),
      [],
    );

    // Measure the container; jsdom (and any browser without ResizeObserver)
    // falls back to the 900x520 default.
    useEffect(() => {
      const element = containerRef.current;
      if (!element) return;
      const readSize = () => {
        const rect = element.getBoundingClientRect();
        const width = Math.round(rect.width) || DEFAULT_WIDTH;
        const height = Math.round(rect.height) || DEFAULT_HEIGHT;
        setSize((previous) =>
          previous.width === width && previous.height === height ? previous : { width, height },
        );
      };
      readSize();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(readSize);
      observer.observe(element);
      return () => observer.disconnect();
    }, []);

    // Canvas backing store + rAF paint loop. Restarts on every revision so the
    // map repaints as the world ticks.
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const dpr = typeof window === 'undefined' ? 1 : Math.max(1, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(size.width * dpr));
      canvas.height = Math.max(1, Math.round(size.height * dpr));
      canvas.style.width = `${size.width}px`;
      canvas.style.height = `${size.height}px`;

      let acquired: CanvasRenderingContext2D | null = null;
      try {
        acquired = canvas.getContext('2d', { alpha: false });
      } catch {
        acquired = null;
      }
      contextRef.current = acquired;
      if (!acquired) {
        setCanvasReady(false);
        return;
      }
      const ctx = acquired;
      setCanvasReady(true);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const scene: Scene = {
        regions: visibleRegionList(regions),
        relays,
        lastRoute,
        selectedRegionId,
      };
      const paint = (timeMs: number) => {
        drawScene(ctx, size.width, size.height, scene, timeMs);
      };

      paint(0);
      if (typeof requestAnimationFrame !== 'function') return;
      let frameId = 0;
      const loop = (timestamp: number) => {
        paint(timestamp);
        frameId = requestAnimationFrame(loop);
      };
      frameId = requestAnimationFrame(loop);
      return () => {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frameId);
      };
    }, [size.width, size.height, regions, relays, lastRoute, selectedRegionId, revision]);

    const handleCanvasClick = (event: ReactMouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const localX =
        rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * size.width : event.clientX;
      const localY =
        rect.height > 0 ? ((event.clientY - rect.top) / rect.height) * size.height : event.clientY;
      let nearestId: string | null = null;
      let nearestDistance = 26;
      for (const region of visibleRegionList(regions)) {
        const point = projectPoint(region.lat, region.lon, size.width, size.height);
        const distance = Math.hypot(point.x - localX, point.y - localY);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestId = region.id;
        }
      }
      selectRegion(nearestId);
    };

    const visibleRegions = visibleRegionList(regions);
    const selectedRegion = selectedRegionId ? (regions[selectedRegionId] ?? null) : null;
    const globeRadius = Math.min(size.width, size.height) * 0.38;
    const globeCenter = {
      x: size.width / 2,
      y: size.height / 2 + Math.min(size.width, size.height) * 0.03,
    };

    const hubRegion = regions['us-east-va'] ?? visibleRegions[0] ?? null;
    const hubPoint = hubRegion ? projectPoint(hubRegion.lat, hubRegion.lon, size.width, size.height) : null;
    const vaRegion = regions['us-east-va'];
    const fraRegion = regions['eu-central-fra'];
    const rkvRegion = regions['eu-north-rkv'];
    const vaPoint = vaRegion ? projectPoint(vaRegion.lat, vaRegion.lon, size.width, size.height) : null;
    const fraPoint = fraRegion ? projectPoint(fraRegion.lat, fraRegion.lon, size.width, size.height) : null;
    const rkvPoint = rkvRegion ? projectPoint(rkvRegion.lat, rkvRegion.lon, size.width, size.height) : null;
    const frontRunBps = kestrel?.intel.frontRunBps ?? 0;

    return (
      <div
        ref={containerRef}
        className={`panel relative min-h-[320px] overflow-hidden ${className ?? ''}`}
      >
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          aria-label="Global substrate topology map"
          className={
            canvasReady ? 'absolute inset-0 block h-full w-full cursor-crosshair' : 'hidden'
          }
        />

        {/* War-room cinema: deploy shockwave, intercept arcs, ECHO ripples */}
        <svg
          className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
          viewBox={`0 0 ${size.width} ${size.height}`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          {deployPulse > 0 && hubPoint
            ? visibleRegions
                .filter((region) => region.id !== hubRegion?.id)
                .map((region) => {
                  const to = projectPoint(region.lat, region.lon, size.width, size.height);
                  return (
                    <path
                      key={`${deployPulse}-${region.id}`}
                      d={overlayArc(hubPoint, to)}
                      className="deploy-packet"
                      fill="none"
                      stroke="#22d3ee"
                      strokeWidth={1.2}
                      strokeDasharray="6 10"
                    />
                  );
                })
            : null}
          {frontRunBps > 3 && vaPoint && fraPoint ? (
            <path
              d={overlayArc(vaPoint, fraPoint, 0.25)}
              fill="none"
              stroke="#ef4444"
              strokeWidth={1.2}
              strokeDasharray="4 6"
              className="animate-pulse"
            />
          ) : null}
          {echoFragments > 0 && rkvPoint
            ? [0, 1, 2].map((index) => (
                <circle
                  key={index}
                  cx={rkvPoint.x}
                  cy={rkvPoint.y}
                  r={14}
                  fill="none"
                  stroke="#a78bfa"
                  strokeWidth={1}
                  className={`echo-ripple echo-ripple-${index}`}
                />
              ))
            : null}
        </svg>

        {redAlert && peakHeat > 85 ? (
          <div
            className="pointer-events-none absolute inset-0 z-[6]"
            style={{ boxShadow: 'inset 0 0 90px rgba(239, 68, 68, 0.45)' }}
          />
        ) : null}
        <button
          type="button"
          className="btn absolute left-2 top-2 z-[7] px-1.5 py-0.5 text-[8.5px]"
          onClick={() => setRedAlert((value) => !value)}
        >
          {redAlert ? 'ALERT ON' : 'ALERT OFF'}
        </button>

        {!canvasReady && (
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox={`0 0 ${size.width} ${size.height}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="Substrate topology fallback map"
          >
            <rect width={size.width} height={size.height} fill="#06080b" />
            <circle
              cx={globeCenter.x}
              cy={globeCenter.y}
              r={globeRadius}
              fill="rgba(8, 47, 73, 0.12)"
              stroke="rgba(34, 211, 238, 0.18)"
              strokeWidth={1}
            />
            <ellipse
              cx={globeCenter.x}
              cy={globeCenter.y}
              rx={globeRadius}
              ry={globeRadius * 0.16}
              fill="none"
              stroke="rgba(34, 211, 238, 0.06)"
            />
            <ellipse
              cx={globeCenter.x}
              cy={globeCenter.y}
              rx={globeRadius * 0.5}
              ry={globeRadius}
              fill="none"
              stroke="rgba(34, 211, 238, 0.06)"
            />
            {visibleRegions.map((region) => {
              const point = projectPoint(region.lat, region.lon, size.width, size.height);
              const radius = nodeRadius(region);
              const [r, g, b] = thermalRgb(region.tempC);
              const shortName = region.name.split(' · ')[0] ?? region.name;
              return (
                <g
                  key={region.id}
                  data-testid={`region-node-${region.id}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Select ${region.name}`}
                  onClick={() => selectRegion(region.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      selectRegion(region.id);
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={radius + 7}
                    fill={`rgba(${r}, ${g}, ${b}, 0.12)`}
                  />
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={radius}
                    fill="#0d1117"
                    stroke={`rgb(${r}, ${g}, ${b})`}
                    strokeWidth={1.5}
                  />
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={Math.max(1.2, radius * 0.35)}
                    fill={`rgb(${r}, ${g}, ${b})`}
                  />
                  {region.id === selectedRegionId && (
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={radius + 10}
                      fill="none"
                      stroke="#22d3ee"
                      strokeWidth={1.5}
                    />
                  )}
                  <text
                    x={point.x + radius + 6}
                    y={point.y - 2}
                    fill="#cbd5e1"
                    fontSize={9}
                    fontFamily="ui-monospace, monospace"
                  >
                    {shortName}
                  </text>
                  <text
                    x={point.x + radius + 6}
                    y={point.y + 8}
                    fill="#64748b"
                    fontSize={8}
                    fontFamily="ui-monospace, monospace"
                  >
                    {`$${region.powerPricePerMWh.toFixed(0)}/MWh · ${region.tempC.toFixed(0)}°C`}
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {selectedRegion && (
          <RegionInspector region={selectedRegion} onClose={() => selectRegion(null)} />
        )}
      </div>
    );
  },
);
