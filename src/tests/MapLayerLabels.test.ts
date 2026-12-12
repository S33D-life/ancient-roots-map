import { afterEach, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import L from "leaflet";
import { useGroveMapLayer } from "@/hooks/use-grove-map-layer";
import { usePathwayMapLayer } from "@/hooks/use-pathway-map-layer";

const fixtures = vi.hoisted(() => {
  const label = 'Oak & "Ash" <fern>';
  const center = { lat: 52, lng: 1 };
  return {
    label,
    grove: { local: [{ suggested_name: label, center, grove_type: "local_grove", grove_strength: "seed",
      radius_m: 100, trees: [], compactness_score: 0.5 }], species: [] },
    pathways: { all: [{ suggested_name: label, center, waypoints: [center, { lat: 52.1, lng: 1.1 }],
      pathway_type: "local", strength: "seed", distance_km: 10, groves: [{ name: label }], species_common: label }] },
  };
});

vi.mock("@/hooks/use-grove-detection", () => ({ useGroveDetection: () => ({ data: fixtures.grove }) }));
vi.mock("@/hooks/use-pathway-detection", () => ({ usePathwayDetection: () => ({ data: fixtures.pathways }) }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function mapFixture() {
  const container = document.createElement("div");
  document.body.append(container);
  return { container, map: L.map(container).setView([52, 1], 8) };
}

it("keeps Grove text and marker title literal while opening the existing popup", () => {
  vi.spyOn(L, "circle").mockImplementation(() => L.layerGroup() as unknown as L.Circle);
  const { container, map } = mapFixture();
  const navigate = vi.fn();
  const { unmount } = renderHook(() => useGroveMapLayer(map, true, navigate));
  try {
    const markers: L.Marker[] = [];
    map.eachLayer(layer => { if (layer instanceof L.Marker) markers.push(layer); });
    expect(markers).toHaveLength(1);
    const marker = markers[0];
    expect(marker.getElement()?.firstElementChild?.getAttribute("title")).toBe(fixtures.label);
    marker.fire("click", { latlng: marker.getLatLng() });
    expect(marker.isPopupOpen()).toBe(true);
    expect(container.querySelector(".grove-popup p")?.textContent).toBe(fixtures.label);
    expect(container.querySelector(".grove-popup fern")).toBeNull();
    expect(container.querySelector(".grove-popup a")?.getAttribute("href")).toBe("/groves");
    marker.closePopup();
    expect(marker.isPopupOpen()).toBe(false);
  } finally {
    unmount();
    map.remove();
  }
});

it("keeps all Pathway label text literal and preserves the doorway", () => {
  // A real Leaflet marker supplies popup behavior; jsdom cannot render SVG polylines.
  const lines: L.Marker[] = [];
  vi.spyOn(L, "polyline").mockImplementation(() => {
    const line = L.marker([52, 1]);
    lines.push(line);
    return line as unknown as L.Polyline;
  });
  const { container, map } = mapFixture();
  const navigate = vi.fn();
  const { unmount } = renderHook(() => usePathwayMapLayer(map, true, navigate));
  try {
    expect(lines).toHaveLength(2);
    const line = lines[1];
    line.fire("click", { latlng: line.getLatLng() });
    expect(line.isPopupOpen()).toBe(true);
    const labels = [...container.querySelectorAll(".pathway-popup p")].map(p => p.textContent);
    expect(labels).toEqual([fixtures.label, expect.stringContaining("10 km"), fixtures.label, "🌿 " + fixtures.label]);
    expect(container.querySelector(".pathway-popup fern")).toBeNull();
    expect(container.querySelector(".pathway-popup a")?.getAttribute("href")).toBe("/pathways");
    line.closePopup();
    expect(line.isPopupOpen()).toBe(false);
  } finally {
    unmount();
    map.remove();
  }
});
