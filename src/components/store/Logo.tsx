import logo from "@/assets/logo.png.asset.json";
import { cn } from "@/lib/utils";

export const DEFAULT_LOGO_URL = logo.url;

/**
 * The JA Chocolicious logo. The built-in artwork takes the surrounding text colour
 * (burgundy on cream, cream on burgundy); a logo the admin uploads is shown as it is.
 */
export function Logo({ customUrl, className }: { customUrl?: string | null; className?: string }) {
  if (customUrl) {
    return <img src={customUrl} alt="JA Chocolicious" className={cn("h-16 w-auto object-contain", className)} />;
  }
  return (
    <span
      role="img"
      aria-label="JA Chocolicious"
      className={cn("block aspect-[798/930] h-16 bg-current", className)}
      style={{ maskImage: `url(${logo.url})`, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }}
    />
  );
}
