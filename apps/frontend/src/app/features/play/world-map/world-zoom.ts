/** The side of a map on the world map at zoom 1. */
export const TILE = 153;
export const ZOOM_MIN = 0.5;

/** Close enough for one map to almost fill the canvas. */
export function maxZoom(width: number, height: number): number { return Math.max(1, 0.9 * Math.min(width, height) / TILE); }

/** Far: only the map, all the way out. Mid: a pin per map, from the first step in. Near: the people; on a small canvas, which cannot zoom in as much, from a little before its limit. */
export type ZoomBand = 'far' | 'mid' | 'near';
export function zoomBand(zoom: number, width: number, height: number): ZoomBand { return zoom <= ZOOM_MIN * 1.02 ? 'far' : zoom <= Math.min(2, 0.85 * maxZoom(width, height)) ? 'mid' : 'near'; }

export function clampZoom(zoom: number, width: number, height: number): number { return Math.max(ZOOM_MIN, Math.min(maxZoom(width, height), zoom)); }
