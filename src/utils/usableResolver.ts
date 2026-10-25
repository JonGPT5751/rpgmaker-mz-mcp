import { fileExists } from "./fileHandler.js";
import {
  PARAM_NAMES,
  ICONS_PER_ROW,
  SCOPE_LABELS,
  OCCASION_LABELS,
  HIT_TYPE_LABELS,
  DAMAGE_TYPE_LABELS,
} from "./constants.js";
import type { RpgSystem, RpgState, RpgSkill, RpgCommonEvent } from "../types.js";

// Shared shapes for the usable-item (item/skill) family.

export interface RawEffect {
  code: number;
  dataId: number;
  value1: number;
  value2: number;
}

export interface EffectEntry extends RawEffect {
  label?: string;
}

export interface DamageBlock {
  type: number;
  typeLabel?: string;
  elementId: number;
  elementName?: string;
  formula: string;
  formulaNote?: string;
  variance: number;
  critical: boolean;
}

export interface ConfigIssue {
  field: string;
  issue: string;
  advice: string;
}

export function decodeScopeLabel(scope: number): string {
  return SCOPE_LABELS[scope] ?? `scope #${scope}`;
}

export function decodeOccasionLabel(occasion: number): string {
  return OCCASION_LABELS[occasion] ?? `occasion #${occasion}`;
}

export function decodeHitTypeLabel(hitType: number): string {
  return HIT_TYPE_LABELS[hitType] ?? `hitType #${hitType}`;
}

export function decodeDamageTypeLabel(type: number): string {
  return DAMAGE_TYPE_LABELS[type] ?? `damageType #${type}`;
}

/** Resolve a single effect entry into a human-readable label (opt-in). */
export function resolveEffect(
  e: RawEffect,
  shouldResolve: boolean,
  statesData?: (RpgState | null)[],
  skillsData?: (RpgSkill | null)[],
  commonEventsData?: (RpgCommonEvent | null)[],
): EffectEntry {
  const base: EffectEntry = {
    code: e.code,
    dataId: e.dataId,
    value1: e.value1,
    value2: e.value2,
  };
  if (!shouldResolve) return base;

  const pct = (v: number) => Math.round(v * 100) + "%";
  const statName = (id: number) => PARAM_NAMES[id] ?? `Param #${id}`;

  switch (e.code) {
    case 11: {
      const parts: string[] = [];
      if (e.value1 > 0) parts.push(`${pct(e.value1)} of max HP`);
      if (e.value2 > 0) parts.push(`${e.value2} flat HP`);
      return { ...base, label: `Recover HP: ${parts.length ? parts.join(" + ") : "0 HP"}` };
    }
    case 12: {
      const parts: string[] = [];
      if (e.value1 > 0) parts.push(`${pct(e.value1)} of max MP`);
      if (e.value2 > 0) parts.push(`${e.value2} flat MP`);
      return { ...base, label: `Recover MP: ${parts.length ? parts.join(" + ") : "0 MP"}` };
    }
    case 13:
      return { ...base, label: `Gain ${e.value1} TP` };
    case 21: {
      const sName =
        e.dataId === 0
          ? "Normal Attack states"
          : statesData?.[e.dataId]?.name ?? `State #${e.dataId}`;
      return { ...base, label: `Add State: ${sName} (${pct(e.value1)} chance)` };
    }
    case 22: {
      const sName = statesData?.[e.dataId]?.name ?? `State #${e.dataId}`;
      return { ...base, label: `Remove State: ${sName} (${pct(e.value1)} chance)` };
    }
    case 31:
      return { ...base, label: `Buff ${statName(e.dataId)} for ${e.value1} turn(s)` };
    case 32:
      return { ...base, label: `Debuff ${statName(e.dataId)} for ${e.value1} turn(s)` };
    case 33:
      return { ...base, label: `Remove Buff: ${statName(e.dataId)}` };
    case 34:
      return { ...base, label: `Remove Debuff: ${statName(e.dataId)}` };
    case 41:
      return {
        ...base,
        label: e.dataId === 0 ? "Special Effect: Escape" : `Special Effect #${e.dataId}`,
      };
    case 42:
      return { ...base, label: `Grow: ${statName(e.dataId)} permanently +${e.value1}` };
    case 43: {
      const skName = skillsData?.[e.dataId]?.name ?? `Skill #${e.dataId}`;
      return { ...base, label: `Learn Skill: ${skName}` };
    }
    case 44: {
      const ceName = commonEventsData?.[e.dataId]?.name ?? `CommonEvent #${e.dataId}`;
      return { ...base, label: `Call Common Event: ${ceName}` };
    }
    default:
      return { ...base, label: `Unknown effect code ${e.code} — may be plugin-defined` };
  }
}

interface RawDamage {
  type: number;
  elementId: number;
  formula: string;
  variance: number;
  critical: boolean;
}

export function resolveDamage(
  damage: RawDamage,
  shouldResolve: boolean,
  system: RpgSystem,
): DamageBlock {
  const block: DamageBlock = {
    type: damage.type,
    elementId: damage.elementId,
    formula: damage.formula,
    variance: damage.variance,
    critical: damage.critical,
  };
  if (shouldResolve) {
    block.typeLabel = decodeDamageTypeLabel(damage.type);
    // elementId -1 means "Normal Attack element" in MZ; 0 means "none".
    if (damage.elementId === -1) block.elementName = "Normal Attack element";
    else block.elementName = system.elements[damage.elementId] ?? `Element #${damage.elementId}`;
    block.formulaNote =
      "This is raw JavaScript evaluated at runtime (a, b, v, etc.). It is " +
      "surfaced as text and never evaluated by this tool.";
  }
  return block;
}

interface UsableRecord {
  id: number;
  name: string;
  iconIndex: number;
  description: string;
  note: string;
  occasion: number;
  scope: number;
  hitType: number;
  speed: number;
  repeats: number;
  successRate: number;
  tpGain: number;
  animationId: number;
  damage: RawDamage;
  effects: RawEffect[];
}

export interface UsableBaseParams {
  resolve_effects?: boolean;
  resolve_damage?: boolean;
  resolve_animation?: boolean;
}

/**
 * Builds the fields shared by items and skills: icon, occasion/scope/hitType
 * labels, repeats/successRate/tpGain notes, animation resolution, damage, and
 * effects. Returned as a plain record for the caller to merge.
 */
export function buildUsableItemBase(
  usable: UsableRecord,
  params: UsableBaseParams,
  system: RpgSystem,
  animationsData?: Array<{ id: number; name: string } | null>,
  statesData?: (RpgState | null)[],
  skillsData?: (RpgSkill | null)[],
  commonEventsData?: (RpgCommonEvent | null)[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: usable.id,
    name: usable.name,
    iconIndex: usable.iconIndex,
    iconGrid: {
      row: Math.floor(usable.iconIndex / ICONS_PER_ROW),
      col: usable.iconIndex % ICONS_PER_ROW,
    },
    description: usable.description,
    note: usable.note,
    occasion: usable.occasion,
    occasionLabel: decodeOccasionLabel(usable.occasion),
    scope: usable.scope,
    scopeLabel: decodeScopeLabel(usable.scope),
    hitType: usable.hitType,
    hitTypeLabel: decodeHitTypeLabel(usable.hitType),
    speed: usable.speed,
    repeats: usable.repeats,
    successRate: usable.successRate,
    tpGain: usable.tpGain,
  };

  if (usable.repeats > 1) {
    out.repeatsNote = `Hits ${usable.repeats} times per use.`;
  }

  // successRateNote — only when < 100 AND an add/remove-state effect can fail.
  if (usable.successRate < 100) {
    const hasChanceEffect = usable.effects.some(
      (e) => (e.code === 21 || e.code === 22) && e.value1 < 1.0,
    );
    if (hasChanceEffect) {
      out.successRateNote =
        `Overall success rate is ${usable.successRate}%; individual state ` +
        `effects roll their own chance on top of this.`;
    }
  }

  if (usable.tpGain > 0) {
    out.tpGainLabel = `User gains ${usable.tpGain} TP on use`;
  }

  // Animation resolution.
  out.animationId = usable.animationId;
  if (usable.animationId === -1) {
    out.animationLabel = "default_attack";
  } else if (usable.animationId === 0) {
    out.animationLabel = "none";
  } else {
    out.animationLabel = "animation";
    if (params.resolve_animation && animationsData) {
      const anim = animationsData[usable.animationId];
      if (anim) out.animationName = anim.name;
    }
  }

  out.damage = resolveDamage(usable.damage, !!params.resolve_damage, system);

  out.effects = usable.effects.map((e) =>
    resolveEffect(e, !!params.resolve_effects, statesData, skillsData, commonEventsData),
  );

  return out;
}
