/**
 * familyHives — the doors between The Arborium and the family Hives.
 *
 * The Arborium teaches a handful of starter trees; each belongs to a botanical
 * family that already has a Hive. This module derives that kinship from the
 * existing registries (no new taxonomy) so both rooms can point at each other.
 */
import { ROUTES } from "@/lib/routes";
import { getHiveForSpecies, type HiveInfo } from "@/utils/hiveUtils";
import { STARTER_SPECIES, type SpeciesSeed } from "./starterSpecies";

/** Marks an arrival from the Arborium. Only this literal is ever honoured. */
export const ARBORIUM_ORIGIN = "arborium";
/** Anchor of the family section inside the Arborium. */
export const ARBORIUM_FAMILIES_ANCHOR = "families";

export interface ArboriumFamilyHive {
  hive: HiveInfo;
  /** Arborium starter trees that belong to this family. */
  starters: SpeciesSeed[];
}

/** Every Hive that has at least one Arborium starter tree, in starter order. */
export function getArboriumFamilyHives(): ArboriumFamilyHive[] {
  const bySlug = new Map<string, ArboriumFamilyHive>();
  for (const starter of STARTER_SPECIES) {
    const hive = getHiveForSpecies(starter.common);
    if (!hive) continue;
    const entry = bySlug.get(hive.slug);
    if (entry) entry.starters.push(starter);
    else bySlug.set(hive.slug, { hive, starters: [starter] });
  }
  return [...bySlug.values()];
}

/** Arborium starter trees that belong to the given Hive (empty when none yet). */
export function getArboriumStartersForHive(hiveSlug: string): SpeciesSeed[] {
  return getArboriumFamilyHives().find((f) => f.hive.slug === hiveSlug)?.starters ?? [];
}

/** Arborium → Hive, remembering where the visitor came from. */
export function hivePathFromArborium(hiveSlug: string): string {
  return `${ROUTES.HIVE(hiveSlug)}?from=${ARBORIUM_ORIGIN}`;
}

/** Hive → Arborium, landing on the family section. */
export const ARBORIUM_FAMILIES_PATH = `${ROUTES.ARBORIUM}#${ARBORIUM_FAMILIES_ANCHOR}`;

/** True only for the one origin we recognise — never trust the value as a path. */
export function cameFromArborium(params: URLSearchParams): boolean {
  return params.get("from") === ARBORIUM_ORIGIN;
}

/** "Oak", "Oak & Beech", "Oak, Beech & Lime" */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}
