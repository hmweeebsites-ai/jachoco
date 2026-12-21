import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { z } from "zod";
import { storeQuery } from "@/lib/store.queries";
import { useLang } from "@/lib/i18n";
import { Input } from "@/components/ui/input";
import { SectionTitle, StoreLayout } from "@/components/store/StoreLayout";
import { ProductCard } from "@/components/store/ProductCard";

export const Route = createFileRoute("/shop")({
  validateSearch: z.object({ category: z.string().optional(), q: z.string().optional() }),
  loader: ({ context }) => context.queryClient.ensureQueryData(storeQuery),
  head: () => ({
    meta: [
      { title: "Shop chocolate boxes and trays — AJ Chocolicious" },
      { name: "description", content: "Browse all AJ Chocolicious chocolate boxes and trays, see prices and order online for delivery in the UAE." },
      { property: "og:title", content: "Shop chocolate boxes and trays — AJ Chocolicious" },
      { property: "og:description", content: "Browse all AJ Chocolicious chocolate boxes and trays and order online." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Shop,
});

function Shop() {
  const { data } = useSuspenseQuery(storeQuery);
  const { tr, pick } = useLang();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const active = data.categories.find((c) => c.slug === search.category);
  const q = (search.q ?? "").trim().toLowerCase();
  const products = data.products.filter(
    (p) => (!active || p.category_id === active.id) && (!q || p.name_en.toLowerCase().includes(q) || p.name_ar.includes(q)),
  );
  const chip = "rounded-full border px-4 py-1.5 text-sm transition-colors";
  const on = "border-primary bg-primary text-primary-foreground";
  const off = "border-border text-foreground/80 hover:border-primary hover:text-primary";

  return (
    <StoreLayout>
      <section className="mx-auto max-w-6xl px-4 py-12">
        <SectionTitle page title={active ? pick(active, "name") : tr("All products", "كل المنتجات")} {...(active && pick(active, "description") ? { text: pick(active, "description") } : {})} />
        <div className="mt-8 flex flex-col items-center gap-4 md:flex-row md:justify-between">
          <div className="flex flex-wrap justify-center gap-2">
            <Link to="/shop" search={(prev) => ({ ...(prev.q ? { q: prev.q } : {}) })} className={`${chip} ${active ? off : on}`}>
              {tr("All", "الكل")}
            </Link>
            {data.categories.map((c) => (
              <Link key={c.id} to="/shop" search={(prev) => ({ ...prev, category: c.slug })} className={`${chip} ${active?.id === c.id ? on : off}`}>
                {pick(c, "name")}
              </Link>
            ))}
          </div>
          <label className="relative block w-full max-w-xs">
            <span className="sr-only">{tr("Search products", "ابحث عن منتج")}</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={search.q ?? ""}
              placeholder={tr("Search products", "ابحث عن منتج")}
              className="bg-card ps-9"
              onChange={(e) => {
                const value = e.target.value;
                void navigate({ to: ".", replace: true, search: (prev) => ({ ...(prev.category ? { category: prev.category } : {}), ...(value ? { q: value } : {}) }) });
              }}
            />
          </label>
        </div>
        {products.length === 0 ? (
          <p className="mt-16 text-center text-muted-foreground">
            {q ? tr("No products match your search.", "لا توجد منتجات تطابق بحثك.") : tr("New products are coming to this category soon.", "منتجات جديدة قادمة إلى هذه الفئة قريبًا.")}
          </p>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4 md:gap-x-6">
            {products.map((p, i) => (
              <ProductCard key={p.id} product={p} eager={i < 4} />
            ))}
          </div>
        )}
      </section>
    </StoreLayout>
  );
}
