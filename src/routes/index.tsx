import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import corner from "@/assets/cacao-corner.webp.asset.json";
import pattern from "@/assets/cacao-leaves-pattern.webp.asset.json";
import { storeQuery } from "@/lib/store.queries";
import { useLang } from "@/lib/i18n";
import { ESTABLISHED_YEAR } from "@/lib/settings";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/store/Logo";
import { Ornament, SectionTitle, StoreLayout } from "@/components/store/StoreLayout";
import { ProductCard } from "@/components/store/ProductCard";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(storeQuery),
  head: () => ({
    meta: [
      { title: "JA Chocolicious — Handmade chocolate boxes from an Emirati home" },
      { name: "description", content: "Discover JA Chocolicious: handmade chocolate boxes and trays made with care in the UAE. Browse the collection and order online." },
      { property: "og:title", content: "JA Chocolicious — Handmade chocolate boxes from an Emirati home" },
      { property: "og:description", content: "Handmade chocolate boxes and trays made with care in the UAE. Browse the collection and order online." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Home,
});

function Home() {
  const { data } = useSuspenseQuery(storeQuery);
  const { tr, pick } = useLang();
  const { settings, categories, products } = data;
  const featured = products.filter((p) => p.is_featured);
  const shown = (featured.length > 0 ? featured : products).slice(0, 8);

  return (
    <StoreLayout>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <img src={corner.url} alt="" aria-hidden className="pointer-events-none absolute -start-6 -top-6 w-40 sm:w-56 lg:w-72 rtl:-scale-x-100" />
        <img
          src={corner.url}
          alt=""
          aria-hidden
          className="pointer-events-none absolute -bottom-8 -end-6 hidden w-56 rotate-180 md:block lg:w-64 rtl:-scale-x-100"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-24 md:grid-cols-2 md:pb-24 md:pt-20">
          <div className="text-center md:text-start">
            <p className="wordmark text-sm text-primary">{pick(settings.hero, "eyebrow")}</p>
            <h1 className="mt-5 text-4xl leading-tight text-primary sm:text-5xl lg:text-6xl">{pick(settings.hero, "title")}</h1>
            <p className="mx-auto mt-5 max-w-md text-lg text-muted-foreground md:mx-0">{pick(settings.hero, "text")}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 md:justify-start">
              <Button asChild size="lg" className="h-12 px-9 text-base">
                <Link to="/shop">{tr("Shop the collection", "تسوّق المجموعة")}</Link>
              </Button>
            </div>
          </div>
          {settings.hero.image_url && (
            <div className="mx-auto w-full max-w-md">
              <div className="rounded-t-full border border-gold/60 p-2.5">
                <img
                  src={settings.hero.image_url}
                  alt={pick(settings.hero, "title")}
                  fetchPriority="high"
                  className="aspect-[4/5] w-full rounded-t-full object-cover shadow-soft"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Categories */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-14">
          <SectionTitle title={tr("Shop by category", "تسوّق حسب الفئة")} />
          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {categories.map((c) => (
              <Link
                key={c.id}
                to="/shop"
                search={{ category: c.slug }}
                className="group relative flex min-h-44 items-center justify-center overflow-hidden rounded-md border border-primary/25 bg-card p-8 text-center"
              >
                {c.image_url ? (
                  <img src={c.image_url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-90 transition-transform duration-700 group-hover:scale-105" />
                ) : (
                  <div
                    className="absolute inset-0 opacity-25 transition-opacity group-hover:opacity-40"
                    style={{ backgroundImage: `url(${pattern.url})`, backgroundSize: "520px auto" }}
                    aria-hidden
                  />
                )}
                <div className="relative rounded-sm bg-background/90 px-8 py-5">
                  <h3 className="text-2xl text-primary sm:text-3xl">{pick(c, "name")}</h3>
                  <span className="mt-1 block text-sm text-muted-foreground group-hover:text-primary">{tr("View products", "عرض المنتجات")}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Products */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <SectionTitle title={tr("Our chocolates", "شوكولاتتنا")} text={tr("Made fresh, packed with care.", "تُحضّر طازجة وتُغلّف بعناية.")} />
        {shown.length === 0 ? (
          <p className="mt-10 text-center text-muted-foreground">{tr("Our collection is being prepared. Please check back soon.", "نجهّز مجموعتنا حاليًا. عودوا إلينا قريبًا.")}</p>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4 md:gap-x-6">
            {shown.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
        {products.length > shown.length && (
          <div className="mt-10 text-center">
            <Button asChild variant="outline" className="border-primary/40 px-8 text-primary">
              <Link to="/shop">{tr("View all products", "عرض كل المنتجات")}</Link>
            </Button>
          </div>
        )}
      </section>

      {/* Promotion */}
      {settings.promo.active && pick(settings.promo, "title") && (
        <section className="mx-auto max-w-6xl px-4 py-8">
          <div className="grid overflow-hidden rounded-md bg-forest text-cream md:grid-cols-2">
            <div className="flex flex-col justify-center p-8 sm:p-12">
              <h2 className="text-3xl sm:text-4xl">{pick(settings.promo, "title")}</h2>
              <p className="mt-3 text-cream/85">{pick(settings.promo, "text")}</p>
              <div className="mt-6">
                <Button asChild className="bg-gold text-burgundy-deep hover:bg-gold/90">
                  <Link to="/shop">{tr("Shop now", "تسوّق الآن")}</Link>
                </Button>
              </div>
            </div>
            {settings.promo.image_url && <img src={settings.promo.image_url} alt="" loading="lazy" className="h-64 w-full object-cover md:h-full" />}
          </div>
        </section>
      )}

      {/* Story */}
      {settings.story.active && (
        <section className="mx-auto mt-10 max-w-6xl px-4">
          <div className="grid items-center overflow-hidden rounded-md bg-primary text-primary-foreground md:grid-cols-2">
            {settings.story.image_url && <img src={settings.story.image_url} alt="" loading="lazy" className="h-72 w-full object-cover md:h-full md:min-h-[26rem]" />}
            <div className="px-8 py-12 text-center sm:px-14">
              <Logo className="mx-auto h-20 text-cream" />
              <h2 className="mt-6 text-3xl text-gold">{pick(settings.story, "title")}</h2>
              <p className="mt-2 text-sm tracking-wide text-primary-foreground/80">{tr(`Established in ${ESTABLISHED_YEAR}`, `تأسست عام ${ESTABLISHED_YEAR}`)}</p>
              <Ornament className="mt-4 [&::after]:bg-cream/40 [&::before]:bg-cream/40 [&>span]:bg-gold" />
              <p className="mt-5 text-lg leading-relaxed text-primary-foreground/90">{pick(settings.story, "text")}</p>
            </div>
          </div>
        </section>
      )}
    </StoreLayout>
  );
}
