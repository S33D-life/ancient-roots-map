import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ContributeSourceModal from "@/components/ContributeSourceModal";
import { safeTreeSourceUrl } from "@/lib/treeSourceUrl";

const mock = vi.hoisted(() => ({
  insert: vi.fn(),
  single: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: "signed-in-fixture" } } }) },
    from: () => ({ insert: mock.insert }),
  },
}));

function Fixture({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button id="fixture-sources" onClick={() => setOpen(true)}>Offer a link</button>
      <ContributeSourceModal open={open} onOpenChange={setOpen} treeId="fixture-tree"
        treeName="Fixture oak" returnFocusId="fixture-sources" onSourceAdded={onAdded} />
    </>
  );
}

function enterSource(url: string) {
  fireEvent.click(screen.getByRole("button", { name: "Offer a link" }));
  fireEvent.change(screen.getByLabelText(/Source Title/), { target: { value: "Field guide" } });
  fireEvent.change(screen.getByLabelText(/URL/), { target: { value: url } });
  fireEvent.click(screen.getByRole("checkbox"));
}

describe("trusted individual-tree sources", () => {
  it("preserves the original link, displays the server receipt and returns focus", async () => {
    const link = "https://EXAMPLE.com:443/specimen#notes";
    mock.single.mockResolvedValue({ data: { id: "fixture-source-receipt", verification_status: "pending" }, error: null });
    mock.insert.mockReturnValue({ select: () => ({ single: mock.single }) });
    const onAdded = vi.fn();
    render(<Fixture onAdded={onAdded} />);
    enterSource(link);
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit Source" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Submit Source" }));
    expect(await screen.findByText("fixture-source-receipt")).toBeInTheDocument();
    expect(mock.insert).toHaveBeenCalledWith(expect.objectContaining({ tree_id: "fixture-tree", url: link }));
    expect(mock.insert.mock.calls[0][0]).not.toHaveProperty("submitted_by");
    expect(onAdded).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Return to Sources" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Offer a link" })).toHaveFocus());
  });

  it.each([
    "file:///fixture",
    "http://localhost/fixture",
    "http://127.0.0.1/fixture",
    "https://example.com/source?token=fixture",
    "https://example.com/source#access_token=fixture",
    "https://name:secret@example.com/source",
  ])("does not render a private or unsafe web destination: %s", url => {
    expect(safeTreeSourceUrl(url)).toBeNull();
  });
});
