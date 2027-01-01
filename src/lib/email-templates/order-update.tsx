import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { brand, button, container, heading, main, paragraph } from "./brand";

// Tells a customer about their own order. It carries no text the visitor typed.
export interface OrderUpdateProps {
  lang?: "en" | "ar";
  title?: string;
  line?: string;
  total?: string;
  url?: string;
}

function OrderUpdate({ lang = "en", title = "JA Chocolicious", line = "", total = "", url }: OrderUpdateProps) {
  const ar = lang === "ar";
  return (
    <Html lang={lang} dir={ar ? "rtl" : "ltr"}>
      <Head />
      <Preview>{line}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={brand}>JA Chocolicious</Text>
          <Heading style={heading}>{title}</Heading>
          <Text style={paragraph}>{line}</Text>
          {total && <Text style={paragraph}>{ar ? "الإجمالي:" : "Total:"} {total}</Text>}
          {url && <Button href={url} style={button}>{ar ? "عرض الطلب وحالة الدفع" : "View your order and payment status"}</Button>}
        </Container>
      </Body>
    </Html>
  );
}

export const template = {
  component: OrderUpdate,
  subject: (data) => String(data["title"] ?? "JA Chocolicious"),
  displayName: "Order update (to customers)",
  previewData: { lang: "en", title: "JA Chocolicious — order JA-1001", line: "Your order is confirmed.", total: "AED 118", url: "https://jachocolicious.com" },
} satisfies TemplateEntry;
