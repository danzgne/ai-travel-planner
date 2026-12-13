import { z } from "zod";
import { defineTool, fail, id, ok } from "./define.ts";

export const getMenu = defineTool(
  "get_menu",
  z.strictObject({ place: id }),
  ({ data }, { place }) => {
    const found = data.place(place);
    if (!found) return fail(`get_menu: unknown place "${place}"`);
    return ok({
      place,
      items: found.menu.map(({ id, name, kind, priceVnd }) => ({ id, name, kind, priceVnd })),
    });
  },
);
