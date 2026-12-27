import { describe, expect, test } from "@jest/globals";

import { socket } from "./socket";

describe("socket client options", () => {
  test("uses websocket-only transport and sends cookies", () => {
    expect(socket.io.opts.transports).toEqual(["websocket"]);
    expect(socket.io.opts.withCredentials).toBe(true);
  });
});
