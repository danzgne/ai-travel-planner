import { Router } from "express";
import { z } from "zod";
import { formatClock, parseClock, WEEKDAYS } from "../data/time.ts";
import type { Dataset, Place } from "../data/dataset.ts";
import { sendNotFound, sendProblem } from "../problems.ts";
import { isCandidate, searchPlaces } from "./search.ts";

const querySchema = z
  .object({
    type: z.string().min(1).optional(),
    district: z.string().min(1).optional(),
    setting: z.enum(["indoor", "outdoor"]).optional(),
    day: z.enum(WEEKDAYS).optional(),
    time: z
      .string()
      .refine((value) => value !== "24:00" && parseClock(value) !== null, "must be HH:MM")
      .optional(),
    priceLevel: z
      .string()
      .regex(/^[1-4]$/, "must be an integer from 1 to 4")
      .transform(Number)
      .optional(),
  })
  .superRefine((query, ctx) => {
    if (query.time !== undefined && query.day === undefined) {
      ctx.addIssue({ code: "custom", path: ["day"], message: "is required with time" });
    }
  });

function base(place: Place) {
  return {
    id: place.id,
    name: place.name,
    nameEn: place.nameEn,
    category: place.category,
    district: place.district,
    setting: place.setting,
    priceLevel: place.priceLevel,
    ticketPriceVnd: place.ticketPriceVnd,
    lat: place.lat,
    lon: place.lon,
    candidate: isCandidate(place),
  };
}

const summary = (place: Place) => ({ ...base(place), image: place.images[0] ?? null });

function detail(place: Place) {
  return {
    ...base(place),
    categoryVi: place.categoryVi,
    address: place.address,
    description: place.description,
    typicalDurationMin: place.typicalDurationMin,
    interests: place.interests,
    hours: place.hours
      ? Object.fromEntries(
          WEEKDAYS.map((day) => [
            day,
            place.hours?.[day].map((p) => [formatClock(p.opens), formatClock(p.closes)]),
          ]),
        )
      : null,
    hoursNote: place.hoursNote,
    images: place.images,
    menu: place.menu.map(({ id, name, kind, priceVnd }) => ({ id, name, kind, priceVnd })),
  };
}

export function placesRouter(data: Dataset) {
  const router = Router();

  router.get("/places", (req, res) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      const errors = parsed.error.issues.map((issue) => ({
        pointer: `/query/${issue.path.join("/")}`,
        detail: `${issue.path.join("/")} ${issue.message}`,
      }));
      sendProblem(res, "validation", "The query string is not valid.", { errors });
      return;
    }
    const { day, time, ...rest } = parsed.data;
    const minute = time === undefined ? null : parseClock(time);
    const places = searchPlaces(data, {
      ...rest,
      ...(day && minute !== null ? { openAt: { day, minute } } : {}),
    });
    res.json({ places: places.map(summary) });
  });

  router.get("/places/:placeId", (req, res) => {
    const place = data.place(req.params.placeId);
    if (place) res.json(detail(place));
    else sendNotFound(res);
  });

  return router;
}
