import { readJson } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { resolveTraits } from "../utils/traitResolver.js";
import {
  RESTRICTION_LABELS,
  AUTO_REMOVAL_LABELS,
  MOTION_LABELS,
  OVERLAY_LABELS,
  ICONS_PER_ROW,
} from "../utils/constants.js";
import type {
  RawTrait,
  RpgState,
  RpgSystem,
  RpgSkill,
  RpgItem,
  RpgActor,
  RpgClass,
  RpgArmor,
  RpgWeapon,
  RpgEnemy,
} from "../types.js";

export interface GetStateParams {
  name?: string;
  id?: number;
  all?: boolean;
  restriction?: number;
  resolve_traits?: boolean;
  search_usages?: boolean;
  flag_patterns?: boolean;
}

// Trait code 62 (Special Flag) dataIds that mean "cannot die" in this project.
// VERIFIED against the live project's States.json: code 62 dataIds present are
// 1 (Guard) and 2 (Substitute) — the standard MZ special flags, NEITHER of which
// grants immortality. Vanilla MZ has NO trait-based death prevention, so this set
// is intentionally empty. Add a dataId here only if a plugin in a given project
// defines a death-prevention special flag with a known id.
const IMMORTAL_SPECIAL_FLAG_DATAIDS = new Set<number>();

const IMMORTAL_NOTE_PATTERNS = [
  /<Immortal>/i,
  /<immortal state>/i,
  /<cannot die>/i,
  /<undying>/i,
];

interface StateRecord extends RpgState {
  note: string;
  restriction: number;
  priority: number;
  motion: number;
  overlay: number;
  removeAtBattleEnd: boolean;
  removeByRestriction: boolean;
  autoRemovalTiming: number;
  minTurns: number;
  maxTurns: number;
  removeByDamage: boolean;
  chanceByDamage: number;
  removeByWalking: boolean;
  // NOTE: the real MZ data field is `stepsToRemove` (plural), despite the
  // output interface naming it `stepToRemove`.
  stepsToRemove: number;
  message1: string;
  message2: string;
  message3: string;
  message4: string;
  iconIndex: number;
  traits: RawTrait[];
}

function buildRemoval(state: StateRecord) {
  const activeSummary: string[] = [];
  if (state.removeAtBattleEnd) activeSummary.push("Removed at battle end");
  if (state.autoRemovalTiming > 0) {
    const timingLabel = AUTO_REMOVAL_LABELS[state.autoRemovalTiming];
    activeSummary.push(
      state.minTurns === state.maxTurns
        ? `Auto-removed after ${state.minTurns} turn(s) (${timingLabel})`
        : `Auto-removed after ${state.minTurns}–${state.maxTurns} turns (${timingLabel})`,
    );
  }
  if (state.removeByDamage)
    activeSummary.push(`Removed by damage (${state.chanceByDamage}% chance)`);
  if (state.removeByWalking)
    activeSummary.push(`Removed after ${state.stepsToRemove} steps`);
  if (state.removeByRestriction)
    activeSummary.push("Removed when restriction ends");
  if (activeSummary.length === 0) {
    activeSummary.push(
      "No removal conditions active — permanent until explicitly removed",
    );
  }

  const timingLabel = (AUTO_REMOVAL_LABELS[state.autoRemovalTiming] ??
    `timing #${state.autoRemovalTiming}`) as
    | "never"
    | "action end"
    | "turn end";

  let durationSummary: string;
  if (state.autoRemovalTiming === 0) {
    durationSummary = "Permanent (no turn countdown)";
  } else if (state.minTurns === state.maxTurns) {
    durationSummary = `Fixed ${state.minTurns} turn(s) (${timingLabel})`;
  } else {
    durationSummary = `${state.minTurns}–${state.maxTurns} turns (${timingLabel})`;
  }

  return {
    atBattleEnd: state.removeAtBattleEnd,
    byRestriction: state.removeByRestriction,
    autoRemovalTiming: state.autoRemovalTiming,
    autoRemovalTimingLabel: timingLabel,
    minTurns: state.minTurns,
    maxTurns: state.maxTurns,
    durationSummary,
    byDamage: state.removeByDamage,
    chanceByDamage: state.chanceByDamage,
    byWalking: state.removeByWalking,
    stepToRemove: state.stepsToRemove, // read plural field, output singular name
    activeSummary,
  };
}

function buildMessages(state: StateRecord) {
  const all = [state.message1, state.message2, state.message3, state.message4];
  const hasPlaceholder = all.some((m) => (m ?? "").includes("%1"));
  const msg: Record<string, unknown> = {
    actorInflicted: state.message1 ?? "",
    enemyInflicted: state.message2 ?? "",
    persists: state.message3 ?? "",
    removed: state.message4 ?? "",
    hasPlaceholder,
  };
  if (hasPlaceholder) {
    msg.placeholderNote =
      "%1 is replaced at runtime with the afflicted battler's name.";
  }
  return msg;
}

function buildPatternFlags(state: StateRecord) {
  const flags: Array<{ pattern: string; description: string; advice?: string }> = [];

  const structuralPermanence =
    state.autoRemovalTiming === 0 &&
    !state.removeAtBattleEnd &&
    !state.removeByDamage;

  // Primary (reliable): trait code 62 with a known death-prevention dataId +
  // structural permanence. Empty dataId set on vanilla MZ, so this won't fire.
  const hasImmortalFlag = (state.traits ?? []).some(
    (t) => t.code === 62 && IMMORTAL_SPECIAL_FLAG_DATAIDS.has(t.dataId),
  );
  if (hasImmortalFlag && structuralPermanence) {
    flags.push({
      pattern: "immortal_state",
      description:
        "State grants a death-prevention special flag and is structurally permanent.",
      advice: "Ensure something removes this state, or battlers will be unkillable.",
    });
  } else {
    // Secondary (hint only): notetag scan, plugin-dependent and unverified.
    const matched = IMMORTAL_NOTE_PATTERNS.some((re) => re.test(state.note));
    if (matched) {
      flags.push({
        pattern: "possible_immortal_state",
        description:
          "An immortality notetag was found in the state's note. This is plugin-dependent and NOT verified against engine data.",
        advice:
          "Confirm the relevant plugin is installed and defines this behaviour.",
      });
    }
  }

  // restriction_conflict_risk — only when restriction > 0 AND removeByRestriction.
  if (state.restriction > 0 && state.removeByRestriction) {
    flags.push({
      pattern: "restriction_conflict_risk",
      description:
        `State applies restriction "${RESTRICTION_LABELS[state.restriction]}" but is also set to ` +
        `remove itself when the restriction ends — it may clear almost immediately.`,
      advice: "Verify this self-removal is intended; otherwise the restriction has little effect.",
    });
  }

  // fully_permanent — structural signal, independent of immortal detection.
  const noRemoval =
    state.autoRemovalTiming === 0 &&
    !state.removeAtBattleEnd &&
    !state.removeByDamage &&
    !state.removeByWalking &&
    !state.removeByRestriction;
  if (noRemoval) {
    flags.push({
      pattern: "fully_permanent",
      description:
        "No removal condition is active — this state persists until explicitly removed by an event/skill.",
    });
  }

  // silent_state — no messages at all.
  const anyMessage = [
    state.message1, state.message2, state.message3, state.message4,
  ].some((m) => (m ?? "").length > 0);
  if (!anyMessage) {
    flags.push({
      pattern: "silent_state",
      description: "State has no inflict/persist/remove messages — it applies silently.",
    });
  }

  return flags;
}

function searchStateUsages(
  stateId: number,
  statesRaw: (RpgState | null)[],
) {
  const refs: Array<{ sourceType: string; sourceId: number; sourceName: string; detail: string }> = [];

  const skills = readJson("data/Skills.json") as (RpgSkill | null)[];
  const items = readJson("data/Items.json") as (RpgItem | null)[];
  const actors = readJson("data/Actors.json") as (RpgActor | null)[];
  const classes = readJson("data/Classes.json") as (RpgClass | null)[];
  const armors = readJson("data/Armors.json") as (RpgArmor | null)[];
  const weapons = readJson("data/Weapons.json") as (RpgWeapon | null)[];
  const enemies = readJson("data/Enemies.json") as (RpgEnemy | null)[];

  // Skills / Items — effect codes 21 (add) / 22 (remove).
  const scanUsable = (
    data: Array<{ id: number; name: string; effects?: Array<{ code: number; dataId: number; value1: number }> } | null>,
    inflictType: string,
    removeType: string,
    kind: string,
  ) => {
    for (const rec of data) {
      if (!rec) continue;
      for (const e of rec.effects ?? []) {
        if (e.dataId !== stateId) continue;
        if (e.code === 21)
          refs.push({ sourceType: inflictType, sourceId: rec.id, sourceName: rec.name, detail: `${kind} inflicts this state (${Math.round(e.value1 * 100)}% chance)` });
        else if (e.code === 22)
          refs.push({ sourceType: removeType, sourceId: rec.id, sourceName: rec.name, detail: `${kind} removes this state (${Math.round(e.value1 * 100)}% chance)` });
      }
    }
  };
  scanUsable(skills, "skill_inflict", "skill_remove", "Skill");
  scanUsable(items, "item_inflict", "item_remove", "Item");

  // Trait sources (codes 13 = state rate, 14 = state resist) across data files.
  const scanTraits = (
    data: Array<{ id: number; name: string; traits?: Array<{ code: number; dataId: number; value: number }> } | null>,
    file: string,
  ) => {
    for (const rec of data) {
      if (!rec) continue;
      for (const t of rec.traits ?? []) {
        if (t.dataId !== stateId) continue;
        if (t.code === 13)
          refs.push({ sourceType: "trait_rate", sourceId: rec.id, sourceName: rec.name, detail: `${file}: state infliction rate ×${Math.round(t.value * 100)}%` });
        else if (t.code === 14)
          refs.push({ sourceType: "trait_resist", sourceId: rec.id, sourceName: rec.name, detail: `${file}: immune to this state` });
      }
    }
  };
  scanTraits(actors, "Actor");
  scanTraits(classes, "Class");
  scanTraits(armors, "Armor");
  scanTraits(weapons, "Weapon");
  scanTraits(enemies, "Enemy");

  // Enemy action conditions — conditionType 4 targets a state.
  for (const e of enemies) {
    if (!e) continue;
    for (const a of e.actions ?? []) {
      if (a.conditionType === 4 && a.conditionParam1 === stateId) {
        refs.push({ sourceType: "enemy_condition", sourceId: e.id, sourceName: e.name, detail: `Enemy uses skill #${a.skillId} when target has this state` });
      }
    }
  }

  // Self-scan: other states referencing this one via codes 13/14 (no extra I/O).
  for (const s of statesRaw) {
    if (!s || s.id === stateId) continue;
    for (const t of (s.traits ?? []) as Array<{ code: number; dataId: number; value: number }>) {
      if (t.dataId !== stateId) continue;
      if (t.code === 13)
        refs.push({ sourceType: "state_trait_rate", sourceId: s.id, sourceName: s.name, detail: `State "${s.name}" modifies this state's infliction rate ×${Math.round(t.value * 100)}%` });
      else if (t.code === 14)
        refs.push({ sourceType: "state_trait_resist", sourceId: s.id, sourceName: s.name, detail: `State "${s.name}" grants immunity to this state` });
    }
  }

  return refs;
}

function passesFilters(state: StateRecord, params: GetStateParams): boolean {
  if (params.restriction !== undefined && state.restriction !== params.restriction)
    return false;
  return true;
}

export function getState(params: GetStateParams) {
  const states = readJson("data/States.json") as (RpgState | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const statesForTraits = params.resolve_traits ? states : undefined;
  const skillsData = params.resolve_traits
    ? (readJson("data/Skills.json") as (RpgSkill | null)[])
    : undefined;

  const { matches, matchWarning } = resolveQuery(states, params, "state");
  const filtered = matches.filter((m) =>
    passesFilters(m.record as StateRecord, params),
  );

  const results = filtered.map((m) => {
    const state = m.record as StateRecord;
    const isKnockout = state.id === 1;

    const result: Record<string, unknown> = {
      id: state.id,
      name: state.name,
      iconIndex: state.iconIndex,
      iconGrid: {
        row: Math.floor(state.iconIndex / ICONS_PER_ROW),
        col: state.iconIndex % ICONS_PER_ROW,
      },
      note: state.note,
      isKnockout,
      restriction: state.restriction,
      restrictionLabel: RESTRICTION_LABELS[state.restriction] ?? `restriction #${state.restriction}`,
      priority: state.priority,
      motion: state.motion,
      motionLabel: MOTION_LABELS[state.motion] ?? `motion #${state.motion}`,
      overlay: state.overlay,
      overlayLabel: OVERLAY_LABELS[state.overlay] ?? `overlay #${state.overlay}`,
      svNote: "Only visible in Side View battle mode.",
      removal: buildRemoval(state),
      messages: buildMessages(state),
      traits: resolveTraits(
        state.traits,
        !!params.resolve_traits,
        system,
        statesForTraits,
        skillsData,
      ),
    };

    if (isKnockout) {
      result.knockoutNote =
        "State #1 (Knockout/Death) is engine-controlled: it is added automatically " +
        "when HP reaches 0 and removed on revival. Its removal fields are managed by " +
        "the engine, so pattern detection is skipped.";
    }

    // flag_patterns is skipped entirely for Knockout (id 1).
    if (params.flag_patterns && !isKnockout) {
      const flags = buildPatternFlags(state);
      if (flags.length > 0) result.patternFlags = flags;
    }

    if (params.search_usages) {
      result.usageRefs = searchStateUsages(state.id, states);
    }

    return result;
  });

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
