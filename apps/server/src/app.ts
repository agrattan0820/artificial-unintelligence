import "./instrument";
import { pingDatabase } from "database";
import { buildServer } from "./server";

const server = buildServer();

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
});
