import { describe, it, expect, afterEach, vi } from "vitest";
import L from "leaflet";
import type { PulseSignal } from "@/utils/forestPulse";
import { renderHook } from "@testing-library/react";
import { usePulseMapLayer } from "@/hooks/use-pulse-map-layer";
const fixture = vi.hoisted(() => ({ data: { trees: [], groves: [] } as { trees: PulseSignal[]; groves: PulseSignal[] } }));
vi.mock("@/hooks/use-forest-pulse", () => ({ useForestPulse: () => fixture }));
import { createPlacePopup, createPulsePopup } from "@/utils/mapPopupContent";

const payloads = [
  '<img src=x onerror="window.popupExecuted=true">',
  '"><svg onload="window.popupExecuted=true"></svg>',
  '&lt;img src=x onerror=alert(1)&gt;',
  '</strong><a href="javascript:alert(1)">click</a>',
];

afterEach(() => document.body.replaceChildren());

describe("map popup text boundary", () => {
  it.each(payloads)("keeps untrusted text inert: %s", value => {
    const place = createPlacePopup(value, value, value);
    const pulse = createPulsePopup(value, value, [{value:1,icon:value,label:value}]);
    document.body.append(place, pulse);
    expect(place.querySelector("strong")?.textContent).toBe(value);
    expect(pulse.querySelector("p")?.textContent).toBe(value);
    expect(pulse.querySelectorAll("p")[1].textContent).toBe(value);
    expect(pulse.lastElementChild?.textContent).toBe(`${value} 1 ${value}`);
    expect(document.querySelector("img,svg,script,a,[onerror],[onload]")).toBeNull();
  });

  it("preserves ordinary Unicode names, metadata, story and positive signal line breaks", () => {
    const place = createPlacePopup("Érable — Oak & Ash", "tree", "verified");
    expect(place.textContent).toBe("Érable — Oak & Ashtree · verified");
    expect(place.querySelectorAll("strong,br")).toHaveLength(2);
    const pulse = createPulsePopup("Old Oak", "Two visits & an offering", [
      {value:2,icon:"🌳",label:"visits"}, {value:0,icon:"x",label:"hidden"},
      {value:1,icon:"🎁",label:"offering"},
    ]);
    expect(pulse.lastElementChild?.textContent).toBe("🌳 2 visits🎁 1 offering");
    expect(pulse.lastElementChild?.querySelectorAll("br")).toHaveLength(1);
    expect(createPulsePopup("Oak", undefined, []).children[1].textContent).toBe("");
  });

  it("retains Leaflet click/open/close/reopen interactions for both popup types", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const map = L.map(container).setView([52,0], 8);
    try {
      for (const content of [createPlacePopup("Oak", "tree", "verified"), createPulsePopup("Oak", "Learning", [])]) {
        const marker = L.marker([52,0]).addTo(map).bindPopup(content);
        marker.fire("click", {latlng:marker.getLatLng()});
        expect(marker.isPopupOpen()).toBe(true);
        expect(marker.getPopup()?.getContent()).toBe(content);
        expect(container.contains(content)).toBe(true);
        marker.closePopup();
        expect(marker.isPopupOpen()).toBe(false);
        marker.openPopup();
        expect(marker.isPopupOpen()).toBe(true);
        marker.remove();
      }
    } finally { map.remove(); }
  });
});

describe("Forest Pulse caller integration", () => {
  it("uses inert popup and title nodes and removes its layer on unmount", () => {
    const attack = '" onmouseover=alert(1)><img src=x onerror=alert(1)>';
    fixture.data = { trees: [{ id:"synthetic-tree", name: attack, story: attack, type:"tree", lat:52, lng:1,
      pulse:"growing", score:40, signals:[{value:1, icon:"🌳",label:attack}] }], groves:[] };
    // jsdom has no SVG renderer; only the decorative circle is substituted.
    const circle = vi.spyOn(L, "circle").mockImplementation(() => L.layerGroup() as unknown as L.Circle);
    const container = document.createElement("div");
    document.body.append(container);
    const map = L.map(container).setView([52,1], 8);
    const { unmount } = renderHook(() => usePulseMapLayer(map, true));
    try {
      const markers: L.Marker[] = [];
      map.eachLayer(layer => { if (layer instanceof L.Marker) markers.push(layer); });
      expect(markers).toHaveLength(1);
      const marker = markers[0];
      expect(marker.getElement()?.firstElementChild?.getAttribute("title")).toBe(attack);
      expect(marker.getElement()?.querySelector("[onmouseover],img")).toBeNull();
      marker.fire("click", {latlng:marker.getLatLng()});
      expect(marker.isPopupOpen()).toBe(true);
      const content = marker.getPopup()?.getContent() as HTMLElement;
      expect(content.children[0].textContent).toBe(attack);
      expect(content.querySelector("img,svg,[onerror]")).toBeNull();
      unmount();
      expect(map.hasLayer(marker)).toBe(false);
    } finally { unmount(); map.remove(); circle.mockRestore(); }
  });
});
