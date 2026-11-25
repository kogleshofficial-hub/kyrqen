import { z } from "zod";

export const TradeTransportModeSchema = z.enum([
  "sea",
  "inland_waterway",
  "air",
  "road",
  "rail",
  "multimodal"
]);

export const WeightUnitSchema = z.enum(["kg", "lb", "mt", "ton"]);

export const ContainerTypeSchema = z.enum(["20GP", "40GP", "40HC"]);

export const IncotermCodeSchema = z.enum([
  "EXW",
  "FCA",
  "FAS",
  "FOB",
  "CFR",
  "CIF",
  "CPT",
  "CIP",
  "DAP",
  "DPU",
  "DDP"
]);

export const NamedPlaceKindSchema = z.enum(["place", "port"]);

export const WeightMeasurementSchema = z.object({
  value: z.number().finite().positive().max(1_000_000_000),
  unit: WeightUnitSchema
}).strict();

export const ContainerPlanLineSchema = z.object({
  type: ContainerTypeSchema,
  quantity: z.number().int().min(1).max(10_000)
}).strict();

export const IncotermDeclarationSchema = z.object({
  code: z.string().trim().toUpperCase().length(3),
  version: z.string().trim().optional(),
  namedPlace: z.string().trim().max(200).optional(),
  namedPlaceKind: NamedPlaceKindSchema.optional()
}).strict();

export const HSCodeComparisonSchema = z.object({
  itemReference: z.string().trim().min(1).max(120),
  sourceDocument: z.string().trim().min(1).max(160),
  code: z.string().trim().min(1).max(24)
}).strict();

/**
 * Input contract for deterministic shipment physics and trade-data checks.
 * The schema validates shape and safe numeric bounds; domain rules are reported
 * by tradeValidator.ts so callers receive explainable findings rather than throws.
 */
export const TradeValidationInputSchema = z.object({
  transportMode: TradeTransportModeSchema.optional(),
  containerNumbers: z.array(z.string().trim().min(1).max(32)).max(100).default([]),
  containerPlan: z.array(ContainerPlanLineSchema).max(100).default([]),
  grossWeight: WeightMeasurementSchema.optional(),
  netWeight: WeightMeasurementSchema.optional(),
  volumeCbm: z.number().finite().min(0).max(1_000_000_000).optional(),
  originUnlocode: z.string().trim().min(1).max(16).optional(),
  destinationUnlocode: z.string().trim().min(1).max(16).optional(),
  incoterms: IncotermDeclarationSchema.optional(),
  hsCodes: z.array(z.string().trim().min(1).max(24)).max(500).default([]),
  hsCodeComparisons: z.array(HSCodeComparisonSchema).max(2_000).default([])
}).strict();

export type TradeTransportMode = z.infer<typeof TradeTransportModeSchema>;
export type WeightUnit = z.infer<typeof WeightUnitSchema>;
export type ContainerType = z.infer<typeof ContainerTypeSchema>;
export type IncotermCode = z.infer<typeof IncotermCodeSchema>;
export type TradeValidationInput = z.infer<typeof TradeValidationInputSchema>;
