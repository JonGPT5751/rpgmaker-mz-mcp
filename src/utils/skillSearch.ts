import type { RpgActor, RpgClass, RpgEnemy } from "../types.js";

export interface SkillUserRef {
  sourceType: "class_learning" | "actor_trait" | "class_trait" | "enemy_action";
  sourceId: number;
  sourceName: string;
  learnedAtLevel?: number;
  actionRating?: number;
  conditionLabel?: string;
  context: string;
}

/**
 * Finds everything that can use a given skill, across four sources:
 * class learnings, actor traits (code 43), class traits (code 43), and
 * enemy actions.
 */
export function searchSkillUsers(
  skillId: number,
  actorsData: (RpgActor | null)[],
  classesData: (RpgClass | null)[],
  enemiesData: (RpgEnemy | null)[],
): SkillUserRef[] {
  const refs: SkillUserRef[] = [];

  for (const cls of classesData) {
    if (!cls) continue;
    for (const l of cls.learnings ?? []) {
      if (l.skillId === skillId) {
        refs.push({
          sourceType: "class_learning",
          sourceId: cls.id,
          sourceName: cls.name,
          learnedAtLevel: l.level,
          context: `Learned by class "${cls.name}" at level ${l.level}`,
        });
      }
    }
    if (cls.traits?.some((t) => t.code === 43 && t.dataId === skillId)) {
      refs.push({
        sourceType: "class_trait",
        sourceId: cls.id,
        sourceName: cls.name,
        context: `Granted as a class trait by "${cls.name}"`,
      });
    }
  }

  for (const actor of actorsData) {
    if (!actor) continue;
    if (actor.traits?.some((t) => t.code === 43 && t.dataId === skillId)) {
      refs.push({
        sourceType: "actor_trait",
        sourceId: actor.id,
        sourceName: actor.name,
        context: `Granted as an actor trait to "${actor.name}"`,
      });
    }
  }

  for (const enemy of enemiesData) {
    if (!enemy) continue;
    for (const a of (enemy as unknown as { actions?: Array<{ skillId: number; rating: number }> }).actions ?? []) {
      if (a.skillId === skillId) {
        refs.push({
          sourceType: "enemy_action",
          sourceId: enemy.id,
          sourceName: enemy.name,
          actionRating: a.rating,
          context: `Used by enemy "${enemy.name}" (rating ${a.rating})`,
        });
      }
    }
  }

  return refs;
}
