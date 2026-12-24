export * from './enums';
export * from './types';
export * from './dto';
export * from './attributes';
export * from './battle-engine';
export * from './equipment/hands';
export * from './equipment/requirements';
export const TOWN_MAP_ID = 'map_town' as const;
export type PendingMapTransitionReason = 'town_request' | 'map_request';
export interface PendingMapTransition { destinationMapId: string; reason: PendingMapTransitionReason; requestedAt?: string; }
export * from './world-activity';
export * from './item-instance';
export * from './appearance';
export * from './town';

/** Maximum gross value for a Market order/purchase and a single Mail gold attachment. */
export const MAX_MARKET_ORDER_GOLD = 999_999_999 as const;
export * from './elements';
export * from './tree-layout';

export const WAREHOUSE_SLOTS = 15 as const;
export const VENDOR_TRADE_SLOTS = 12 as const;
export * from './death-penalty';
export * from './profession-progression';
export * from './npc-price-policy';
export * from './pix-donations';
export * from './admin';
export * from './seasonal';
export * from './essences';
