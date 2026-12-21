import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { createOwner, loadOrderByToken, loadStoreData, ownerExists, placeOrder, quoteOrder, saveCustomerLogo } from "./store.server";
import { MIN_PASSWORD_LENGTH } from "./owner";
import { LOGO_MAX_BYTES, checkoutSchema, orderSchema } from "./checkout-schema";

export const getStoreData = createServerFn({ method: "GET" }).handler(async () => loadStoreData());

export const getQuote = createServerFn({ method: "POST" })
  .inputValidator((d) => checkoutSchema.parse(d))
  .handler(async ({ data }) => quoteOrder(data));

export const submitOrder = createServerFn({ method: "POST" })
  .inputValidator((d) => orderSchema.parse(d))
  .handler(async ({ data }) => placeOrder(data, getRequestHeader("origin") ?? null));

export const getOrder = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ token: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => loadOrderByToken(data.token));

export const getOwnerExists = createServerFn({ method: "GET" }).handler(async () => ownerExists());

export const setupOwner = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().min(MIN_PASSWORD_LENGTH).max(72) }).parse(d))
  .handler(async ({ data }) => createOwner(data.password));

/** A customer attaches their logo to a custom tray before ordering. */
export const uploadCustomerLogo = createServerFn({ method: "POST" })
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("Invalid upload");
    const file = d.get("file");
    if (!(file instanceof File)) throw new Error("Invalid upload");
    return { file };
  })
  .handler(async ({ data }) => saveCustomerLogo(data.file, LOGO_MAX_BYTES));
