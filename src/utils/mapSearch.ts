import { readJson, zeroPad } from "./fileHandler.js";
import type { MapRef, RpgActor, RpgMapInfo, RpgMap } from "../types.js";

/**
 * Scans all map event command lists for references to a given actor:
 * face graphics, dialogue mentions, actor-targeting commands, and script calls.
 */
export function searchMapsForActor(actor: RpgActor): MapRef[] {
  const refs: MapRef[] = [];
  const mapInfos = readJson("data/MapInfos.json") as (RpgMapInfo | null)[];

  for (const mapInfo of mapInfos) {
    if (!mapInfo) continue;
    let mapData: RpgMap;
    try {
      mapData = readJson(`data/Map${zeroPad(mapInfo.id, 3)}.json`) as RpgMap;
    } catch {
      continue;
    }

    for (const event of mapData.events ?? []) {
      if (!event) continue;
      for (let pageIdx = 0; pageIdx < event.pages.length; pageIdx++) {
        const page = event.pages[pageIdx];
        for (let cmdIdx = 0; cmdIdx < page.list.length; cmdIdx++) {
          const cmd = page.list[cmdIdx];
          let match = false;
          let context = "";

          switch (cmd.code) {
            case 101: // Show Text (message header — contains face name)
              if (cmd.parameters[0] === actor.faceName) {
                match = true;
                context = "Show Text — actor face graphic used";
              }
              break;
            case 401: // Show Text (body line — search for name in dialogue)
              if (String(cmd.parameters[0]).includes(actor.name)) {
                match = true;
                context = `Show Text — actor name in dialogue: "${String(
                  cmd.parameters[0],
                ).slice(0, 40)}…"`;
              }
              break;
            case 303: // Change Actor Name
            case 304: // Change Actor Nickname
            case 311: // Change HP
            case 312: // Change MP
            case 315: // Change EXP
            case 316: // Change Level
            case 319: // Change Equipment
            case 322: // Change Actor Graphic
              if (cmd.parameters[0] === actor.id) {
                match = true;
                context = `Event command code ${cmd.code} targets this actor`;
              }
              break;
            case 355: // Script call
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
              mapId: mapInfo.id,
              mapName: mapInfo.name,
              eventId: event.id,
              eventName: event.name,
              page: pageIdx,
              commandIndex: cmdIdx,
              commandCode: cmd.code,
              context,
            });
          }
        }
      }
    }
  }
  return refs;
}
