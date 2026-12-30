import type { MouseEvent } from "react";

/** A quick tap aimed at Replay can land on Next when the answer appears. */
export function followUpTap(event: MouseEvent, answeredAt?: number) {
  return (
    answeredAt !== undefined &&
    event.detail > 0 &&
    (!("pointerType" in event.nativeEvent) ||
      event.nativeEvent.pointerType !== "mouse") &&
    performance.now() - answeredAt < 350
  );
}
