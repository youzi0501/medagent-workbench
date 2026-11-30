import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useUiStore } from "@/lib/store";
import { renderAt } from "@/test/render";

// COPYCAT RULE: useUiStore is module-global; reset the locale after each test
// so this suite never bleeds a non-English locale into other test files.
afterEach(() => useUiStore.getState().setLocale("en"));

describe("Sidebar i18n", () => {
  it("renders the medical workbench nav labels in English", async () => {
    renderAt("/dashboard");

    const nav = await screen.findByRole("navigation");
    // 医学工作台本体：六页导航 + 设置；原科研工具与项目/会话区已移除。
    expect(within(nav).getByText("Overview")).toBeInTheDocument();
    expect(within(nav).getByText("Imaging")).toBeInTheDocument();
    expect(within(nav).getByText("Agent Consult")).toBeInTheDocument();
    expect(within(nav).queryByText("Files")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });
});
