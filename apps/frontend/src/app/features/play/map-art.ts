/**
 * World map art. /assets/maps is cached by browsers for a day plus a week of
 * stale-while-revalidate (vercel.json): bump the version whenever the image is
 * rebuilt (tools/map-art/tiles.mjs), or players keep the old one.
 */
export const MAP_ART_VERSION = 3;
export const MAP_ART_URL = `/assets/maps/map-background.webp?v=${MAP_ART_VERSION}`;
/** One square of the map, four times sharper, for up close. */
export const mapTileUrl = (col: number, row: number): string => `/assets/maps/tiles/${col}-${row}.webp?v=${MAP_ART_VERSION}`;
