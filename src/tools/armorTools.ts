import { readJson } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { resolveTraits } from "../utils/traitResolver.js";
import { searchShopsForItem } from "../utils/shopSearch.js";
import { PARAM_KEYS, ICONS_PER_ROW } from "../utils/constants.js";
import type {
  RpgArmor,
  RpgSystem,
  RpgState,
  RpgSkill,
  RpgActor,
  RpgClass,
  RpgEnemy,
} from "../types.js";

export interface GetArmorParams {
  name?: string;
  id?: number;
  all?: boolean;
  atypeId?: number;
  etypeId?: number;
  min_price?: number;
  max_price?: number;
  resolve_types?: boolean;
  resolve_traits?: boolean;
  resolve_equippers?: boolean;
  resolve_equipped_by?: boolean;
  resolve_drops?: boolean;
  search_shops?: boolean;
}

function buildParamsObject(params: number[]) {
  return {
    maxHp: params[0] ?? 0,
    maxMp: params[1] ?? 0,
    atk: params[2] ?? 0,
    def: params[3] ?? 0,
    matk: params[4] ?? 0,
    mdef: params[5] ?? 0,
    agi: params[6] ?? 0,
    luk: params[7] ?? 0,
  };
}

function buildActiveParams(params: number[]) {
  const active: Array<{ stat: string; value: number }> = [];
  for (let i = 0; i < PARAM_KEYS.length; i++) {
    const v = params[i] ?? 0;
    if (v !== 0) active.push({ stat: PARAM_KEYS[i], value: v });
  }
  return active;
}

/** Scan Actors.json and Classes.json for trait code 52 granting this armor type. */
function findEquippers(
  atypeId: number,
  actors: (RpgActor | null)[],
  classes: (RpgClass | null)[],
) {
  const refs: Array<{
    sourceFile: string;
    sourceId: number;
    sourceName: string;
    context: string;
  }> = [];
  for (const a of actors) {
    if (!a) continue;
    if (a.traits?.some((t) => t.code === 52 && t.dataId === atypeId)) {
      refs.push({
        sourceFile: "Actors.json",
        sourceId: a.id,
        sourceName: a.name,
        context: `Actor trait grants equip access to armor type ${atypeId}`,
      });
    }
  }
  for (const c of classes) {
    if (!c) continue;
    if (c.traits?.some((t) => t.code === 52 && t.dataId === atypeId)) {
      refs.push({
        sourceFile: "Classes.json",
        sourceId: c.id,
        sourceName: c.name,
        context: `Class trait grants equip access to armor type ${atypeId}`,
      });
    }
  }
  return refs;
}

/** Scan Actors.json equips[] for actors who currently have this armor equipped. */
function findEquippedBy(
  armorId: number,
  actors: (RpgActor | null)[],
  system: RpgSystem,
) {
  const refs: Array<{
    actorId: number;
    actorName: string;
    slotIndex: number;
    slotName: string;
  }> = [];
  for (const a of actors) {
    if (!a) continue;
    a.equips.forEach((equipId, slotIndex) => {
      // Each actor equip slot index maps to equipTypes[slotIndex + 1].
      // equips store armor ids; weapons live in the weapon slot. Distinguishing
      // requires the slot's equip type — slot 0 (etype 1) is the weapon slot.
      const slotTypeId = slotIndex + 1;
      const isWeaponSlot = slotTypeId === 1;
      if (!isWeaponSlot && equipId === armorId) {
        refs.push({
          actorId: a.id,
          actorName: a.name,
          slotIndex,
          slotName: system.equipTypes[slotTypeId] ?? `Slot #${slotTypeId}`,
        });
      }
    });
  }
  return refs;
}

/** Scan Enemies.json dropItems for kind===3 (armor) drops of this armor. */
function findDrops(armorId: number, enemies: (RpgEnemy | null)[]) {
  const refs: Array<{
    enemyId: number;
    enemyName: string;
    dropKind: number;
    dropRate: number;
  }> = [];
  for (const e of enemies) {
    if (!e) continue;
    for (const d of e.dropItems ?? []) {
      if (d.kind === 3 && d.dataId === armorId) {
        refs.push({
          enemyId: e.id,
          enemyName: e.name,
          dropKind: d.kind,
          dropRate: d.denominator > 0 ? 1 / d.denominator : 0,
        });
      }
    }
  }
  return refs;
}

function passesFilters(armor: RpgArmor, params: GetArmorParams): boolean {
  if (params.atypeId !== undefined && armor.atypeId !== params.atypeId)
    return false;
  if (params.etypeId !== undefined && armor.etypeId !== params.etypeId)
    return false;
  if (params.min_price !== undefined && armor.price < params.min_price)
    return false;
  if (params.max_price !== undefined && armor.price > params.max_price)
    return false;
  return true;
}

export function getArmor(params: GetArmorParams) {
  const armors = readJson("data/Armors.json") as (RpgArmor | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const statesData = params.resolve_traits
    ? (readJson("data/States.json") as (RpgState | null)[])
    : undefined;
  const skillsData = params.resolve_traits
    ? (readJson("data/Skills.json") as (RpgSkill | null)[])
    : undefined;
  const actors =
    params.resolve_equippers || params.resolve_equipped_by
      ? (readJson("data/Actors.json") as (RpgActor | null)[])
      : undefined;
  const classes = params.resolve_equippers
    ? (readJson("data/Classes.json") as (RpgClass | null)[])
    : undefined;
  const enemies = params.resolve_drops
    ? (readJson("data/Enemies.json") as (RpgEnemy | null)[])
    : undefined;

  const { matches, matchWarning } = resolveQuery(armors, params, "armor");

  const filtered = matches.filter((m) => passesFilters(m.record, params));

  const results = filtered.map((m) => {
    const armor = m.record;
    const result: Record<string, unknown> = {
      id: armor.id,
      name: armor.name,
      iconIndex: armor.iconIndex,
      iconGrid: {
        row: Math.floor(armor.iconIndex / ICONS_PER_ROW),
        col: armor.iconIndex % ICONS_PER_ROW,
      },
      description: armor.description,
      note: armor.note,
      price: armor.price,
      sellPrice: Math.floor(armor.price / 2),
      atypeId: armor.atypeId,
      etypeId: armor.etypeId,
      params: buildParamsObject(armor.params),
      activeParams: buildActiveParams(armor.params),
      traits: resolveTraits(
        armor.traits,
        !!params.resolve_traits,
        system,
        statesData,
        skillsData,
      ),
    };

    if (params.resolve_types) {
      // atypeId -> armorTypes[]  (what kind of armor)
      result.atypeName =
        system.armorTypes[armor.atypeId] ?? `ArmorType #${armor.atypeId}`;
      // etypeId -> equipTypes[]  (which slot it occupies)
      result.etypeName =
        system.equipTypes[armor.etypeId] ?? `Slot #${armor.etypeId}`;
    }

    if (params.resolve_equippers && actors && classes) {
      result.equipperRefs = findEquippers(armor.atypeId, actors, classes);
    }
    if (params.resolve_equipped_by && actors) {
      result.equippedByRefs = findEquippedBy(armor.id, actors, system);
    }
    if (params.resolve_drops && enemies) {
      result.dropRefs = findDrops(armor.id, enemies);
    }
    if (params.search_shops) {
      result.shopRefs = searchShopsForItem(armor.id, 3);
    }

    return result;
  });

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
