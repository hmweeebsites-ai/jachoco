/**
 * Head tags that let the owner add the dashboard to a phone home screen (an iPhone only delivers alerts to a site
 * added that way). Only the sign-in and dashboard pages carry them, so customers are never offered the admin app.
 */
export const ADMIN_APP_HEAD = {
  meta: [
    { name: "apple-mobile-web-app-capable", content: "yes" },
    { name: "apple-mobile-web-app-title", content: "JA Admin" },
    { name: "theme-color", content: "#5c0f1b" },
  ],
  links: [
    { rel: "manifest", href: "/admin.webmanifest" },
    { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
  ],
};
