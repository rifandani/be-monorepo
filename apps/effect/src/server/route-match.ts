import { FindMyWay } from "effect/http";

export const ROUTER_CONFIG: Partial<FindMyWay.RouterConfig> = {};

export type RouteMatch = (url: string) => boolean;

const METHOD = "GET";

export const matchRoutes = (
  paths: readonly FindMyWay.PathInput[]
): RouteMatch => {
  const router = FindMyWay.make<true>(ROUTER_CONFIG);

  for (const path of paths) {
    router.on(METHOD, path, true);
  }

  const findRoute = router.find.bind(router);

  return (url) => findRoute(METHOD, url) !== undefined;
};
