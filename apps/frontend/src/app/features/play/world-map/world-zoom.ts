/** The side of a map on the world map at zoom 1. */
export const TILE = 153;
export const ZOOM_MIN = 0.5;

/** Far: only the map. Mid: a pin per map. Near: the people. */
export type ZoomBand = 'far' | 'mid' | 'near';
export function zoomBand(zoom: number): ZoomBand { return zoom <= 0.8 ? 'far' : zoom <= 2 ? 'mid' : 'near'; }

/** Close enough for one map to almost fill the canvas. */
export function maxZoom(width: number, height: number): number { return Math.max(1, 0.9 * Math.min(width, height) / TILE); }

export function clampZoom(zoom: number, width: number, height: number): number { return Math.max(ZOOM_MIN, Math.min(maxZoom(width, height), zoom)); }
