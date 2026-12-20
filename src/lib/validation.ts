// Validation for creating a request. Pure, so the same rules run in the
// browser (instant feedback) and in the route handler (authoritative).
import { PRIORITIES, SKILLS, type Priority, type Skill } from "./types";

export const TITLE_MIN = 3;
export const TITLE_MAX = 120;
export const EFFORT_MIN = 1;
export const EFFORT_MAX = 5;

export interface CreateRequestInput {
  title: string;
  priority: Priority;
  skill: Skill;
  effortPoints: number;
}

export type CreateRequestField = keyof CreateRequestInput;
export type FieldErrors = Partial<Record<CreateRequestField, string>>;

export type ValidationResult =
  | { ok: true; value: CreateRequestInput }
  | { ok: false; errors: FieldErrors };

export function validateTitle(value: unknown): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) {
    return "Title is required.";
  }
  const len = value.trim().length;
  if (len < TITLE_MIN || len > TITLE_MAX) {
    return `Title must be ${TITLE_MIN}–${TITLE_MAX} characters (currently ${len}).`;
  }
  return undefined;
}

export function validatePriority(value: unknown): string | undefined {
  if (value === undefined || value === null) return "Priority is required.";
  if (!PRIORITIES.includes(value as Priority)) {
    return "Priority must be 1, 2, or 3.";
  }
  return undefined;
}

export function validateSkill(value: unknown): string | undefined {
  if (value === undefined || value === null) return "Skill is required.";
  if (!SKILLS.includes(value as Skill)) {
    return `Skill must be one of: ${SKILLS.join(", ")}.`;
  }
  return undefined;
}

export function validateEffort(value: unknown): string | undefined {
  if (value === undefined || value === null) return "Effort points are required.";
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < EFFORT_MIN ||
    value > EFFORT_MAX
  ) {
    return `Effort points must be a whole number from ${EFFORT_MIN} to ${EFFORT_MAX}.`;
  }
  return undefined;
}

/** Validates a parsed JSON object. Types are strict: priority and
 * effortPoints must be JSON numbers, not numeric strings. */
export function validateCreateRequest(
  body: Record<string, unknown>,
): ValidationResult {
  const errors: FieldErrors = {};
  const title = validateTitle(body.title);
  const priority = validatePriority(body.priority);
  const skill = validateSkill(body.skill);
  const effort = validateEffort(body.effortPoints);
  if (title) errors.title = title;
  if (priority) errors.priority = priority;
  if (skill) errors.skill = skill;
  if (effort) errors.effortPoints = effort;

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      title: (body.title as string).trim(),
      priority: body.priority as Priority,
      skill: body.skill as Skill,
      effortPoints: body.effortPoints as number,
    },
  };
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
