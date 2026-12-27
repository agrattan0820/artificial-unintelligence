import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import { connectionSocketHandlers } from "./connection.handler";
import { roomSocketHandlers } from "./room.handler";
import { gameSocketHandlers } from "./game.handler";
import { generationSocketHandlers } from "./generation.handler";
import { voteSocketHandlers } from "./vote.handler";

export function registerSocketHandlers(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  connectionSocketHandlers(io, socket);
  roomSocketHandlers(io, socket);
  gameSocketHandlers(io, socket);
  generationSocketHandlers(io, socket);
  voteSocketHandlers(io, socket);
}
