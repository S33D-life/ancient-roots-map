import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MapFilterProvider } from "@/contexts/MapFilterContext";
import { ONE_CIRCLE_MANY_SURFACES } from "@/data/crown/growths";
import GoldenDreamPage from "@/pages/GoldenDreamPage";
import GrowthFolioPage from "@/pages/GrowthFolioPage";

vi.mock("@/components/Header", () => ({ default: () => null }));
vi.mock("@/components/Footer", () => ({ default: () => null }));
vi.mock("@/components/TetolBreadcrumb", () => ({ default: () => null }));
vi.mock("@/components/TetolBridge", () => ({ default: () => null }));
vi.mock("@/hooks/use-growth-tasks", () => ({ useGrowthTasks: () => ({ isError: true }) }));

const renderJourney = (path = "/golden-dream") => render(
  <MemoryRouter initialEntries={[path]}>
    <MapFilterProvider>
      <Routes>
        <Route path="/golden-dream" element={<GoldenDreamPage />} />
        <Route path="/golden-dream/growth/:growthId" element={<GrowthFolioPage />} />
      </Routes>
    </MapFilterProvider>
  </MemoryRouter>,
);

describe("Crown doors", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("prefers-reduced-motion") }));
  });

  it("opens the static Guide notice from the existing door and restores focus", () => {
    renderJourney();
    const present = screen.getByRole("region", { name: "The Tree as it is" });
    const guide = within(present).getByRole("button", { name: /The Living Guide/ });
    expect(within(present).getByRole("button", { name: /Encounter Economy/ })).toBeInTheDocument();
    expect(within(present).getByRole("link", { name: /Archives/ })).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: /Living Roadmap/ })).toHaveAttribute("href", "/roadmap");
    expect(screen.queryByRole("heading", { name: "Part One · S33D — Guide and Blueprint." })).not.toBeInTheDocument();
    fireEvent.click(guide);
    expect(screen.getByRole("heading", { name: "Part One · S33D — Guide and Blueprint." })).toHaveFocus();
    expect(screen.getByText("A reviewed reading edition is in preparation.")).toBeInTheDocument();
    expect(document.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Back to Golden Dream/ }));
    expect(screen.getByRole("button", { name: /The Living Guide/ })).toHaveFocus();
  });

  it("reveals one real growth and returns to the invoking Folio link with reduced motion", () => {
    renderJourney();
    fireEvent.click(screen.getByRole("link", { name: /What is growing/ }));
    expect(screen.getByRole("heading", { name: "Growth Folios" })).toHaveFocus();
    expect(screen.getAllByRole("heading", { name: ONE_CIRCLE_MANY_SURFACES.title })).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Part One · S33D — Guide and Blueprint." })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Read Growth Folio" }));
    expect(screen.getByRole("heading", { name: ONE_CIRCLE_MANY_SURFACES.title, level: 1 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Return to the Crown/ }));
    expect(screen.getByRole("link", { name: "Read Growth Folio" })).toHaveFocus();
    expect(localStorage.getItem("entrance_seen_golden-dream")).toBeNull();
  });

  it("focuses the existing Agent Garden section, shows read denial and restores its distinct opener", () => {
    localStorage.setItem("entrance_seen_golden-dream", "1");
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    renderJourney("/golden-dream#growing");
    fireEvent.click(screen.getByRole("link", { name: "Who has tended it" }));
    expect(screen.getByRole("heading", { name: "Who has tended it" })).toHaveFocus();
    expect(screen.getByText(/Agent Garden could not be reached/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Return to the Crown/ }));
    expect(screen.getByRole("link", { name: "Who has tended it" })).toHaveFocus();
  });
});
