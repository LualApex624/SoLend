// Decoders for the two accounts that have no generated client: the Pyth price update,
// which the demo oracle writes in the same layout, and the clock sysvar.
import {
  fixDecoderSize,
  getAddressDecoder,
  getBytesDecoder,
  getI32Decoder,
  getI64Decoder,
  getU64Decoder,
  getU8Decoder,
  type Address,
  type ReadonlyUint8Array,
} from "@solana/kit";

import type { OracleQuote } from "../math/oracle.ts";
import { AppError } from "../appError.ts";

// First 8 bytes of sha256("account:PriceUpdateV2").
const DISCRIMINATOR = [34, 241, 35, 99, 157, 126, 244, 205];
const WRITE_AUTHORITY_END = 8 + 32;
const PARTIAL = 0;
const FULL = 1;
const CLOCK_TIMESTAMP_OFFSET = 32;

export interface PriceUpdate extends OracleQuote {
  /** Who wrote the update. For the demo oracle, the only key able to replace it. */
  writeAuthority: Address;
  feedId: ReadonlyUint8Array;
}

export function decodePriceUpdate(data: ReadonlyUint8Array): PriceUpdate {
  const isPriceUpdate = DISCRIMINATOR.every((byte, index) => data[index] === byte);
  const variant = data[WRITE_AUTHORITY_END];
  if (!isPriceUpdate || (variant !== PARTIAL && variant !== FULL)) {
    throw new AppError("This is not a price account.");
  }
  // The partial variant carries a signature count after its tag.
  let offset = WRITE_AUTHORITY_END + (variant === PARTIAL ? 1 + getU8Decoder().fixedSize : 1);
  const read = <T>(decoder: { fixedSize: number; decode: (d: ReadonlyUint8Array, o: number) => T }) => {
    const value = decoder.decode(data, offset);
    offset += decoder.fixedSize;
    return value;
  };
  const feedId = read(fixDecoderSize(getBytesDecoder(), 32));
  const price = read(getI64Decoder());
  const confidence = read(getU64Decoder());
  const exponent = read(getI32Decoder());
  const publishTime = read(getI64Decoder());
  return {
    writeAuthority: getAddressDecoder().decode(data, 8),
    feedId,
    price,
    confidence,
    exponent,
    publishTime,
    fullyVerified: variant === FULL,
  };
}

export function decodeClockTime(data: ReadonlyUint8Array): bigint {
  return getI64Decoder().decode(data, CLOCK_TIMESTAMP_OFFSET);
}
