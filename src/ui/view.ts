import type { BuildingDef } from '../data/types';
import type { Entity } from '../sim/entity';

export type Tool = 'select' | 'build' | 'broom' | 'remove';

export interface GhostTile {
  x: number;
  y: number;
  rot: number;
}

export interface View {
  camX: number;
  camY: number;
  zoom: number;
  targetZoom: number;
  tool: Tool;
  buildDef: BuildingDef | null;
  rot: number;
  mouseX: number;
  mouseY: number;
  worldX: number;
  worldY: number;
  hoverX: number;
  hoverY: number;
  dragLine: GhostTile[] | null;
  removeRect: { x0: number; y0: number; x1: number; y1: number } | null;
  selected: Entity | null;
  hovered: Entity | null;
  overlay: 'none' | 'power' | 'deposits' | 'coverage' | 'core';
  broomActive: boolean;
  brushLast?: { x: number; y: number };
  brushDust: number;
  brushYield: number;
  movedAt: number;
  width: number;
  height: number;
  dpr: number;
}

export const createView = (camX: number, camY: number): View => ({
  camX,
  camY,
  zoom: 26,
  targetZoom: 26,
  tool: 'select',
  buildDef: null,
  rot: 0,
  mouseX: 0,
  mouseY: 0,
  worldX: 0,
  worldY: 0,
  hoverX: 0,
  hoverY: 0,
  dragLine: null,
  removeRect: null,
  selected: null,
  hovered: null,
  overlay: 'none',
  broomActive: false,
  brushDust: 0,
  brushYield: 0,
  movedAt: 0,
  width: 800,
  height: 600,
  dpr: 1,
});

export const screenToWorld = (v: View, sx: number, sy: number): [number, number] => [
  v.camX + (sx - v.width / 2) / v.zoom,
  v.camY + (sy - v.height / 2) / v.zoom,
];

export const worldToScreen = (v: View, wx: number, wy: number): [number, number] => [
  (wx - v.camX) * v.zoom + v.width / 2,
  (wy - v.camY) * v.zoom + v.height / 2,
];
