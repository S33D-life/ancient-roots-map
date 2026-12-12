import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { affectedRooms, discover, matchesRoom, reviewedBase, validateReceipt } from "./room-preflight.mjs";

const base = "a".repeat(40);
const expectedRoomRoot = "src/components/library/ArboriumRoom.tsx";
const fixture = (alias = "/legacy-arborium") => {
  const sources = {
    "src/config/heartwoodRooms.ts": `export const HEARTWOOD_ROOMS = [
      { key: "arborium", label: "The Arborium", route: "/library/arborium", aliases: ["/library/old-arborium"] },
      { key: "gallery", label: "Ancient Friends", route: "/library/gallery" },
    ];`,
    "src/App.tsx": `const HeartwoodRoomPage = lazy(() => import("./pages/library/HeartwoodRoomPage"));
      <Route path="/library/:room" element={realm(<HeartwoodRoomPage />)} />;
      <Route path="${alias}" element={<Navigate to="/library/arborium" replace />} />;
      <Route path="/map" element={<Map />} />;`,
    "src/pages/library/HeartwoodRoomPage.tsx": `import HeartwoodRoomShell from "@/components/library/HeartwoodRoomShell";
      const ArboriumRoom = lazy(() => import("@/components/library/ArboriumRoom"));
      const GalleryRoom = lazy(() => import("@/components/library/GalleryRoom"));
      function GalleryWrapper() { return <GalleryRoom />; }
      <HeartwoodRoomShell>
        {resolvedRoom === "arborium" && <ArboriumRoom />}
        {resolvedRoom === "gallery" && <GalleryWrapper />}
      </HeartwoodRoomShell>;`,
    [expectedRoomRoot]: 'import IDStarter from "@/components/arborium/IDStarter";',
    "src/components/arborium/IDStarter.tsx": "export default function IDStarter() {}",
    "src/components/library/GalleryRoom.tsx": "export default function GalleryRoom() {}",
    "src/components/library/HeartwoodRoomShell.tsx": "export default function HeartwoodRoomShell() {}",
  };
  return { files: new Set(Object.keys(sources)), read: (file) => sources[file] };
};

const body = (source = expectedRoomRoot) => `## Room preflight (complete before implementation)
- Room keys: \`arborium\`
- Inspected base: \`${base}\`
- Source paths: \`${source}\`
- Prior work and unavailable sources: Reviewed #14 and the Compass.
- Preserve and reuse: Keep the ID starter and Family Mode.
- Integration gap and scope: Enable the existing Tree Families doorway.
- Focused acceptance tests: Navigate out and return focus to the heading.
## Evidence
- Source paths: does not override the preflight
`;

test("discovers both alias sources, lazy views, wrapper views and room dependencies", () => {
  const [arborium, gallery] = discover(fixture());
  assert.equal(arborium.routerPath, "/library/:room");
  assert.equal(arborium.component, "ArboriumRoom");
  assert.deepEqual(arborium.roots, [expectedRoomRoot]);
  assert.deepEqual(arborium.dependencies, ["src/components/arborium/IDStarter.tsx"]);
  assert(matchesRoom(arborium, "/legacy-arborium"));
  assert(matchesRoom(arborium, "/library/old-arborium"));
  assert(matchesRoom(arborium, "The Arborium"));
  assert(!matchesRoom(arborium, "/map"));
  assert.equal(gallery.component, "GalleryWrapper");
  assert.deepEqual(gallery.roots, ["src/components/library/GalleryRoom.tsx"]);
});

test("requires a receipt for room paths, aliases and shared Heartwood changes", () => {
  const rooms = discover(fixture());
  const newer = discover(fixture("/new"));
  const affected = (paths, after = rooms) => affectedRooms(rooms, after, paths).map(({ key }) => key);
  assert.deepEqual(affected(["src/components/arborium/IDStarter.tsx"]), ["arborium"]);
  assert.deepEqual(affected(["src/components/library/HeartwoodRoomShell.tsx"]), ["arborium", "gallery"]);
  assert.deepEqual(affected(["src/App.tsx"]), []);
  assert.deepEqual(affected(["src/App.tsx"], newer), ["arborium"]);
  assert.deepEqual(affected(["scripts/room-preflight.mjs"]), []);
});

test("accepts only complete, current receipts citing the existing room source", () => {
  const example = fixture();
  const rooms = discover(example);
  const check = (markdown, selected = rooms.slice(0, 1), sha = base) => validateReceipt(markdown, selected, sha, example.files);
  assert.deepEqual(check(body()), []);
  assert(check(null).includes("Fill in “Room keys” in the Room preflight section."));
  assert(check(body(), rooms).some((error) => error.includes("gallery")));
  assert(check(body(), rooms.slice(0, 1), "b".repeat(40)).some((error) => error.startsWith("Inspected base")));
  assert(check(body("src/App.tsx")).some((error) => error.startsWith("Cite existing")));
  assert(check(body("missing.ts")).some((error) => error.startsWith("Use tracked")));
  assert(check(body().replace("Keep the ID starter and Family Mode.", "TBD")).some((error) => error.includes("Preserve and reuse")));
  assert(check(body().replace("## Evidence", "- Inspected base: duplicate\n## Evidence")).length > 0);
});

test("uses the merge checkout base and requires the exact event head as the second parent", () => {
  const head = "b".repeat(40);
  assert.equal(reviewedBase([base, head], head), base);
  assert.throws(() => reviewedBase([base, head], "c".repeat(40)), /merge checkout/);
  assert.throws(() => reviewedBase([head], head), /merge checkout/);
});

test("the actual checkout resolves every registry room and finds Arborium's test and unfinished work", () => {
  const output = execFileSync(process.execPath, ["scripts/room-preflight.mjs", "--all", "--offline"], {
    encoding: "utf8", timeout: 20000,
  });
  assert.match(output, /The Arborium \(arborium\)/);
  assert.match(output, /src\/components\/library\/ArboriumRoom\.tsx/);
  assert.match(output, /Test matches:.*arborium/i);
  assert.match(output, /Unfinished-work markers to inspect:.*ArboriumRoom\.tsx:\d+/);
  assert.match(output, /gallery\).*\nRoute \/library\/gallery/);
  assert.doesNotMatch(output, /→ unresolved/);
});
