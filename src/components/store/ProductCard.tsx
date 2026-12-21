import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import type { StoreProduct } from "@/lib/catalog";
import { useLang } from "@/lib/i18n";
import { useCart } from "@/lib/cart";
import { money } from "@/lib/format";
import { Button } from "@/components/ui/button";

export function Price({ product, className }: { product: Pick<StoreProduct, "price" | "compare_at_price">; className?: string }) {
  const { lang } = useLang();
  const onSale = product.compare_at_price !== null && product.compare_at_price > product.price;
  return (
    <span className={`inline-flex items-baseline gap-2 ${className ?? ""}`}>
      <span className="font-medium text-primary">{money(product.price, lang)}</span>
      {onSale && <s className="text-sm text-muted-foreground">{money(product.compare_at_price ?? 0, lang)}</s>}
    </span>
  );
}

export function ProductCard({ product, eager }: { product: StoreProduct; eager?: boolean }) {
  const { tr, pick } = useLang();
  const { add } = useCart();
  const name = pick(product, "name");
  const soldOut = product.stock <= 0;
  // Trays open their page so the customer can choose Regular or Custom Tray.
  const hasOptions = product.options.length > 0 || product.allows_logo;
  const image = product.images[0];

  return (
    <article className="group flex flex-col">
      <Link to="/product/$slug" params={{ slug: product.slug }} className="relative block overflow-hidden rounded-md border border-border/70 bg-card">
        {image ? (
          <img
            src={image}
            alt={name}
            loading={eager ? "eager" : "lazy"}
            className="aspect-square w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex aspect-square w-full items-center justify-center bg-secondary text-sm text-muted-foreground">{tr("No photo yet", "لا توجد صورة بعد")}</div>
        )}
        {soldOut && (
          <span className="absolute start-3 top-3 rounded-full bg-foreground/85 px-3 py-1 text-xs text-background">{tr("Sold out", "نفدت الكمية")}</span>
        )}
        {!soldOut && product.compare_at_price !== null && product.compare_at_price > product.price && (
          <span className="absolute start-3 top-3 rounded-full bg-gold px-3 py-1 text-xs font-medium text-burgundy-deep">{tr("Offer", "عرض")}</span>
        )}
      </Link>
      <div className="mt-4 flex flex-1 flex-col items-center text-center">
        <h3 className="text-xl text-foreground">
          <Link to="/product/$slug" params={{ slug: product.slug }} className="hover:text-primary">
            {name}
          </Link>
        </h3>
        <Price product={product} className="mt-1" />
        <div className="mt-3 w-full">
          {hasOptions ? (
            <Button asChild variant="outline" className="w-full border-primary/40 text-primary">
              <Link to="/product/$slug" params={{ slug: product.slug }}>{tr("Choose options", "اختر الخيارات")}</Link>
            </Button>
          ) : (
            <Button
              variant="outline"
              className="w-full border-primary/40 text-primary hover:bg-primary hover:text-primary-foreground"
              disabled={soldOut}
              onClick={() => {
                add({ productId: product.id, quantity: 1, choices: [] });
                toast.success(tr(`${name} added to your cart`, `تمت إضافة ${name} إلى السلة`));
              }}
            >
              {soldOut ? tr("Sold out", "نفدت الكمية") : tr("Add to cart", "أضف إلى السلة")}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
