import {
  PARAM_NAMES,
  XPARAM_NAMES,
  SPARAM_NAMES,
  SPECIAL_FLAG_NAMES,
  PARTY_ABILITY_NAMES,
} from "./constants.js";
import type {
  RawTrait,
  ResolvedTrait,
  RpgSystem,
  RpgState,
  RpgSkill,
} from "../types.js";

/**
 * Returns traits as-is when shouldResolve is false; otherwise decodes each
 * trait into human-readable form. The single most-reused helper across tools.
 */
export function resolveTraits(
  traits: RawTrait[],
  shouldResolve: boolean,
  system: RpgSystem,
  statesData?: (RpgState | null)[],
  skillsData?: (RpgSkill | null)[],
): RawTrait[] | ResolvedTrait[] {
  if (!shouldResolve) return traits;
  return traits.map((t) =>
    resolveSingleTrait(t, system, statesData, skillsData),
  );
}

export function resolveSingleTrait(
  t: RawTrait,
  system: RpgSystem,
  statesData?: (RpgState | null)[],
  skillsData?: (RpgSkill | null)[],
): ResolvedTrait {
  const pct = (v: number) => Math.round(v * 100) + "%";
  const stateName = (id: number) => statesData?.[id]?.name ?? `State #${id}`;
  const skillName = (id: number) => skillsData?.[id]?.name ?? `Skill #${id}`;
  const elem = (id: number) => system.elements[id] ?? `Element #${id}`;
  const stype = (id: number) => system.skillTypes[id] ?? `SkillType #${id}`;
  const wtype = (id: number) => system.weaponTypes[id] ?? `WeaponType #${id}`;
  const atype = (id: number) => system.armorTypes[id] ?? `ArmorType #${id}`;
  const etype = (id: number) => system.equipTypes[id] ?? `Slot #${id}`;

  switch (t.code) {
    // ── RATES ──
    case 11:
      return { ...t, category: "Element Rate",
        targetName: elem(t.dataId),
        description: `${elem(t.dataId)} damage ×${pct(t.value)}` };
    case 12:
      return { ...t, category: "Debuff Rate",
        targetName: PARAM_NAMES[t.dataId] ?? `Param #${t.dataId}`,
        description: `${PARAM_NAMES[t.dataId]} debuff chance ×${pct(t.value)}` };
    case 13:
      return { ...t, category: "State Rate",
        targetName: stateName(t.dataId),
        description: `${stateName(t.dataId)} infliction chance ×${pct(t.value)}` };
    case 14:
      return { ...t, category: "State Resist",
        targetName: stateName(t.dataId),
        description: `Immune to ${stateName(t.dataId)}` };

    // ── PARAMETERS ──
    case 21:
      return { ...t, category: "Parameter Rate",
        targetName: PARAM_NAMES[t.dataId] ?? `Param #${t.dataId}`,
        description: `${PARAM_NAMES[t.dataId]} ×${pct(t.value)}` };
    case 22:
      return { ...t, category: "Extra Parameter",
        targetName: XPARAM_NAMES[t.dataId] ?? `XParam #${t.dataId}`,
        description: `${XPARAM_NAMES[t.dataId]} +${pct(t.value)}` };
    case 23:
      return { ...t, category: "Special Parameter",
        targetName: SPARAM_NAMES[t.dataId] ?? `SParam #${t.dataId}`,
        description: `${SPARAM_NAMES[t.dataId]} ×${pct(t.value)}` };

    // ── ATTACK MODIFIERS ──
    case 31:
      return { ...t, category: "Attack Element",
        targetName: elem(t.dataId),
        description: `Normal attacks treated as ${elem(t.dataId)}` };
    case 32:
      return { ...t, category: "Attack State",
        targetName: stateName(t.dataId),
        description: `Normal attacks may inflict ${stateName(t.dataId)} at ${pct(t.value)}` };
    case 33:
      return { ...t, category: "Attack Speed",
        targetName: "Speed",
        description: `Attack speed +${t.value}` };
    case 34:
      return { ...t, category: "Attack Times",
        targetName: "Hits",
        description: `+${t.value} extra attack hit(s)` };
    case 35:
      return { ...t, category: "Attack Skill",
        targetName: skillName(t.dataId),
        description: `Normal attack replaced with ${skillName(t.dataId)}` };

    // ── SKILLS & EQUIPMENT ──
    case 41:
      return { ...t, category: "Add Skill Type",
        targetName: stype(t.dataId),
        description: `Unlocks skill type: ${stype(t.dataId)}` };
    case 42:
      return { ...t, category: "Seal Skill Type",
        targetName: stype(t.dataId),
        description: `Seals skill type: ${stype(t.dataId)}` };
    case 43:
      return { ...t, category: "Add Skill",
        targetName: skillName(t.dataId),
        description: `Grants skill: ${skillName(t.dataId)}` };
    case 44:
      return { ...t, category: "Seal Skill",
        targetName: skillName(t.dataId),
        description: `Seals skill: ${skillName(t.dataId)}` };
    case 51:
      return { ...t, category: "Equip Weapon Type",
        targetName: wtype(t.dataId),
        description: `Can equip weapon type: ${wtype(t.dataId)}` };
    case 52:
      return { ...t, category: "Equip Armor Type",
        targetName: atype(t.dataId),
        description: `Can equip armor type: ${atype(t.dataId)}` };
    case 53:
      return { ...t, category: "Lock Equip",
        targetName: etype(t.dataId),
        description: `Equipment locked in slot: ${etype(t.dataId)}` };
    case 54:
      return { ...t, category: "Seal Equip Slot",
        targetName: etype(t.dataId),
        description: `Slot sealed (cannot equip): ${etype(t.dataId)}` };
    case 55:
      return { ...t, category: "Slot Type",
        targetName: t.dataId === 1 ? "Dual Wield" : "Normal",
        description: t.dataId === 1 ? "Dual wield enabled" : "Normal equipment" };

    // ── BATTLE ACTIONS ──
    case 61:
      return { ...t, category: "Action Times+",
        targetName: "Actions",
        description: `Extra action per turn, probability ${pct(t.value)}` };
    case 62:
      return { ...t, category: "Special Flag",
        targetName: SPECIAL_FLAG_NAMES[t.dataId] ?? `Flag #${t.dataId}`,
        description: `Special: ${SPECIAL_FLAG_NAMES[t.dataId] ?? `Flag #${t.dataId}`}` };
    case 64:
      return { ...t, category: "Party Ability",
        targetName: PARTY_ABILITY_NAMES[t.dataId] ?? `Ability #${t.dataId}`,
        description: `Party: ${PARTY_ABILITY_NAMES[t.dataId] ?? `Ability #${t.dataId}`}` };

    default:
      return { ...t,
        category: `Unknown (code ${t.code})`,
        targetName: "?",
        description: `Unrecognised trait code — may be plugin-defined` };
  }
}
