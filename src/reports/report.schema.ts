import { z } from "zod";

export const salesReportQuerySchema = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ["from"],
    message: "from no puede ser posterior a to",
  });

export type SalesReportQuery = z.infer<typeof salesReportQuerySchema>;
