import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TreeFamiliesStrip from "@/components/arborium/TreeFamiliesStrip";
import { HiveArboriumDoors, HiveWayBack } from "@/components/arborium/HiveDoors";
import { cameFromArborium, getArboriumFamilyHives } from "@/components/arborium/familyHives";
import { STARTER_SPECIES } from "@/components/arborium/starterSpecies";
import { getHiveBySlug } from "@/utils/hiveUtils";

const href = (name: RegExp | string) => screen.getByRole("link", { name }).getAttribute("href");

describe("Arborium ↔ Hive doors", () => {
  it("gives every Arborium starter tree a family Hive that exists", () => {
    const homed = getArboriumFamilyHives().flatMap((f) => f.starters.map((s) => s.slug));
    expect(homed.sort()).toEqual(STARTER_SPECIES.map((s) => s.slug).sort());
    for (const { hive } of getArboriumFamilyHives()) expect(getHiveBySlug(hive.slug)).not.toBeNull();
  });

  it("opens each family Hive from the Arborium, and the way back to the Tree", () => {
    render(<MemoryRouter><TreeFamiliesStrip /></MemoryRouter>);
    expect(href(/Oak & Beech Hive/)).toBe("/hive/fagaceae?from=arborium");
    expect(href(/Yew Hive/)).toBe("/hive/taxaceae?from=arborium");
    expect(href(/Return to the Tree/)).toBe("/");
  });

  it("leads a visitor who came from the Arborium back to it", () => {
    render(<MemoryRouter><HiveWayBack hive={getHiveBySlug("fagaceae")!} fromArborium /></MemoryRouter>);
    expect(href(/The Arborium/)).toBe("/library/arborium#families");
  });

  it("keeps the Hives as the way back for everyone else", () => {
    render(<MemoryRouter><HiveWayBack hive={getHiveBySlug("fagaceae")!} fromArborium={false} /></MemoryRouter>);
    expect(href("Species Hives")).toBe("/hives");
  });

  it("offers the Arborium and the Tree from every Hive, even one with no starter tree yet", () => {
    render(<MemoryRouter><HiveArboriumDoors hive={getHiveBySlug("moraceae")!} /></MemoryRouter>);
    expect(href(/The Arborium/)).toBe("/library/arborium#families");
    expect(href(/Return to the Tree/)).toBe("/");
  });

  it("recognises only the Arborium as an origin", () => {
    expect(cameFromArborium(new URLSearchParams("from=arborium"))).toBe(true);
    expect(cameFromArborium(new URLSearchParams("from=https://elsewhere.example"))).toBe(false);
    expect(cameFromArborium(new URLSearchParams(""))).toBe(false);
  });
});
