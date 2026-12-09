// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

const setActive = vi.fn(async (_id: string) => undefined);
const update = vi.fn(async (_arg: { id: string; patch: Record<string, unknown> }) => undefined);
let activeId = "live";

const VARIATIONS = [
  { id: "live", name: "Official treatment", archived: false },
  { id: "old", name: "The hall fight", archived: true },
];

vi.mock("@/lib/queries/projects", () => ({
  useProject: () => ({ data: { id: "p1", active_variation_id: activeId, treatment_json: {} }, isLoading: false }),
}));
vi.mock("@/lib/queries/variations", () => ({
  useVariations: () => ({ data: VARIATIONS, isLoading: false }),
  useSetActiveVariation: () => ({ mutateAsync: setActive, isPending: false }),
  useCreateVariation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDuplicateVariation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateVariation: () => ({ mutateAsync: update, isPending: false }),
  variationLabel: (v: { name: string; archived: boolean }) => (v.archived ? `${v.name} (archived)` : v.name),
}));
// the menu is shown open: what it lists is what is under test, not Radix
vi.mock("@/components/ui/dropdown-menu", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    DropdownMenu: Box,
    DropdownMenuContent: Box,
    DropdownMenuLabel: Box,
    DropdownMenuSeparator: () => <hr />,
    DropdownMenuTrigger: Box,
    DropdownMenuItem: ({ children, onSelect, disabled, ...rest }: { children?: ReactNode; onSelect?: () => void; disabled?: boolean }) => (
      <button type="button" disabled={disabled} onClick={() => onSelect?.()} {...rest}>
        {children}
      </button>
    ),
  };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { VariationSwitcher } from "./VariationSwitcher";

afterEach(() => {
  cleanup();
  setActive.mockClear();
  update.mockClear();
  activeId = "live";
});

describe("VariationSwitcher: an archived video is put away, not gone", () => {
  it("lists it under Archived and opens it like any other", () => {
    render(<VariationSwitcher projectId="p1" />);
    expect(screen.getAllByTestId("variation-option").map((el) => el.getAttribute("data-variation-id"))).toEqual(["live"]);
    const old = screen.getByTestId("variation-option-archived");
    expect(old.textContent).toContain("The hall fight");
    // nothing to restore while he works in a video that is not archived
    expect(screen.queryByTestId("variation-restore")).toBeNull();
    fireEvent.click(old);
    expect(setActive).toHaveBeenCalledWith("old");
  });

  it("says so while he works in it, and can put it back in the list", () => {
    activeId = "old";
    render(<VariationSwitcher projectId="p1" />);
    expect(screen.getByTestId("variation-active-name").textContent).toBe("The hall fight (archived)");
    fireEvent.click(screen.getByTestId("variation-restore"));
    expect(update).toHaveBeenCalledWith({ id: "old", patch: { archived: false } });
  });
});
