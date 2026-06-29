import { readJson, zeroPad } from "./fileHandler.js";
import type { ShopRef, RpgMapInfo, RpgMap } from "../types.js";

/**
 * Scans all map files for Shop Processing entries (event command code 605)
 * referencing a given item. itemKind: 1=item, 2=weapon, 3=armor.
 */
export function searchShopsForItem(
  itemId: number,
  itemKind: 1 | 2 | 3,
): ShopRef[] {
  const refs: ShopRef[] = [];
  const mapInfos = readJson("data/MapInfos.json") as (RpgMapInfo | null)[];

  for (const mapInfo of mapInfos) {
    if (!mapInfo) continue;
    let mapData: RpgMap;
    try {
      mapData = readJson(`data/Map${zeroPad(mapInfo.id, 3)}.json`) as RpgMap;
    } catch {
      continue; // map file may not exist for every MapInfos entry
    }

    for (const event of mapData.events ?? []) {
      if (!event) continue;
      for (let pageIdx = 0; pageIdx < event.pages.length; pageIdx++) {
        const page = event.pages[pageIdx];
        for (let cmdIdx = 0; cmdIdx < page.list.length; cmdIdx++) {
          const cmd = page.list[cmdIdx];
          // code 605 = individual shop item within a Shop Processing command
          if (cmd.code === 605) {
            const [kind, dataId, priceType, price] = cmd.parameters as number[];
            if (kind === itemKind && dataId === itemId) {
              refs.push({
                mapId: mapInfo.id,
                mapName: mapInfo.name,
                eventId: event.id,
                eventName: event.name,
                page: pageIdx,
                commandIndex: cmdIdx,
                price: priceType === 0 ? null : price,
              });
            }
          }
        }
      }
    }
  }
  return refs;
}
