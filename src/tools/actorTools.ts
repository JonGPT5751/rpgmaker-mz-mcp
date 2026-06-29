import { readJson } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import { resolveTraits } from "../utils/traitResolver.js";
import { searchMapsForActor } from "../utils/mapSearch.js";
import type {
  RpgActor,
  RpgClass,
  RpgArmor,
  RpgWeapon,
  RpgSystem,
  RpgState,
  RpgSkill,
  RpgCommonEvent,
} from "../types.js";

export interface GetActorParams {
  name?: string;
  id?: number;
  all?: boolean;
  resolve_class?: boolean;
  resolve_equips?: boolean;
  resolve_traits?: boolean;
  search_maps?: boolean;
  search_events?: boolean;
}

function buildSprites(actor: RpgActor) {
  return {
    overworld: { file: actor.characterName, index: actor.characterIndex },
    face: { file: actor.faceName, index: actor.faceIndex },
    battler: { file: actor.battlerName },
  };
}

function buildClassBlock(
  actor: RpgActor,
  params: GetActorParams,
  classes: (RpgClass | null)[] | undefined,
  skillsData: (RpgSkill | null)[] | undefined,
) {
  const block: Record<string, unknown> = { id: actor.classId };
  if (params.resolve_class && classes) {
    const cls = classes[actor.classId];
    if (cls) {
      block.name = cls.name;
      block.learnings = [...cls.learnings]
        .sort((a, b) => a.level - b.level || a.skillId - b.skillId)
        .map((l) => {
          const out: {
            level: number;
            skillId: number;
            note: string;
            skillName?: string;
          } = { level: l.level, skillId: l.skillId, note: l.note ?? "" };
          if (skillsData) {
            out.skillName = skillsData[l.skillId]?.name ?? `Skill #${l.skillId}`;
          }
          return out;
        });
      // paramCurve keyed by paramId
      const paramCurve: Record<number, number[]> = {};
      cls.params.forEach((arr, paramId) => {
        paramCurve[paramId] = arr;
      });
      block.paramCurve = paramCurve;
    }
  }
  return block;
}

function buildEquips(
  actor: RpgActor,
  params: GetActorParams,
  system: RpgSystem,
  weapons: (RpgWeapon | null)[] | undefined,
  armors: (RpgArmor | null)[] | undefined,
  statesData: (RpgState | null)[] | undefined,
  skillsData: (RpgSkill | null)[] | undefined,
) {
  // Drive the loop from the actor's equips length, never a hardcoded 5.
  return actor.equips.map((itemId, slotIndex) => {
    const slotTypeId = slotIndex + 1; // index 0 -> equipTypes[1]
    const isWeaponSlot = slotTypeId === 1;
    const slotName = system.equipTypes[slotTypeId] ?? `Slot #${slotTypeId}`;
    const isEmpty = itemId === 0;

    const entry: Record<string, unknown> = {
      slotIndex,
      slotTypeId,
      slotName,
      itemId,
      isEmpty,
    };

    if (!isEmpty && params.resolve_equips) {
      const source = isWeaponSlot ? weapons : armors;
      const item = source?.[itemId];
      if (item) {
        entry.name = item.name;
        entry.itemType = isWeaponSlot ? "weapon" : "armor";
        entry.params = item.params;
        entry.traits = resolveTraits(
          item.traits,
          !!params.resolve_traits,
          system,
          statesData,
          skillsData,
        );
      }
    }
    return entry;
  });
}

function searchCommonEvents(actor: RpgActor) {
  let commonEvents: (RpgCommonEvent | null)[];
  try {
    commonEvents = readJson("data/CommonEvents.json") as (RpgCommonEvent | null)[];
  } catch {
    return [];
  }
  const refs: Array<{
    eventId: number;
    eventName: string;
    commandIndex: number;
    commandCode: number;
    context: string;
  }> = [];

  for (const ev of commonEvents) {
    if (!ev) continue;
    for (let cmdIdx = 0; cmdIdx < (ev.list ?? []).length; cmdIdx++) {
      const cmd = ev.list[cmdIdx];
      let match = false;
      let context = "";
      switch (cmd.code) {
        case 401: // Show Text body
          if (String(cmd.parameters[0]).includes(actor.name)) {
            match = true;
            context = `Show Text — actor name in dialogue`;
          }
          break;
        case 303:
        case 304:
        case 311:
        case 312:
        case 315:
        case 316:
        case 319:
        case 322:
          if (cmd.parameters[0] === actor.id) {
            match = true;
            context = `Event command code ${cmd.code} targets this actor`;
          }
          break;
        case 355: // Script
          if (
            String(cmd.parameters[0]).includes(actor.name) ||
            String(cmd.parameters[0]).includes(`actor(${actor.id})`)
          ) {
            match = true;
            context = "Script call references actor";
          }
          break;
      }
      if (match) {
        refs.push({
          eventId: ev.id,
          eventName: ev.name,
          commandIndex: cmdIdx,
          commandCode: cmd.code,
          context,
        });
      }
    }
  }
  return refs;
}

function formatOne(
  actor: RpgActor,
  params: GetActorParams,
  system: RpgSystem,
  classes: (RpgClass | null)[] | undefined,
  weapons: (RpgWeapon | null)[] | undefined,
  armors: (RpgArmor | null)[] | undefined,
  statesData: (RpgState | null)[] | undefined,
  skillsData: (RpgSkill | null)[] | undefined,
) {
  const result: Record<string, unknown> = {
    id: actor.id,
    name: actor.name,
    nickname: actor.nickname,
    profile: actor.profile,
    note: actor.note,
    levels: { initial: actor.initialLevel, max: actor.maxLevel },
    sprites: buildSprites(actor),
    class: buildClassBlock(actor, params, classes, skillsData),
    equips: buildEquips(
      actor,
      params,
      system,
      weapons,
      armors,
      statesData,
      skillsData,
    ),
    traits: resolveTraits(
      actor.traits,
      !!params.resolve_traits,
      system,
      statesData,
      skillsData,
    ),
  };

  // Plugin slot-override detection.
  if (/<equip slot/i.test(actor.note)) {
    result.equip_slots_overridden = true;
  }

  if (params.search_maps) {
    result.mapRefs = searchMapsForActor(actor);
  }
  if (params.search_events) {
    result.eventRefs = searchCommonEvents(actor);
  }

  return result;
}

export function getActor(params: GetActorParams) {
  const actors = readJson("data/Actors.json") as (RpgActor | null)[];
  const system = readJson("data/System.json") as RpgSystem;

  const classes = params.resolve_class
    ? (readJson("data/Classes.json") as (RpgClass | null)[])
    : undefined;
  const weapons = params.resolve_equips
    ? (readJson("data/Weapons.json") as (RpgWeapon | null)[])
    : undefined;
  const armors = params.resolve_equips
    ? (readJson("data/Armors.json") as (RpgArmor | null)[])
    : undefined;
  const statesData = params.resolve_traits
    ? (readJson("data/States.json") as (RpgState | null)[])
    : undefined;
  const skillsData =
    params.resolve_traits || params.resolve_class
      ? (readJson("data/Skills.json") as (RpgSkill | null)[])
      : undefined;

  const { matches, matchWarning } = resolveQuery(actors, params, "actor");

  const results = matches.map((m) =>
    formatOne(
      m.record,
      params,
      system,
      classes,
      weapons,
      armors,
      statesData,
      skillsData,
    ),
  );

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
