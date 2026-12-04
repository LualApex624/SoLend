// Every borrow position of the market, shared by the liquidation and risk views.
import useSWR from "swr";

import { fetchBorrowRecords } from "../chain/positions.ts";
import { useApp } from "./state.ts";

export function useBorrowRecords() {
  const { rpc, market } = useApp();
  return useSWR(["borrows", market.address], () => fetchBorrowRecords(rpc, market.address), {
    refreshInterval: 10_000,
  });
}
