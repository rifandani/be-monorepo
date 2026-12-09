import { z } from "zod";

export const capacitySchema = z.coerce
  .number()
  .int()
  .positive()
  .brand<"Capacity">();

export type Capacity = z.infer<typeof capacitySchema>;
