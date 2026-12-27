import { pingDatabase } from "database";
import { restorePendingDisconnects } from "./handlers/connection.handler";
import { buildServer } from "./server";

const { server, io } = buildServer();

const port = Number.parseInt(process.env.PORT ?? "8080");

server.listen(port, () => {
  console.log(`listening on *:${String(port)}`);

  void pingDatabase()
    .then(() => {
      console.log("Connected to PostgreSQL database!");
    })
    .catch((error: unknown) => {
      console.error("Failed to connect to PostgreSQL database!", error);
    });

  void restorePendingDisconnects(io).catch((error: unknown) => {
    console.error("Failed to restore pending disconnects", error);
  });
});
