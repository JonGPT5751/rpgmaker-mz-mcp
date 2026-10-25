import { readJson } from "../utils/fileHandler.js";
import { DEFAULT_BASIC_TERMS, DEFAULT_PARAMS_TERMS } from "../utils/constants.js";
import type { RpgSystem } from "../types.js";

export interface GetSystemParams {
  include_registries?: boolean;
  include_named_switches?: boolean;
  include_named_variables?: boolean;
  include_all_switches?: boolean;
  include_all_variables?: boolean;
  include_terms?: boolean;
  include_audio?: boolean;
  include_plugins?: boolean;
}

interface AudioEntry {
  name: string;
  volume: number;
  pitch: number;
  pan: number;
}

const BATTLE_SYSTEM_LABELS: Record<number, "front_view" | "side_view" | "battle_test_ERROR"> = {
  0: "front_view",
  1: "side_view",
  2: "battle_test_ERROR",
};

function buildTermsSummary(system: RpgSystem) {
  const terms = (system.terms ?? {}) as {
    basic?: string[];
    params?: string[];
    commands?: string[];
    messages?: Record<string, string>;
  };
  const basic = terms.basic ?? [];
  const paramsArr = terms.params ?? [];

  // basic: [level, levelA, hp, hpA, mp, mpA, tp, tpA, ...] — MZ ordering.
  // Common indices: 2=HP, 4=MP, 6=TP, ... Use safe fallbacks.
  const summary = {
    hp: basic[2] ?? "HP",
    mp: basic[4] ?? "MP",
    tp: basic[6] ?? "TP",
    exp: basic[8] ?? "EXP",
    lv: basic[0] ?? "LV",
    statNames: {
      maxHp: paramsArr[0] ?? "Max HP",
      maxMp: paramsArr[1] ?? "Max MP",
      atk: paramsArr[2] ?? "Attack",
      def: paramsArr[3] ?? "Defense",
      matk: paramsArr[4] ?? "M.Attack",
      mdef: paramsArr[5] ?? "M.Defense",
      agi: paramsArr[6] ?? "Agility",
      luk: paramsArr[7] ?? "Luck",
    },
    hasCustomTerms: false,
  };

  // hasCustomTerms: any param term differs from MZ defaults, or any basic term
  // present differs from its default counterpart.
  const paramsDiffer = DEFAULT_PARAMS_TERMS.some(
    (def, i) => paramsArr[i] !== undefined && paramsArr[i] !== def,
  );
  const basicDiffer = DEFAULT_BASIC_TERMS.some(
    (def, i) => basic[i] !== undefined && basic[i] !== def,
  );
  summary.hasCustomTerms = paramsDiffer || basicDiffer;

  return summary;
}

export function getSystem(params: GetSystemParams = {}) {
  const system = readJson("data/System.json") as RpgSystem;
  const plugins = system.plugins ?? [];
  const activePlugins = plugins.filter((p) => p.status === true);

  const battleSystem = (system.battleSystem as number) ?? 0;
  const battleSystemLabel = BATTLE_SYSTEM_LABELS[battleSystem] ?? "front_view";
  const battleSystemNote =
    battleSystem === 2
      ? "ERROR: battleSystem is 2, a transient value the editor sets during a " +
        "battle test. If this was saved to System.json it will persist and cause " +
        "incorrect behaviour — reset it to 0 (front view) or 1 (side view) in the editor."
      : battleSystem === 1
        ? "Side View: battlers are shown on-screen with visible sprites."
        : "Front View: enemy sprites only; the party is not shown on the battle screen.";

  const wt = (system.windowTone as number[]) ?? [0, 0, 0, 0];

  const itemCats = (system.itemCategories as boolean[]) ?? [];
  const menuCmds = (system.menuCommands as boolean[]) ?? [];

  const result: Record<string, unknown> = {
    gameTitle: system.gameTitle ?? "",
    versionId: system.versionId ?? 0,
    locale: system.locale ?? "",
    currencyUnit: system.currencyUnit ?? "",
    editMapId: system.editMapId ?? 0,
    editMapIdNote:
      "Editor metadata only — no gameplay effect. Indicates the map the developer " +
      "last had open in the editor.",
    battleSystem,
    battleSystemLabel,
    battleSystemNote,
    startPosition: {
      mapId: (system.startMapId as number) ?? 0,
      x: (system.startX as number) ?? 0,
      y: (system.startY as number) ?? 0,
    },
    options: {
      autosave: !!system.optAutosave,
      displayTp: !!system.optDisplayTp,
      drawTitle: !!system.optDrawTitle,
      extraExp: !!system.optExtraExp,
      floorDeath: !!system.optFloorDeath,
      followers: !!system.optFollowers,
      slipDeath: !!system.optSlipDeath,
      transparent: !!system.optTransparent,
    },
    menu: {
      commands: {
        items: !!menuCmds[0],
        skills: !!menuCmds[1],
        equip: !!menuCmds[2],
        status: !!menuCmds[3],
        formation: !!menuCmds[4],
        save: !!menuCmds[5],
      },
      itemCategories: {
        items: !!itemCats[0],
        weapons: !!itemCats[1],
        armors: !!itemCats[2],
        keyItems: !!itemCats[3],
      },
      magicSkillTypeIds: (system.magicSkills as number[]) ?? [],
    },
    windowTone: {
      red: wt[0] ?? 0,
      green: wt[1] ?? 0,
      blue: wt[2] ?? 0,
      grey: wt[3] ?? 0,
      note:
        "Window tone components range from -255 to +255 (not 0–255). The fourth " +
        "component is a greyscale/desaturation value, NOT alpha.",
    },
    termsSummary: buildTermsSummary(system),
    registrySizes: {
      elements: (system.elements ?? []).length,
      skillTypes: (system.skillTypes ?? []).length,
      weaponTypes: (system.weaponTypes ?? []).length,
      armorTypes: (system.armorTypes ?? []).length,
      equipTypes: (system.equipTypes ?? []).length,
      switches: (system.switches ?? []).length,
      variables: (system.variables ?? []).length,
    },
    pluginCount: activePlugins.length,
    pluginNames: activePlugins.map((p) => p.name),
  };

  // ── Conditional content ──
  if (params.include_registries) {
    result.registries = {
      elements: system.elements ?? [],
      skillTypes: system.skillTypes ?? [],
      weaponTypes: system.weaponTypes ?? [],
      armorTypes: system.armorTypes ?? [],
      equipTypes: system.equipTypes ?? [],
    };
  }

  if (params.include_named_switches) {
    const switches = system.switches ?? [];
    result.namedSwitches = switches
      .map((name, id) => ({ id, name }))
      .filter((e) => e.id > 0 && e.name !== "");
    result.switchCount = Math.max(0, switches.length - 1);
  }
  if (params.include_named_variables) {
    const variables = system.variables ?? [];
    result.namedVariables = variables
      .map((name, id) => ({ id, name }))
      .filter((e) => e.id > 0 && e.name !== "");
    result.variableCount = Math.max(0, variables.length - 1);
  }
  if (params.include_all_switches) {
    result.allSwitches = system.switches ?? [];
  }
  if (params.include_all_variables) {
    result.allVariables = system.variables ?? [];
  }

  if (params.include_terms) {
    const terms = (system.terms ?? {}) as Record<string, unknown>;
    result.terms = {
      basic: terms.basic ?? [],
      params: terms.params ?? [],
      commands: terms.commands ?? [],
      messages: terms.messages ?? {},
    };
  }

  if (params.include_audio) {
    const audio = (k: string): AudioEntry =>
      (system[k] as AudioEntry) ?? { name: "", volume: 0, pitch: 100, pan: 0 };
    result.audio = {
      titleBgm: audio("titleBgm"),
      battleBgm: audio("battleBgm"),
      victoryMe: audio("victoryMe"),
      defeatMe: audio("defeatMe"),
      gameoverMe: audio("gameoverMe"),
      sounds: (system.sounds as AudioEntry[]) ?? [],
    };
  }

  if (params.include_plugins) {
    result.plugins = plugins.map((p) => ({
      name: p.name,
      status: !!p.status,
      description: p.description ?? "",
    }));
    if (system.plugins === undefined) {
      result.pluginsNote =
        "System.json has no plugins[] array. In RPG Maker MZ the active plugin " +
        "list lives in js/plugins.js, not System.json — this tool cannot see it. " +
        "pluginCount/pluginNames reflect System.json only and may be empty even " +
        "when plugins are installed.";
    }
  }

  return result;
}
