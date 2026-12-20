"use client";

import { useState, type FormEvent } from "react";
import { PRIORITY_LABELS, SKILLS, type RequestView } from "@/lib/types";
import {
  EFFORT_MAX,
  EFFORT_MIN,
  TITLE_MAX,
  validateCreateRequest,
  type CreateRequestField,
  type FieldErrors,
} from "@/lib/validation";

interface Values {
  title: string;
  priority: string;
  skill: string;
  effortPoints: string;
}

const EMPTY: Values = { title: "", priority: "", skill: "", effortPoints: "" };

/** Converts form strings to the JSON shape the API expects. Blank selects
 * become undefined so they fail validation as "required". */
function toPayload(v: Values) {
  return {
    title: v.title,
    priority: v.priority === "" ? undefined : Number(v.priority),
    skill: v.skill === "" ? undefined : v.skill,
    effortPoints: v.effortPoints === "" ? undefined : Number(v.effortPoints),
  };
}

function clientErrors(v: Values): FieldErrors {
  const result = validateCreateRequest(toPayload(v));
  return result.ok ? {} : result.errors;
}

export default function CreateRequestForm({
  onCreated,
}: {
  onCreated: (r: RequestView) => void | Promise<void>;
}) {
  const [values, setValues] = useState<Values>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<CreateRequestField, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const errors = clientErrors(values);

  function errorFor(field: CreateRequestField) {
    return serverErrors[field] ?? (touched[field] ? errors[field] : undefined);
  }

  function update(field: CreateRequestField, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setServerErrors((e) => ({ ...e, [field]: undefined }));
    setSuccess(null);
  }

  function blur(field: CreateRequestField) {
    setTouched((t) => ({ ...t, [field]: true }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccess(null);
    setTouched({ title: true, priority: true, skill: true, effortPoints: true });
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toPayload(values)),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 422 && data?.fieldErrors) {
        setServerErrors(data.fieldErrors);
        return;
      }
      if (!res.ok) {
        setFormError(data?.error ?? `Could not create the request (HTTP ${res.status}).`);
        return;
      }
      const created = data.request as RequestView;
      setValues(EMPTY);
      setTouched({});
      setServerErrors({});
      setSuccess(`Created ${created.id}. It is in the queue.`);
      await onCreated(created);
    } catch {
      setFormError("Could not reach the server. Check that it is running and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const titleLen = values.title.trim().length;

  return (
    <form onSubmit={submit} noValidate className="form">
      <div className="field">
        <label htmlFor="title">Title</label>
        <input
          id="title"
          type="text"
          value={values.title}
          maxLength={TITLE_MAX + 20}
          placeholder="e.g. Checkout page returns 500"
          onChange={(e) => update("title", e.target.value)}
          onBlur={() => blur("title")}
          aria-invalid={!!errorFor("title")}
          aria-describedby="title-hint title-error"
        />
        <div className="field-foot">
          <span id="title-error" className="error">{errorFor("title")}</span>
          <span id="title-hint" className={`subtle small ${titleLen > TITLE_MAX ? "over" : ""}`}>
            {titleLen}/{TITLE_MAX}
          </span>
        </div>
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor="priority">Priority</label>
          <select
            id="priority"
            value={values.priority}
            onChange={(e) => update("priority", e.target.value)}
            onBlur={() => blur("priority")}
            aria-invalid={!!errorFor("priority")}
            aria-describedby="priority-error"
          >
            <option value="">Select…</option>
            {([1, 2, 3] as const).map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
          <span id="priority-error" className="error">{errorFor("priority")}</span>
        </div>

        <div className="field">
          <label htmlFor="skill">Skill</label>
          <select
            id="skill"
            value={values.skill}
            onChange={(e) => update("skill", e.target.value)}
            onBlur={() => blur("skill")}
            aria-invalid={!!errorFor("skill")}
            aria-describedby="skill-error"
          >
            <option value="">Select…</option>
            {SKILLS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <span id="skill-error" className="error">{errorFor("skill")}</span>
        </div>
      </div>

      <div className="field">
        <label htmlFor="effort">Effort points</label>
        <input
          id="effort"
          type="number"
          inputMode="numeric"
          min={EFFORT_MIN}
          max={EFFORT_MAX}
          step={1}
          placeholder={`${EFFORT_MIN}–${EFFORT_MAX}`}
          value={values.effortPoints}
          onChange={(e) => update("effortPoints", e.target.value)}
          onBlur={() => blur("effortPoints")}
          aria-invalid={!!errorFor("effortPoints")}
          aria-describedby="effort-error"
        />
        <span id="effort-error" className="error">{errorFor("effortPoints")}</span>
      </div>

      {formError && (
        <p className="form-msg form-msg-error" role="alert">
          {formError}
        </p>
      )}
      {success && (
        <p className="form-msg form-msg-success" role="status">
          {success}
        </p>
      )}

      <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
        {submitting && <span className="spinner" aria-hidden />}
        {submitting ? "Creating…" : "Create request"}
      </button>
    </form>
  );
}
