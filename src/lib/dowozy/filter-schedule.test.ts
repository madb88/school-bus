import { describe, expect, it } from "vitest";
import type { ChildLessonPlan } from "@/lib/child-schedule/types";
import { collectPlaces, countVisibleTrips, filterSchedule } from "./filter-schedule";
import type { Schedule } from "./types";

const schedule: Schedule = {
  sourceUrl: "https://example.test",
  fetchedAt: "2026-09-22T10:00:00.000Z",
  title: "Test",
  periodLabel: "wrzesień 2026",
  pickups: [
    {
      name: "Kierowca A",
      kind: "driver",
      courses: [
        {
          label: "I kurs",
          note: "od poniedziałku do czwartku",
          stops: [
            { time: "7:10", places: ["Zatonie", "Marzęcin"] },
            { time: "7:30", places: ["Ługowo"] },
          ],
        },
        {
          label: "II kurs",
          stops: [{ time: "7:45", places: ["Sucha"] }],
        },
      ],
    },
  ],
  dropoffsByDate: [
    {
      dateLabel: "Poniedziałek, 7 września",
      driver: "Kierowca A",
      runs: [
        { time: "14:00", places: ["Zatonie", "Marzęcin"] },
        { time: "14:20", places: ["Ługowo"] },
      ],
    },
  ],
  dropoffsWeekday: [],
};

const lessonPlan: ChildLessonPlan = {
  place: "Zatonie",
  days: {
    1: { start: "08:00", end: "13:30" },
  },
};

describe("collectPlaces", () => {
  it("returns unique sorted places", () => {
    expect(collectPlaces(schedule)).toEqual([
      "Ługowo",
      "Marzęcin",
      "Sucha",
      "Zatonie",
    ]);
  });
});

describe("filterSchedule", () => {
  it("filters pickups by place", () => {
    const filtered = filterSchedule(schedule, {
      place: "Zatonie",
      direction: "pickups",
      dateFilter: "all",
      lessonPlan,
      matchLessonPlan: false,
      now: new Date("2026-09-07T06:00:00+02:00"),
    });

    expect(filtered.pickups).toHaveLength(1);
    expect(filtered.pickups[0].courses).toHaveLength(1);
    expect(filtered.pickups[0].courses[0].stops[0].places).toEqual(["Zatonie"]);
    expect(filtered.dropoffsByDate).toHaveLength(0);
  });

  it("matches lesson windows for pickups and dropoffs", () => {
    const filtered = filterSchedule(schedule, {
      place: "Zatonie",
      direction: "all",
      dateFilter: "today",
      lessonPlan,
      matchLessonPlan: true,
      lessonMatchWindowMin: 90,
      now: new Date("2026-09-07T06:00:00+02:00"),
    });

    expect(countVisibleTrips(filtered)).toBeGreaterThan(0);
    expect(filtered.pickups[0]?.courses[0]?.stops[0]?.time).toBe("7:10");
    expect(filtered.dropoffsByDate[0]?.runs[0]?.time).toBe("14:00");
  });

  it("hides Friday-only-violating mon–thu courses on Friday", () => {
    const filtered = filterSchedule(schedule, {
      place: null,
      direction: "pickups",
      dateFilter: "today",
      lessonPlan: { place: null, days: {} },
      matchLessonPlan: false,
      now: new Date("2026-09-11T06:00:00+02:00"), // Friday
    });

    const labels = filtered.pickups.flatMap((block) =>
      block.courses.map((course) => course.label),
    );
    expect(labels).toEqual(["II kurs"]);
  });

  it("filters courses by the days the backend sent, over the note", () => {
    const withDays: Schedule = {
      ...schedule,
      pickups: [
        {
          ...schedule.pickups[0],
          courses: [
            { ...schedule.pickups[0].courses[0], days: [1, 2, 4, 5] },
            schedule.pickups[0].courses[1],
          ],
        },
      ],
    };
    const labelsOn = (now: string) =>
      filterSchedule(withDays, {
        place: null,
        direction: "pickups",
        dateFilter: "today",
        lessonPlan: { place: null, days: {} },
        matchLessonPlan: false,
        now: new Date(now),
      }).pickups.flatMap((block) => block.courses.map((course) => course.label));

    expect(labelsOn("2026-09-09T06:00:00+02:00")).toEqual(["II kurs"]); // Wednesday
    expect(labelsOn("2026-09-11T06:00:00+02:00")).toEqual(["I kurs", "II kurs"]); // Friday
  });

  it("filters by multiple places", () => {
    const filtered = filterSchedule(schedule, {
      places: ["Zatonie", "Ługowo"],
      direction: "pickups",
      dateFilter: "all",
      matchLessonPlan: false,
      now: new Date("2026-09-07T06:00:00+02:00"),
    });

    const stopPlaces = filtered.pickups.flatMap((block) =>
      block.courses.flatMap((course) =>
        course.stops.flatMap((stop) => stop.places),
      ),
    );
    expect(stopPlaces.sort()).toEqual(["Zatonie", "Ługowo"].sort());
  });

  it("OR-matches multiple plans and annotates labels", () => {
    const filtered = filterSchedule(schedule, {
      places: null,
      direction: "pickups",
      dateFilter: "today",
      matchLessonPlan: true,
      matchPlans: [
        {
          label: "Ania",
          place: "Zatonie",
          days: { 1: { start: "08:00", end: "13:30" } },
        },
        {
          label: "Bartek",
          place: "Ługowo",
          days: { 1: { start: "08:00", end: "13:30" } },
        },
      ],
      lessonMatchWindowMin: 90,
      now: new Date("2026-09-07T06:00:00+02:00"),
    });

    const stops = filtered.pickups.flatMap((block) =>
      block.courses.flatMap((course) => course.stops),
    );
    expect(stops.length).toBeGreaterThanOrEqual(2);
    const labels = stops.flatMap(
      (stop) => (stop as { planLabels?: string[] }).planLabels ?? [],
    );
    expect(labels).toContain("Ania");
    expect(labels).toContain("Bartek");
  });

  it("does not annotate plan labels when only one plan matches", () => {
    const filtered = filterSchedule(schedule, {
      places: null,
      direction: "pickups",
      dateFilter: "today",
      matchLessonPlan: true,
      matchPlans: [
        {
          label: "Ania",
          place: "Zatonie",
          days: { 1: { start: "08:00", end: "13:30" } },
        },
      ],
      lessonMatchWindowMin: 90,
      now: new Date("2026-09-07T06:00:00+02:00"),
    });

    const stops = filtered.pickups.flatMap((block) =>
      block.courses.flatMap((course) => course.stops),
    );
    expect(stops.length).toBeGreaterThan(0);
    for (const stop of stops) {
      expect((stop as { planLabels?: string[] }).planLabels).toBeUndefined();
    }
  });

  it("annotates a single active plan when includePlanLabels is forced on", () => {
    const filtered = filterSchedule(schedule, {
      places: null,
      direction: "pickups",
      dateFilter: "today",
      matchLessonPlan: true,
      includePlanLabels: true,
      matchPlans: [
        {
          label: "Ania",
          place: "Zatonie",
          days: { 1: { start: "08:00", end: "13:30" } },
        },
      ],
      lessonMatchWindowMin: 90,
      now: new Date("2026-09-07T06:00:00+02:00"),
    });

    const labels = filtered.pickups.flatMap((block) =>
      block.courses.flatMap((course) =>
        course.stops.flatMap(
          (stop) => (stop as { planLabels?: string[] }).planLabels ?? [],
        ),
      ),
    );
    expect(labels).toContain("Ania");
  });
});
