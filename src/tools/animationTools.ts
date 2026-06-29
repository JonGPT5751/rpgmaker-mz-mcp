import { readJson, fileExists } from "../utils/fileHandler.js";
import { resolveQuery } from "../utils/queryHelper.js";
import type { RpgAnimation } from "../types.js";

export interface GetAnimationParams {
  name?: string;
  id?: number;
  all?: boolean;
  include_frames?: boolean;
  verify_assets?: boolean;
  search_usages?: boolean;
}

const NAME_SUFFIXES = [":GIF", ":WEBM", ":LOOP"];

const FLASH_SCOPE_LABELS: Record<number, string> = {
  0: "none",
  1: "target",
  2: "screen",
  3: "hide target",
};

const MV_POSITION_LABELS: Record<number, "above head" | "centre" | "at feet" | "screen"> = {
  0: "above head",
  1: "centre",
  2: "at feet",
  3: "screen",
};

function flashDurationMs(duration: number): number {
  // flashDuration is in 1/15-second units.
  return Math.round((duration / 15) * 1000);
}

function toHex(color: number[]): string {
  const [r = 0, g = 0, b = 0] = color;
  const h = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

function detectNameSuffixFlags(name: string): string[] {
  const upper = name.toUpperCase();
  return NAME_SUFFIXES.filter((s) => upper.includes(s));
}

function isEffekseer(anim: RpgAnimation): boolean {
  return typeof anim.effectName === "string" && anim.effectName.length > 0;
}

function buildFlashTimings(anim: RpgAnimation, effekseer: boolean) {
  // Effekseer records store flash data in `flashTimings` ({frame,duration,color}).
  // MV-compatible records store it in `timings` ({frame,flashScope,flashColor,flashDuration}).
  const out: Array<Record<string, unknown>> = [];
  if (effekseer) {
    for (const t of anim.flashTimings ?? []) {
      const scope = t.scope ?? 1;
      out.push({
        frame: t.frame,
        flashScope: scope,
        flashScopeLabel: FLASH_SCOPE_LABELS[scope] ?? `scope #${scope}`,
        flashColor: t.color,
        flashColorHex: toHex(t.color ?? []),
        flashDuration: t.duration,
        flashDurationMs: flashDurationMs(t.duration),
      });
    }
  } else {
    for (const t of anim.timings ?? []) {
      const scope = t.flashScope ?? 0;
      const color = t.flashColor ?? [0, 0, 0, 0];
      const dur = t.flashDuration ?? 0;
      // skip pure-sound timings with no flash
      if (scope === 0 && dur === 0) continue;
      out.push({
        frame: t.frame,
        flashScope: scope,
        flashScopeLabel: FLASH_SCOPE_LABELS[scope] ?? `scope #${scope}`,
        flashColor: color,
        flashColorHex: toHex(color),
        flashDuration: dur,
        flashDurationMs: flashDurationMs(dur),
      });
    }
  }
  return out;
}

function buildSoundTimings(
  anim: RpgAnimation,
  effekseer: boolean,
  verifyAssets: boolean,
) {
  const out: Array<Record<string, unknown>> = [];
  const push = (
    frame: number,
    se: { name: string; volume: number; pitch: number; pan: number },
  ) => {
    const entry: Record<string, unknown> = {
      frame,
      se: { name: se.name, volume: se.volume, pitch: se.pitch, pan: se.pan },
    };
    if (verifyAssets) {
      (entry.se as Record<string, unknown>).assetExists = se.name
        ? fileExists(`audio/se/${se.name}.ogg`)
        : false;
    }
    out.push(entry);
  };

  if (effekseer) {
    for (const t of anim.soundTimings ?? []) {
      if (t.se) push(t.frame, t.se);
    }
  } else {
    for (const t of anim.timings ?? []) {
      if (t.se && t.se.name) push(t.frame, t.se);
    }
  }
  return out;
}

function buildEffekseerBlock(anim: RpgAnimation, verifyAssets: boolean) {
  const effectName = anim.effectName ?? "";
  const effectPath = `effects/${effectName}.efkefc`;
  const block: Record<string, unknown> = {
    effectName,
    effectPath,
    scale: anim.scale ?? 100,
    speed: anim.speed ?? 100,
    offset: { x: anim.offsetX ?? 0, y: anim.offsetY ?? 0 },
    rotation: anim.rotation ?? { x: 0, y: 0, z: 0 },
  };
  if (verifyAssets) block.assetExists = fileExists(effectPath);
  return block;
}

function buildMvBlock(
  anim: RpgAnimation,
  includeFrames: boolean,
  verifyAssets: boolean,
) {
  const position = anim.position ?? 1;
  const images: Array<Record<string, unknown>> = [];
  const addImage = (file: string | undefined, hue: number | undefined) => {
    if (!file) return;
    const path = `img/animations/${file}.png`;
    const img: Record<string, unknown> = { file, path, hue: hue ?? 0 };
    if (verifyAssets) img.assetExists = fileExists(path);
    images.push(img);
  };
  addImage(anim.animation1Name, anim.animation1Hue);
  addImage(anim.animation2Name, anim.animation2Hue);

  const block: Record<string, unknown> = {
    position,
    positionLabel: MV_POSITION_LABELS[position] ?? "screen",
    images,
    frameMax: anim.frameMax ?? (anim.frames ? anim.frames.length : 0),
  };
  if (includeFrames) block.frames = anim.frames ?? [];
  return block;
}

function searchUsages(animId: number) {
  const refs: Array<{
    sourceFile: string;
    sourceId: number;
    sourceName: string;
    context: string;
  }> = [];

  const scan = (file: string) => {
    let data: Array<{ id: number; name: string; animationId?: number } | null>;
    try {
      data = readJson(`data/${file}`) as typeof data;
    } catch {
      return;
    }
    for (const rec of data) {
      if (!rec) continue;
      if (rec.animationId === animId) {
        refs.push({
          sourceFile: file,
          sourceId: rec.id,
          sourceName: rec.name,
          context: `animationId references this animation`,
        });
      }
    }
  };

  scan("Skills.json");
  scan("Items.json");
  scan("Weapons.json");
  return refs;
}

function formatOne(anim: RpgAnimation, params: GetAnimationParams) {
  const effekseer = isEffekseer(anim);
  const displayType = anim.displayType ?? 0;

  const result: Record<string, unknown> = {
    id: anim.id,
    name: anim.name,
    displayType,
    displayTypeLabel: displayType === 0 ? "per battler" : "whole screen",
    animationType: effekseer ? "effekseer" : "mv_compatible",
    nameSuffixFlags: detectNameSuffixFlags(anim.name),
    flashTimings: buildFlashTimings(anim, effekseer),
    soundTimings: buildSoundTimings(anim, effekseer, !!params.verify_assets),
  };

  if (effekseer) {
    result.effekseer = buildEffekseerBlock(anim, !!params.verify_assets);
  } else {
    result.mv = buildMvBlock(
      anim,
      !!params.include_frames,
      !!params.verify_assets,
    );
  }

  if (params.search_usages) {
    result.usageRefs = searchUsages(anim.id);
  }

  return result;
}

export function getAnimation(params: GetAnimationParams) {
  const animations = readJson("data/Animations.json") as (RpgAnimation | null)[];
  const { matches, matchWarning } = resolveQuery(
    animations,
    params,
    "animation",
  );

  const results = matches.map((m) => formatOne(m.record, params));

  if (matchWarning && results[0]) {
    (results[0] as Record<string, unknown>).matchWarning = matchWarning;
  }

  return results.length === 1 ? results[0] : results;
}
