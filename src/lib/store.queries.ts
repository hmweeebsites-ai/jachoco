import { queryOptions } from "@tanstack/react-query";
import { getStoreData } from "./store.functions";

/** Everything the shop pages show: settings, categories, products and delivery zones. */
export const storeQuery = queryOptions({
  queryKey: ["store"],
  queryFn: () => getStoreData(),
  staleTime: 30_000,
});
