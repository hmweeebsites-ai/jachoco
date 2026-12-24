import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OrderPayment } from "@/components/store/OrderPayment";

const pay = vi.fn();
vi.mock("@/lib/ziina.functions", () => ({
  payOrder: () => pay(),
  checkOrderPayment: async () => ({ state: "failed", available: true }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ invalidate: async () => {} }) }));
vi.mock("@/lib/i18n", () => ({ useLang: () => ({ lang: "en", tr: (en: string) => en }) }));

function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OrderPayment token="t" total={20} paid={false} hint={undefined} orderNumber="JA-1" whatsapp="https://wa.me/971500000000" />
    </QueryClientProvider>,
  );
}
const tryAgain = () => screen.findByRole("button", { name: /Try again/ });

afterEach(() => {
  cleanup();
  pay.mockReset();
  vi.unstubAllGlobals();
});

describe("retrying a card payment", () => {
  it("says the problem is on the shop's side, offers WhatsApp and keeps Try again", async () => {
    pay.mockResolvedValue({ ok: false, error: "SHOP_ACCOUNT" });
    open();
    fireEvent.click(await tryAgain());
    expect((await screen.findByRole("alert")).textContent).toContain("you have not been charged");
    expect(screen.getByRole("link", { name: "Message us on WhatsApp" })).toHaveAttribute("href", "https://wa.me/971500000000?text=JA-1");
    expect(await tryAgain()).toBeEnabled();
  });

  it("opens Ziina's page, and offers Try again when the customer comes back with Back", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    pay.mockResolvedValue({ ok: true, url: "https://pay.ziina.com/x" });
    open();
    fireEvent.click(await tryAgain());
    await screen.findByText(/Taking you to Ziina/);
    expect(assign).toHaveBeenCalledWith("https://pay.ziina.com/x");
    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    expect(await tryAgain()).toBeEnabled();
  });
});
