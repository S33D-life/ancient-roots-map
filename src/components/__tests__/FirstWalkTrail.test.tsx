/**
 * First Walk must never obstruct the journey.
 *
 * Regression for an external tester's report (Brave, Android): the
 * "Your First Walk" card stayed above the Add Tree form and could not be closed.
 * Synthetic data only — no network, no Supabase.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { UIFlowProvider } from "@/contexts/UIFlowContext";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import FirstWalkTrail from "@/components/FirstWalkTrail";
import { ROUTES } from "@/lib/routes";

const STORAGE_KEY = "s33d_first_walk";

/** A stand-in for the Add Tree dialog: a Radix dialog holding an unfinished draft. */
function DraftDialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open draft</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Add a tree</DialogTitle>
          <DialogDescription>Synthetic draft</DialogDescription>
          <input aria-label="Tree name" defaultValue="" />
          <button type="button" onClick={() => setOpen(false)}>Set draft aside</button>
        </DialogContent>
      </Dialog>
    </>
  );
}

function renderTrail(path = "/", extra: React.ReactNode = null) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <UIFlowProvider>
        <FirstWalkTrail />
        {extra}
      </UIFlowProvider>
    </MemoryRouter>,
  );
}

/** Let rAF-deferred focus syncing and MutationObserver callbacks settle. */
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 40));
  });
}

beforeEach(() => {
  localStorage.clear();
});

describe("FirstWalkTrail — never obstructs the journey", () => {
  it("offers full-size, labelled minimise and close controls", () => {
    renderTrail("/");
    expect(screen.getByRole("region", { name: "Your First Walk" })).toBeTruthy();
    for (const name of ["Minimise Your First Walk", "Close Your First Walk"]) {
      const btn = screen.getByRole("button", { name });
      // 44×44 CSS px minimum touch target (WCAG 2.5.5 / Android guidance).
      expect(btn.className).toContain("w-11");
      expect(btn.className).toContain("h-11");
    }
  });

  it("steps aside while a dialog is open and leaves the draft untouched", async () => {
    renderTrail("/map", <DraftDialogHarness />);
    expect(screen.queryByTestId("first-walk-trail")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Open draft" }));
    await settle();
    expect(screen.queryByTestId("first-walk-trail")).toBeNull();
    expect(screen.queryByTestId("first-walk-minimised")).toBeNull();

    const input = screen.getByLabelText("Tree name") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Grandmother Yew" } });
    await settle();
    expect(input.value).toBe("Grandmother Yew");
    expect(screen.queryByTestId("first-walk-trail")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Set draft aside" }));
    await waitFor(() => expect(screen.queryByTestId("first-walk-trail")).toBeTruthy());
  });

  it("steps aside while a text field has focus (mobile keyboard up)", async () => {
    renderTrail("/map", <input aria-label="Search the Atlas" />);
    const field = screen.getByLabelText("Search the Atlas");
    act(() => field.focus());
    await settle();
    expect(screen.queryByTestId("first-walk-trail")).toBeNull();

    act(() => field.blur());
    await settle();
    expect(screen.queryByTestId("first-walk-trail")).toBeTruthy();
  });

  it("stays quiet on the Add Tree route", () => {
    renderTrail(ROUTES.ADD_TREE);
    expect(screen.queryByText("Your First Walk")).toBeNull();
    expect(screen.queryByText("First Walk")).toBeNull();
  });

  it("minimises to a pill, remembers it, and opens again", () => {
    const first = renderTrail("/");
    fireEvent.click(screen.getByRole("button", { name: "Minimise Your First Walk" }));
    expect(screen.queryByTestId("first-walk-trail")).toBeNull();
    expect(screen.getByTestId("first-walk-minimised")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).minimised).toBe(true);

    first.unmount();
    renderTrail("/");
    const pill = screen.getByRole("button", { name: /Open Your First Walk, 0 of 3 steps walked/ });
    expect(pill.className).toContain("min-h-11");
    fireEvent.click(pill);
    expect(screen.getByTestId("first-walk-trail")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).minimised).toBe(false);
  });

  it("closes permanently", () => {
    const first = renderTrail("/");
    fireEvent.click(screen.getByRole("button", { name: "Close Your First Walk" }));
    expect(screen.queryByTestId("first-walk-trail")).toBeNull();
    first.unmount();
    renderTrail("/");
    expect(screen.queryByTestId("first-walk-trail")).toBeNull();
    expect(screen.queryByTestId("first-walk-minimised")).toBeNull();
  });

  it("tolerates earlier stored progress without the new field", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ completed: ["visit-map"] }));
    renderTrail("/");
    expect(screen.getByTestId("first-walk-trail").textContent).toContain("1/3");
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ dismissed: false }));
    renderTrail("/");
  });
});
