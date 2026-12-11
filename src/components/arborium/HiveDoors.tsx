/**
 * HiveDoors — the Hive's side of the Arborium ↔ Hive doorway.
 *
 *   HiveWayBack       — breadcrumb; leads back to the Arborium when the
 *                       visitor arrived from there, otherwise to the Hives.
 *   HiveArboriumDoors — two quiet cards: into the Arborium, and back to the Tree.
 */
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ROUTES } from "@/lib/routes";
import type { HiveInfo } from "@/utils/hiveUtils";
import {
  ARBORIUM_FAMILIES_PATH,
  getArboriumStartersForHive,
  joinNames,
} from "./familyHives";

/** The app keeps scroll position between pages; a doorway should open at the top. */
export const arriveAtTop = () => window.scrollTo(0, 0);

export function HiveWayBack({ hive, fromArborium }: { hive: HiveInfo; fromArborium: boolean }) {
  // The Arborium door sits low in its room — begin this Hive at its crown.
  useEffect(() => {
    if (fromArborium) arriveAtTop();
  }, [fromArborium, hive.slug]);

  return (
    <nav aria-label="Way back" className="flex items-center flex-wrap gap-x-2 gap-y-1 mb-6 text-sm font-serif text-muted-foreground">
      {fromArborium ? (
        <Link to={ARBORIUM_FAMILIES_PATH} className="py-2 hover:text-primary transition-colors">
          ← The Arborium
        </Link>
      ) : (
        <Link to={ROUTES.HIVES} className="py-2 hover:text-primary transition-colors">
          Species Hives
        </Link>
      )}
      <span aria-hidden>/</span>
      <span className="text-foreground">{hive.displayName}</span>
    </nav>
  );
}

export function HiveArboriumDoors({ hive }: { hive: HiveInfo }) {
  const starters = getArboriumStartersForHive(hive.slug).map((s) => s.common);
  return (
    <>
      <Link to={ARBORIUM_FAMILIES_PATH} className="loop-card font-serif text-left">
        <span className="text-primary flex items-center gap-1.5">🌿 The Arborium</span>
        <p className="text-[10px] text-muted-foreground/50 mt-0.5">
          {starters.length > 0
            ? `Learn to recognise ${joinNames(starters)}`
            : "Learn to read the forest"}
        </p>
      </Link>
      <Link to={ROUTES.HOME} onClick={arriveAtTop} className="loop-card font-serif text-left">
        <span className="text-primary flex items-center gap-1.5">🌳 Return to the Tree</span>
        <p className="text-[10px] text-muted-foreground/50 mt-0.5">Back to the trunk of S33D</p>
      </Link>
    </>
  );
}
