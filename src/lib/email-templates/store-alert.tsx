import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { brand, button, container, heading, main, paragraph } from "./brand";

// An alert to the shop owner: new order, payment received, order update or stock.
export interface StoreAlertProps {
  lang?: "en" | "ar";
  title?: string;
  detail?: string;
  url?: string;
}

function StoreAlert({ lang = "en", title = "", detail = "", url }: StoreAlertProps) {
  const ar = lang === "ar";
  return (
    <Html lang={lang} dir={ar ? "rtl" : "ltr"}>
      <Head />
      <Preview>{detail || title}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={brand}>JA Chocolicious</Text>
          <Heading style={heading}>{title}</Heading>
          {detail && <Text style={paragraph}>{detail}</Text>}
          {url && <Button href={url} style={button}>{ar ? "فتح في لوحة التحكم" : "Open in the dashboard"}</Button>}
        </Container>
      </Body>
    </Html>
  );
}

export const template = {
  component: StoreAlert,
  subject: (data) => String(data["title"] ?? "JA Chocolicious"),
  displayName: "Store alert (to you)",
  previewData: { lang: "en", title: "New order JA-1001", detail: "Mariam · AED 118", url: "https://jachocolicious.com/admin" },
} satisfies TemplateEntry;
