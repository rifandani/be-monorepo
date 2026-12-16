import { once } from "node:events";
import type { Server } from "node:http";

import { Predicate } from "effect";

export const listenOnFreePort = async (server: Server): Promise<number> => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();

  if (address === null || Predicate.isString(address)) {
    throw new Error("the server has no port");
  }

  return address.port;
};
