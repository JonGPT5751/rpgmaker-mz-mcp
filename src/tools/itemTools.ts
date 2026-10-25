import { readJson } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { searchShopsForItem } from "../utils/shopSearch.js";
import { buildUsableItemBase } from "../utils/usableResolver.js";
import { ITYPE_LABELS } from "../utils/constants.js";
import type {
  RpgItem,
  RpgSystem,
  RpgState,
  RpgSkill,
  RpgCommonEvent,
  RpgEnemy,
  RpgAnimation,
} from "../types.js";

export interface GetItemParams {
  name?: string;
  id?: number;
  all?: boolean;
  itypeId?: number;
  occasion?: number;
  consumable?: boolean;
  resolve_effects?: boolean;
  resolve_damage?: boolean;
  resolve_animation?: boolean;
  resolve_drops?: boolean;
  search_shops?: boolean;
  flag_config_issues?: boolean;
}

function buildConfigIssues(item: RpgItem) {
  const issues: Array<{ field: string; issue: string; advice: string }> = [];

  // 1. Key item that is consumable.
  if (item.itypeId === 2 && item.consumable) {
    issues.push({
      field: "consumable",
      issue: "Key item is marked consumable — it will be destroyed on use.",
      advice: "Key items are usually non-consumable. Set consumable = false unless this is intentional.",
    });
  }
  // 2. Occasion Never.
  if (item.occasion === 3) {
    issues.push({
      field: "occasion",
      issue: "Occasion is 'never' — this item can never be used from menu or battle.",
      advice: "If the item is meant to be usable, change occasion. 'Never' is only correct for pure material/collectible items.",
    });
  }
  // 3. Damage type set but formula is effectively zero.
  if (item.damage.type > 0 && item.damage.formula === "0") {
    issues.push({
      field: "damage.formula",
      issue: `Damage type is set (${item.damage.type}) but the formula is "0" — it will do nothing.`,
      advice: "Provide a real damage formula, or set the damage type to 0 (none).",
    });
  }
  return issues;
}

function buildDrops(itemId: number, enemies: (RpgEnemy | null)[]) {
  const refs: Array<Record<string, unknown>> = [];
  for (const e of enemies) {
    if (!e) continue;
    for (const d of e.dropItems ?? []) {
      if (d.kind === 1 && d.dataId === itemId) {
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

function passesFilters(item: RpgItem, params: GetItemParams): boolean {
  if (params.itypeId !== undefined && item.itypeId !== params.itypeId) return false;
  if (params.occasion !== undefined && item.occasion !== params.occasion) return false;
  if (params.consumable !== undefined && item.consumable !== params.consumable) return false;
  return true;
}

export function getItem(params: GetItemParams) {
  const items = readJson("data/Items.json") as (RpgItem | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const statesData = params.resolve_effects
    ? (readJson("data/States.json") as (RpgState | null)[])
    : undefined;
  const skillsData = params.resolve_effects
    ? (readJson("data/Skills.json") as (RpgSkill | null)[])
    : undefined;
  const commonEventsData = params.resolve_effects
    ? (readJson("data/CommonEvents.json") as (RpgCommonEvent | null)[])
    : undefined;
  const animationsData = params.resolve_animation
    ? (readJson("data/Animations.json") as (RpgAnimation | null)[])
    : undefined;
  const enemies = params.resolve_drops
    ? (readJson("data/Enemies.json") as (RpgEnemy | null)[])
    : undefined;

  const { matches, matchWarning } = resolveQuery(items, params, "item");
  const filtered = matches.filter((m) => passesFilters(m.record, params));

  const results = filtered.map((m) => {
    const item = m.record;
    const base = buildUsableItemBase(
      item,
      params,
      system,
      animationsData as Array<{ id: number; name: string } | null> | undefined,
      statesData,
      skillsData,
      commonEventsData,
    );

    const result: Record<string, unknown> = {
      ...base,
      itypeId: item.itypeId,
      itypeLabel: ITYPE_LABELS[item.itypeId] ?? `itype #${item.itypeId}`,
      consumable: item.consumable,
      price: item.price,
      sellPrice: Math.floor(item.price / 2),
    };

    if (params.flag_config_issues) {
      const issues = buildConfigIssues(item);
      if (issues.length > 0) result.configIssues = issues;
    }
    if (params.resolve_drops && enemies) {
      result.dropRefs = buildDrops(item.id, enemies);
    }
    if (params.search_shops) {
      result.shopRefs = searchShopsForItem(item.id, 1);
    }

    return result;
  });

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
