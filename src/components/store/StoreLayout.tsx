import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Instagram, Mail, Menu, Phone, ShoppingBag, X } from "lucide-react";
import pattern from "@/assets/cacao-leaves-pattern.webp.asset.json";
import { storeQuery } from "@/lib/store.queries";
import { useLang } from "@/lib/i18n";
import { useCart } from "@/lib/cart";
import { ESTABLISHED_YEAR, socialLink, whatsappLink } from "@/lib/settings";
import { Logo } from "./Logo";
import { Mascot } from "./Mascot";
import { TikTokIcon, WhatsAppIcon } from "./SocialIcons";

export function LangSwitch({ className }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <button
      type="button"
      onClick={() => setLang(lang === "ar" ? "en" : "ar")}
      aria-label={lang === "ar" ? "Switch to English" : "التبديل إلى العربية"}
      className={`rounded-full border border-current/30 px-3 py-1 text-sm transition-colors hover:bg-current/10 ${className ?? ""}`}
    >
      {lang === "ar" ? "English" : "العربية"}
    </button>
  );
}

export function StoreLayout({ children }: { children: ReactNode }) {
  const { data } = useSuspenseQuery(storeQuery);
  const { tr, pick } = useLang();
  const { count, ready } = useCart();
  const [open, setOpen] = useState(false);
  const { settings, categories } = data;
  const announcement = tr(settings.announcement.en, settings.announcement.ar);
  const contact = settings.contact;
  const whatsapp = whatsappLink(contact.whatsapp);
  const instagram = socialLink(contact.instagram, "https://instagram.com/");
  const tiktok = socialLink(contact.tiktok, "https://www.tiktok.com/@");

  const navLinks = (
    <>
      <Link to="/" activeOptions={{ exact: true }} className="hover:text-primary" activeProps={{ className: "text-primary" }} onClick={() => setOpen(false)}>
        {tr("Home", "الرئيسية")}
      </Link>
      <Link to="/shop" className="hover:text-primary" onClick={() => setOpen(false)}>
        {tr("Shop all", "كل المنتجات")}
      </Link>
      {categories.slice(0, 4).map((c) => (
        <Link key={c.id} to="/shop" search={{ category: c.slug }} className="hover:text-primary" onClick={() => setOpen(false)}>
          {pick(c, "name")}
        </Link>
      ))}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {settings.announcement.active && announcement && (
        <div className="bg-primary px-4 py-2 text-center text-sm text-primary-foreground">{announcement}</div>
      )}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/95 backdrop-blur-sm">
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3">
          <div className="flex items-center">
            <button type="button" className="p-2 text-foreground md:hidden" onClick={() => setOpen((v) => !v)} aria-label={tr("Menu", "القائمة")} aria-expanded={open}>
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            <nav className="hidden items-center gap-6 text-sm tracking-wide text-foreground/80 md:flex">{navLinks}</nav>
          </div>
          <Link to="/" aria-label="JA Chocolicious" className="text-primary">
            <Logo customUrl={settings.logo_url} className="h-14 sm:h-16" />
          </Link>
          <div className="flex items-center justify-end gap-2 text-foreground sm:gap-3">
            <LangSwitch className="hidden sm:block" />
            <Link to="/cart" className="relative p-2 hover:text-primary" aria-label={tr("Cart", "السلة")}>
              <ShoppingBag className="size-5" />
              {ready && count > 0 && (
                <span className="absolute -top-0.5 -end-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-medium text-primary-foreground">
                  {count}
                </span>
              )}
            </Link>
          </div>
        </div>
        {open && (
          <nav className="flex flex-col gap-4 border-t border-border/70 px-6 py-5 text-base text-foreground md:hidden">
            {navLinks}
            <LangSwitch className="self-start" />
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-20 bg-primary text-primary-foreground">
        <div className="h-16 bg-cream" aria-hidden>
          <div className="h-full w-full bg-repeat-x" style={{ backgroundImage: `url(${pattern.url})`, backgroundSize: "auto 190%", backgroundPosition: "center" }} />
        </div>
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:grid-cols-3">
          <div>
            <Logo customUrl={null} className="h-24 text-cream" />
            <p className="mt-4 max-w-xs text-sm text-primary-foreground/75">{tr("From an Emirati home to the world.", "من دار إماراتية إلى العالم.")}</p>
            <p className="mt-2 text-sm tracking-wide text-gold">{tr(`Established in ${ESTABLISHED_YEAR}`, `تأسست عام ${ESTABLISHED_YEAR}`)}</p>
          </div>
          <div className="text-sm">
            <h2 className="text-lg text-gold">{tr("Shop", "تسوّق")}</h2>
            <ul className="mt-3 space-y-2 text-primary-foreground/85">
              <li>
                <Link to="/shop" className="hover:text-gold">{tr("All products", "كل المنتجات")}</Link>
              </li>
              {categories.map((c) => (
                <li key={c.id}>
                  <Link to="/shop" search={{ category: c.slug }} className="hover:text-gold">{pick(c, "name")}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="text-sm">
            <h2 className="text-lg text-gold">{tr("Contact", "تواصل معنا")}</h2>
            <ul className="mt-3 space-y-2 text-primary-foreground/85">
              {contact.phone && (
                <li>
                  <a href={`tel:${contact.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-2 hover:text-gold">
                    <Phone className="size-4" /> <span dir="ltr">{contact.phone}</span>
                  </a>
                </li>
              )}
              {contact.email && (
                <li>
                  <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 hover:text-gold">
                    <Mail className="size-4" /> {contact.email}
                  </a>
                </li>
              )}
              {whatsapp && (
                <li>
                  <a href={whatsapp} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-gold">
                    <WhatsAppIcon className="size-4" /> {tr("WhatsApp", "واتساب")}
                  </a>
                </li>
              )}
              {instagram && (
                <li>
                  <a href={instagram} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-gold">
                    <Instagram className="size-4" /> {tr("Instagram", "إنستغرام")}
                  </a>
                </li>
              )}
              {tiktok && (
                <li>
                  <a href={tiktok} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-gold">
                    <TikTokIcon className="size-4" /> {tr("TikTok", "تيك توك")}
                  </a>
                </li>
              )}
              {!contact.phone && !contact.email && !whatsapp && !instagram && !tiktok && <li className="text-primary-foreground/60">{tr("Made with care in the UAE.", "صُنع بعناية في الإمارات.")}</li>}
            </ul>
          </div>
        </div>
        <div className="border-t border-primary-foreground/15 px-4 py-4 text-center text-xs text-primary-foreground/60">
          © {new Date().getFullYear()} JA Chocolicious
        </div>
      </footer>

      <Mascot />
      {whatsapp && (
        <a
          href={whatsapp}
          target="_blank"
          rel="noreferrer"
          aria-label={tr("Chat with us on WhatsApp", "تواصلوا معنا عبر واتساب")}
          className="fixed bottom-4 end-4 z-30 flex size-14 items-center justify-center rounded-full bg-forest text-cream shadow-soft transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        >
          <WhatsAppIcon className="size-7" />
        </a>
      )}
    </div>
  );
}

export function Ornament({ className }: { className?: string }) {
  return (
    <div className={`ornament mx-auto max-w-xs ${className ?? ""}`} aria-hidden>
      <span />
    </div>
  );
}

/** `page` marks the title as the page's main heading. */
export function SectionTitle({ title, text, page }: { title: string; text?: string; page?: boolean }) {
  const Heading = page ? "h1" : "h2";
  return (
    <div className="mx-auto max-w-2xl text-center">
      <Heading className="text-3xl text-primary sm:text-4xl">{title}</Heading>
      <Ornament className="mt-4" />
      {text && <p className="mt-4 text-muted-foreground">{text}</p>}
    </div>
  );
}
