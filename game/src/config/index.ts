import balanceJson from './balance.json';
import layoutJson from './layout.json';

export type ItemId =
  | 'tomato' | 'corn' | 'egg' | 'milk' | 'truffle' | 'juice' | 'cheese' | 'pie'
  | 'honey' | 'apple' | 'cider' | 'icecream' | 'wheat' | 'flour' | 'bread' | 'pumpkin' | 'gingerbread' | 'fish' | 'smoked'
  | 'carrot' | 'potato' | 'cucumber' | 'strawberry' | 'cabbage' | 'chips' | 'pickles' | 'jam' | 'salad' | 'burger';
export type Category = 'veg' | 'dairy' | 'food' | 'sea';
export type ProducerType = 'plot_tomato' | 'plot_corn' | 'coop' | 'cow' | 'pig' | 'apiary' | 'orchard' | 'field' | 'patch' | 'pier'
  | 'plot_carrot' | 'plot_potato' | 'plot_cucumber' | 'plot_strawberry' | 'plot_cabbage';
export type MachineType = 'blender' | 'cheese' | 'oven' | 'press' | 'creamery' | 'mill' | 'bakery' | 'gingerhouse' | 'smokehouse' | 'fryer' | 'pickler' | 'jamkitchen' | 'saladbar' | 'grill';
export type Role = 'farmer' | 'seller' | 'cashier' | 'operator';
export type EntityKind = 'producer' | 'stall' | 'machine' | 'register' | 'pet' | 'board' | 'building';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Weather = 'sun' | 'cloud' | 'rain';
export type DecorId = 'bench' | 'flowers' | 'fountain' | 'arch';
export type CosmeticSlot = 'hat' | 'outfit' | 'dog';
export type CrystalUp = 'fair' | 'scarecrow' | 'goldTouch' | 'rainDance';

export interface ItemDef { price: number; category: Category; color: string }
/**
 * Animals have `feed`: each crop dropped in their trough is worth `perFeed` products; they hold up to `feedCap` crops.
 * `plant`: grows faster in the rain and attracts pests. `season`: grows only in that season.
 */
export interface ProducerDef { product: ItemId; cycle: number; cap: number; feed?: ItemId[]; perFeed?: number; feedCap?: number; plant?: boolean; season?: Season }
export interface MachineDef {
  inputs: Partial<Record<ItemId, number>>;
  output: ItemId;
  cycle: number;
  inputCap: number;
  outputCap: number;
  /** Works only in this season. */
  season?: Season;
}
export interface ZoneDef { id: string; cost: number; unlocks: string[]; hire?: Role }
export interface EntityLayout {
  kind: EntityKind;
  x: number; z: number; w: number; d: number;
  /** Shelves hold a single product. */
  item?: ItemId;
  trayX?: number; trayZ?: number;
}
export interface Vec2 { x: number; z: number }
export interface AchievementDef { id: string; stat: string; goal: number; crystals: number; icon: string }

export const BALANCE = balanceJson as unknown as {
  version: number;
  flags: { ADS_ENABLED: boolean; DEBUG_ECONOMY: boolean };
  items: Record<ItemId, ItemDef>;
  producers: Record<ProducerType, ProducerDef>;
  machines: Record<MachineType, MachineDef>;
  /** Every product has its own small shelf with this many spots; customerSlots shoppers fit in front. */
  stalls: { slots: number; customerSlots: number; capStep: number; capMaxLevel: number; capGrowth: number };
  player: { speed: number; stack: number; transferInterval: number; pickupRadius: number };
  customers: {
    interval: number; stallDemandBonus: number; fullShelfBonus: number; firstDelay: number; patience: number; minItems: number; maxItems: number;
    maxOnScreen: number; maxOnScreenLow: number; speed: number; checkoutTime: number; checkoutTimeCashier: number;
    minPatience: number; patienceDropPerZone: number; maxItemsLate: number;
    /** Served with at least this share of patience left → tip of `tipShare`. Each happy customer in a row adds `comboStep`. */
    fastShare: number; tipShare: number; comboStep: number; comboMax: number;
  };
  /** Gourmets want a big batch of a pricey item and pay `gourmetMult`; grannies buy one and tip `grannyTip` x price. */
  special: { fromZone: number; gourmetChance: number; grannyChance: number; gourmetCount: number; gourmetMult: number; grannyTip: number; minGourmetPrice: number };
  quests: { firstAfterZone: number; rewardShare: number; minReward: number };
  helpers: {
    maxOnScreen: number; speed: number; stack: number; refillThreshold: number;
    roles: Record<Role, { hireCost: number; color: string; unlockAfterZone: string }>;
  };
  upgrades: {
    costGrowth: number; stackStep: number; speedStep: number; productionStep: number; priceStep: number;
    flowStep: number; offlineStepMinutes: number; maxLevel: number;
    base: Record<'playerStack' | 'playerSpeed' | 'helperSpeed' | 'helperStack' | 'production' | 'machineSpeed' | 'machineCap' | 'stallCap' | 'price' | 'flow' | 'offline', number>;
  };
  zones: ZoneDef[];
  startUnlocked: string[];
  startMoney: number;
  zoneDwell: number;
  /** Seconds to pour the full price into a zone once paying starts. */
  zonePayTime: number;
  offline: { rate: number; baseLimitMinutes: number; minSeconds: number };
  daily: { rewards: number[]; crystals: number[] };
  /** Greenhouse: plants grow faster; seasonal crops keep growing out of season at `offSeason` speed. */
  greenhouse: { growMult: number; offSeason: number };
  /** The apiary's bees pollinate these producers. */
  bees: { pollinates: ProducerType[]; mult: number };
  /** Every `every`-th wholesale visit is a bike courier with a small mixed order and a bigger premium. */
  courier: { firstAfterZone: number; every: number; bonus: number; waitTime: number; minKinds: number; maxKinds: number; maxQty: number; crystals: number };
  /** Market day: one category sells at `mult` x price for `duration` s. */
  bazaar: { fromZone: number; firstDelay: number; minInterval: number; maxInterval: number; duration: number; mult: number };
  /** Harvest contest: harvest `goal` of one crop within `duration` s for crystals and a trophy. */
  contest: { fromZone: number; firstDelay: number; interval: number; duration: number; goalMin: number; goalPerZone: number; goalMax: number; crystals: number };
  /** Rare visitor cards dropped by served customers; the full set pays `setCrystals`. */
  cards: { chance: number; specialChance: number; setCrystals: number; set: { id: string; icon: string }[] };
  /** Wardrobe prices in crystals; 0 = owned from the start. */
  cosmetics: Record<CosmeticSlot, Record<string, number>>;
  bonuses: {
    firstOfferAfter: number;
    income2x: { duration: number; cooldown: number };
    superSpeed: { duration: number; cooldown: number; mult: number };
    tempHelper: { duration: number; cooldown: number };
    wheel: { cooldown: number };
    mockAdSeconds: number;
  };
  pacing: { stuckHintSeconds: number };
  /** Wholesale buyer: arrives every `interval` s after zone `firstAfterZone`, pays `bonus` x shelf price. */
  truck: { firstAfterZone: number; firstDelay: number; interval: number; waitTime: number; bonus: number; minQty: number; maxQty: number; qtyPerZone: number; maxKinds: number; speed: number };
  trashDwell: number;
  /** Weather spells last minTime..maxTime s. Rain speeds plants up; sunny days bring more shoppers. */
  weather: { minTime: number; maxTime: number; rainChance: number; cloudChance: number; rainDanceChance: number; rainGrow: number; sunFlow: number };
  /** Seasons follow play time. */
  seasons: { length: number };
  /** A freshly grown unit is golden with this chance; harvesting it pays `mult` x its price at once. */
  golden: { chance: number; goldTouchChance: number; mult: number };
  /** A crow or rabbit lands on a crop; not chased off within eatTime s, it eats the ripe goods. */
  pests: { fromZone: number; minInterval: number; maxInterval: number; scarecrowMult: number; eatTime: number; scareRadius: number };
  pet: { speed: number; fetchDistance: number };
  /** Notice board orders: deliver goods before the timer runs out for crystals and some coins. */
  board: { slots: number; minTime: number; maxTime: number; refill: number; minQty: number; maxQty: number; coinShare: number };
  /** Crystal shop: `fair` raises all prices by `fairStep` per level. */
  crystalShop: { fair: number[]; fairStep: number; scarecrow: number; goldTouch: number; rainDance: number };
  /** Refrigerated shelves: goods cost more and shoppers wait longer. */
  fridges: { cost: Partial<Record<ItemId, number>>; priceMult: number; patienceMult: number };
  /** Market decor: each piece makes the market more attractive, bringing shoppers faster. */
  decor: Record<DecorId, { cost: number; attract: number; icon: string }>;
  /** Moving to a new farm after `afterZone`: everything resets, income grows by `step` per move. */
  prestige: { afterZone: string; step: number; crystals: number };
  achievements: AchievementDef[];
  save: { autosaveSeconds: number; schemaVersion: number };
};

export const LAYOUT = layoutJson as unknown as {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** The fishing pier opens the meadow up to this Z. */
  northMaxZ: number;
  playerStart: Vec2;
  marketFloor: { x: number; z: number; w: number; d: number };
  entities: Record<string, EntityLayout>;
  customerPath: {
    spawn: Vec2; entry: Vec2; slotZ: number; slotSpacing: number; viaZ: number;
    queueStart: Vec2; queueStep: Vec2; exit: Vec2;
  };
  helperIdle: Record<Role, Vec2>;
  zoneFrames: Record<string, { x: number; z: number; w: number; d: number }>;
  /** Bin where the player throws away unwanted goods by standing next to it. */
  trash: { x: number; z: number; w: number; d: number };
  /** Wholesale truck parking spot; it drives in along Z = z from `fromX`. */
  truck: { x: number; z: number; w: number; d: number; fromX: number };
  /** Decor spots; solid pieces block walking. */
  decor: Record<DecorId, { x: number; z: number; w: number; d: number; solid?: boolean }[]>;
  lake: { x: number; z: number; rx: number; rz: number };
  /** Trophy stand for harvest contest cups. */
  trophies: Vec2;
};

export const ITEM_IDS = Object.keys(BALANCE.items) as ItemId[];
export const ROLES: Role[] = ['farmer', 'seller', 'cashier', 'operator'];
export const PRODUCER_TYPES = Object.keys(BALANCE.producers) as ProducerType[];
export const MACHINE_TYPES = Object.keys(BALANCE.machines) as MachineType[];
export const CATEGORIES: Category[] = ['veg', 'dairy', 'food', 'sea'];
export const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const DECOR_IDS = Object.keys(BALANCE.decor) as DecorId[];
export const CRYSTAL_UPS: CrystalUp[] = ['fair', 'scarecrow', 'goldTouch', 'rainDance'];

const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
/** Debug panel and window.game: dev server only, never in the published build. */
export const DEBUG_ECONOMY = import.meta.env.DEV && (BALANCE.flags.DEBUG_ECONOMY || params.has('debug'));
/** `?ads=none` simulates a platform without rewarded ads. */
export const ADS_MODE = params.get('ads') ?? (BALANCE.flags.ADS_ENABLED ? 'auto' : 'none');
