// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TopologyCanvas, projectPoint } from '../../src/ui/TopologyCanvas';
import type { TopologyHandle } from '../../src/ui/TopologyCanvas';
import { useSubstrate } from '../../src/ui/store';

const WIDTH = 900;
const HEIGHT = 520;

describe('projectPoint', () => {
  it('is deterministic for identical inputs', () => {
    const first = projectPoint(39.04, -77.49, WIDTH, HEIGHT);
    const second = projectPoint(39.04, -77.49, WIDTH, HEIGHT);
    expect(first).toEqual(second);
    expect(Number.isFinite(first.x)).toBe(true);
    expect(Number.isFinite(first.y)).toBe(true);
  });

  it('projects known coordinates inside the viewport bounds', () => {
    const coordinates: Array<[number, number]> = [
      [39.04, -77.49],
      [50.11, 8.68],
      [35.68, 139.69],
      [64.15, -21.94],
      [1.35, 103.82],
      [-23.55, -46.63],
      [90, 0],
      [-90, 180],
    ];
    for (const [lat, lon] of coordinates) {
      const point = projectPoint(lat, lon, WIDTH, HEIGHT);
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(WIDTH);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(HEIGHT);
    }
  });

  it('keeps the projection centered on the horizontal midpoint', () => {
    const point = projectPoint(0, 10, 800, 600);
    expect(point.x).toBeCloseTo(400, 6);
  });
});

describe('TopologyCanvas', () => {
  beforeEach(() => {
    useSubstrate.setState({ selectedRegionId: null });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the SVG fallback without a canvas context and lists region names', () => {
    render(<TopologyCanvas className="h-[520px]" />);
    expect(screen.getAllByText(/Virginia/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Frankfurt/).length).toBeGreaterThan(0);
    expect(document.querySelector('canvas')).not.toBeNull();
    expect(document.querySelector('svg')).not.toBeNull();
  });

  it('returns null from captureSnapshotBase64 when no canvas context exists', () => {
    const ref = createRef<TopologyHandle>();
    render(<TopologyCanvas ref={ref} />);
    expect(ref.current).not.toBeNull();
    expect(ref.current?.captureSnapshotBase64()).toBeNull();
  });

  it('selects a region when a fallback node is clicked', () => {
    render(<TopologyCanvas />);
    fireEvent.click(screen.getByRole('button', { name: /Select Virginia/ }));
    expect(useSubstrate.getState().selectedRegionId).toBe('us-east-va');
    expect(document.querySelector('[data-testid="region-inspector"]')?.textContent).toContain('Pods');
  });
});
