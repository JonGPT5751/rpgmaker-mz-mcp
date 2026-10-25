import { readJson } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { resolveTraits } from "../utils/traitResolver.js";
import { searchShopsForItem } from "../utils/shopSearch.js";
import { PARAM_KEYS, ICONS_PER_ROW } from "../utils/constants.js";
import type {
  RpgWeapon,
  RpgSystem,
  RpgState,
  RpgSkill,
  RpgActor,
  RpgClass,
  RpgEnemy,
  RpgAnimation,
} from "../types.js";

export interface GetWeaponParams {
  name?: string;
  id?: number;
  all?: boolean;
  wtypeId?: number;
  min_price?: number;
  max_price?: number;
  resolve_types?: boolean;
  resolve_traits?: boolean;
  resolve_animation?: boolean;
  resolve_equippers?: boolean;
  resolve_equipped_by?: boolean;
  resolve_drops?: boolean;
  search_shops?: boolean;
  search_skills?: boolean;
}

function buildParamsObject(params: number[]) {
  return {
    maxHp: params[0] ?? 0, maxMp: params[1] ?? 0,
    atk: params[2] ?? 0, def: params[3] ?? 0,
    matk: params[4] ?? 0, mdef: params[5] ?? 0,
    agi: params[6] ?? 0, luk: params[7] ?? 0,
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

/** Actors/classes granting equip access to this weapon TYPE via trait code 51. */
function findEquippers(
  wtypeId: number,
  actors: (RpgActor | null)[],
  classes: (RpgClass | null)[],
) {
  const refs: Array<{ sourceFile: string; sourceId: number; sourceName: string; context: string }> = [];
  for (const a of actors) {
    if (!a) continue;
    if (a.traits?.some((t) => t.code === 51 && t.dataId === wtypeId)) {
      refs.push({
        sourceFile: "Actors.json",
        sourceId: a.id,
        sourceName: a.name,
        context: `Actor trait grants equip access to weapon type ${wtypeId}`,
      });
    }
  }
  for (const c of classes) {
    if (!c) continue;
    if (c.traits?.some((t) => t.code === 51 && t.dataId === wtypeId)) {
      refs.push({
        sourceFile: "Classes.json",
        sourceId: c.id,
        sourceName: c.name,
        context: `Class trait grants equip access to weapon type ${wtypeId}`,
      });
    }
  }
  return refs;
}

/** Actors with this weapon currently equipped (weapon slot = slotTypeId 1). */
function findEquippedBy(
  weaponId: number,
  actors: (RpgActor | null)[],
  system: RpgSystem,
) {
  const refs: Array<{ actorId: number; actorName: string; slotIndex: number; slotName: string }> = [];
  for (const a of actors) {
    if (!a) continue;
    a.equips.forEach((equipId, slotIndex) => {
      const slotTypeId = slotIndex + 1;
      const isWeaponSlot = slotTypeId === 1;
      if (isWeaponSlot && equipId === weaponId) {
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

/** Enemies that drop this weapon (drop kind 2). */
function findDrops(weaponId: number, enemies: (RpgEnemy | null)[]) {
  const refs: Array<{ enemyId: number; enemyName: string; denominator: number; dropChance: number }> = [];
  for (const e of enemies) {
    if (!e) continue;
    for (const d of e.dropItems ?? []) {
      if (d.kind === 2 && d.dataId === weaponId) {
        refs.push({
          enemyId: e.id,
          enemyName: e.name,
          denominator: d.denominator,
          dropChance: d.denominator > 0 ? 1 / d.denominator : 0,
        });
      }
    }
  }
  return refs;
}

/** Skills requiring this weapon TYPE (requiredWtypeId1 OR requiredWtypeId2). */
function findSkills(wtypeId: number, skills: (RpgSkill | null)[]) {
  const refs: Array<{ skillId: number; skillName: string; context: string }> = [];
  for (const s of skills) {
    if (!s) continue;
    if (s.requiredWtypeId1 === wtypeId || s.requiredWtypeId2 === wtypeId) {
      refs.push({
        skillId: s.id,
        skillName: s.name,
        context:
          s.requiredWtypeId1 === wtypeId && s.requiredWtypeId2 === wtypeId
            ? "Skill requires this weapon type (both slots)"
            : "Skill requires this weapon type",
      });
    }
  }
  return refs;
}

function passesFilters(w: RpgWeapon, params: GetWeaponParams): boolean {
  if (params.wtypeId !== undefined && w.wtypeId !== params.wtypeId) return false;
  if (params.min_price !== undefined && w.price < params.min_price) return false;
  if (params.max_price !== undefined && w.price > params.max_price) return false;
  return true;
}

export function getWeapon(params: GetWeaponParams) {
  const weapons = readJson("data/Weapons.json") as (RpgWeapon | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const statesData = params.resolve_traits
    ? (readJson("data/States.json") as (RpgState | null)[])
    : undefined;
  const skillsForTraits = params.resolve_traits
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
  const skillsForSearch = params.search_skills
    ? (readJson("data/Skills.json") as (RpgSkill | null)[])
    : undefined;
  const animations = params.resolve_animation
    ? (readJson("data/Animations.json") as (RpgAnimation | null)[])
    : undefined;

  const { matches, matchWarning } = resolveQuery(weapons, params, "weapon");
  const filtered = matches.filter((m) => passesFilters(m.record, params));

  const results = filtered.map((m) => {
    const w = m.record;
    const result: Record<string, unknown> = {
      id: w.id,
      name: w.name,
      iconIndex: w.iconIndex,
      iconGrid: {
        row: Math.floor(w.iconIndex / ICONS_PER_ROW),
        col: w.iconIndex % ICONS_PER_ROW,
      },
      description: w.description,
      note: w.note,
      price: w.price,
      sellPrice: Math.floor(w.price / 2),
      etypeId: w.etypeId,
      params: buildParamsObject(w.params),
      activeParams: buildActiveParams(w.params),
      traits: resolveTraits(w.traits, !!params.resolve_traits, system, statesData, skillsForTraits),
      wtypeId: w.wtypeId,
      // wtypeId 0 = no restriction; not a weaponTypes[] lookup (index 0 is "").
      wtypeLabel:
        w.wtypeId === 0
          ? "none (no weapon type restriction)"
          : system.weaponTypes[w.wtypeId] ?? `WeaponType #${w.wtypeId}`,
      animationId: w.animationId,
      // For weapons, animationId 0 = system default attack animation (NOT "none").
      animationLabel:
        w.animationId === 0
          ? "default (system attack animation)"
          : `Animation #${w.animationId}`,
    };

    if (params.resolve_types) {
      result.etypeName = system.equipTypes[w.etypeId] ?? `Slot #${w.etypeId}`;
      result.wtypeName =
        w.wtypeId === 0 ? "none" : system.weaponTypes[w.wtypeId] ?? `WeaponType #${w.wtypeId}`;
    }

    // etypeWarning — weapons normally occupy slot 1.
    if (w.etypeId !== 1) {
      const slotName = system.equipTypes[w.etypeId] ?? `Slot #${w.etypeId}`;
      result.etypeWarning =
        `This weapon's equip slot is #${w.etypeId} (${slotName}), not the standard ` +
        `weapon slot (#1). It will occupy the "${slotName}" slot instead — verify this is intentional.`;
    }

    if (params.resolve_animation && animations && w.animationId > 0) {
      const anim = animations[w.animationId];
      if (anim) result.animationName = anim.name;
    }

    if (params.resolve_equippers && actors && classes) {
      result.equipperRefs = findEquippers(w.wtypeId, actors, classes);
    }
    if (params.resolve_equipped_by && actors) {
      result.equippedByRefs = findEquippedBy(w.id, actors, system);
    }
    if (params.resolve_drops && enemies) {
      result.dropRefs = findDrops(w.id, enemies);
    }
    if (params.search_shops) {
      result.shopRefs = searchShopsForItem(w.id, 2);
    }
    if (params.search_skills) {
      // wtypeId 0 has no type restriction → no skills can require it: [] (not omitted).
      result.skillRefs =
        w.wtypeId === 0 || !skillsForSearch ? [] : findSkills(w.wtypeId, skillsForSearch);
    }

    return result;
  });

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
