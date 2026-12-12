"use client";

import { ArrowRight, Check, PencilSimple, SlidersHorizontal } from "@phosphor-icons/react";
import type { Intent, PreferenceControl, PreferenceSchema, PreferenceValue, PreferenceValues } from "@/lib/contracts";
import { dedupePreferenceControls } from "@/components/lib/journey";

function AdaptiveControl({ control, value, change }: {
  control: PreferenceControl; value?: PreferenceValue; change: (value: PreferenceValue | undefined) => void;
}) {
  const label = <>{control.label}{control.required && <span className="muted"> (required)</span>}</>;
  const stringValue = typeof value === "string" ? value : "";
  if (control.type === "select" || control.type === "multi_select") {
    const multi = control.type === "multi_select";
    const selected = Array.isArray(value) ? value : [];
    return (
      <fieldset className="stack">
        <legend className="field-label">{label}</legend>
        <div className={multi ? "row" : "row preference-segments"}>
          {control.options.map((option) => (
            <label className="option-pill" key={option.value}>
              <input type={multi ? "checkbox" : "radio"} name={multi ? undefined : `control-${control.id}`} value={option.value}
                checked={multi ? selected.includes(option.value) : stringValue === option.value} required={!multi && control.required}
                onChange={(event) => change(multi
                  ? event.target.checked ? [...selected, option.value] : selected.filter((item) => item !== option.value)
                  : option.value)} />
              <span className="chip"><Check size={14} aria-hidden="true" />{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (control.type === "toggle") {
    return (
      <fieldset className="stack">
        <legend className="field-label">{label}</legend>
        <div className="row preference-segments">
          {[true, false].map((option) => (
            <label className="option-pill" key={String(option)}>
              <input type="radio" name={`control-${control.id}`} required={control.required} checked={value === option} onChange={() => change(option)} />
              <span className="chip"><Check size={14} aria-hidden="true" />{option ? "Yes" : "No"}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (control.type === "number") {
    return (
      <label className="field-label">
        <span>{label}{control.unit && ` · ${control.unit}`}</span>
        <input className="field" type="number" value={typeof value === "number" ? value : ""} min={control.min}
          max={control.max} step={control.step ?? "any"} required={control.required}
          onChange={(event) => change(event.target.value === "" ? undefined : event.target.valueAsNumber)} />
      </label>
    );
  }
  if (control.type === "text" || control.type === "date") {
    return (
      <label className="field-label">{label}
        <input className="field" type={control.type} value={stringValue} placeholder={control.placeholder}
          required={control.required} onChange={(event) => change(event.target.value || undefined)} />
      </label>
    );
  }
  return null;
}

function knownValue(control: PreferenceControl, value: PreferenceValue) {
  if (control.type === "select" || control.type === "multi_select") {
    return (Array.isArray(value) ? value : [value])
      .map((item) => control.options.find((option) => option.value === item)?.label ?? item)
      .join(", ");
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return control.type === "number" && control.unit ? `${value} ${control.unit}` : String(value);
}

export function AdaptivePreferences({ intent, schema, preferences, answers, onPreference, onAnswer, onStart, busy, error }: {
  intent: Intent; schema: PreferenceSchema; preferences: PreferenceValues; answers: PreferenceValues;
  onPreference: (id: string, value: PreferenceValue | undefined) => void; onAnswer: (id: string, value: string) => void;
  onStart: (skipOptional: boolean) => void; busy: boolean; error?: string;
}) {
  const { controls, clarifications } = dedupePreferenceControls(schema, intent.clarifications);
  const missingMultiSelect = controls.some((control) => {
    const value = preferences[control.id];
    return control.required && control.type === "multi_select" && (!Array.isArray(value) || value.length === 0);
  });
  const prefilled = controls.flatMap((control) => {
    const value = intent.preferences[control.id] ?? intent.constraints[control.id];
    return value === undefined || value === "" || (Array.isArray(value) && !value.length) ? [] : [{ control, value }];
  });
  return (
    <form className="panel stack preferences" onSubmit={(event) => {
      event.preventDefault();
      if (missingMultiSelect) return;
      const submit = event.nativeEvent;
      const skipOptional = submit instanceof SubmitEvent && submit.submitter?.getAttribute("value") === "skip-optional";
      const invalidRequired = skipOptional && event.currentTarget.querySelector<HTMLInputElement>("input:required:invalid");
      if (invalidRequired && !invalidRequired.reportValidity()) return;
      onStart(skipOptional);
    }}>
      <div className="row"><SlidersHorizontal size={19} className="accent-text" /> <span className="eyebrow">Make it yours</span></div>
      <h2 className="section-heading">Set the direction.</h2>
      {intent.context && <p className="muted">{intent.context}</p>}
      {prefilled.length > 0 && <div className="prefilled-preferences stack">
        <h3 className="eyebrow">Already from your request</h3>
        <div className="row">
          {prefilled.map(({ control, value }) => <button key={control.id} className="chip" type="button"
            aria-label={`Edit ${knownValue(control, value)}`}
            onClick={(event) => {
              const group = event.currentTarget.form?.querySelector<HTMLElement>(`#${CSS.escape(`preference-${control.id}`)}`);
              (group?.querySelector<HTMLInputElement>("input:checked") ?? group?.querySelector<HTMLInputElement>("input"))?.focus();
            }}>
            <PencilSimple size={14} aria-hidden="true" />{knownValue(control, value)}
          </button>)}
        </div>
      </div>}
      {clarifications.map((clarification) => (
        <fieldset className="stack" key={clarification.id}>
          <legend className="field-label">{clarification.question}</legend>
          <div className="row">
            {clarification.options.map((option) => (
              <label className="option-pill" key={option.value}>
                <input type="radio" name={`answer-${clarification.id}`} value={option.value}
                  checked={answers[clarification.id] === option.value} onChange={() => onAnswer(clarification.id, option.value)} />
                <span className="chip"><Check size={14} aria-hidden="true" />{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {controls.map((control) => <div className="preference-group" key={control.id} id={`preference-${control.id}`}>
        <AdaptiveControl control={control} value={preferences[control.id]}
          change={(value) => onPreference(control.id, value)} />
      </div>)}
      {controls.length === 0 && clarifications.length === 0 && <p className="muted">No additional preferences are needed for this search.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="sticky-actions row">
        <button className="pill primary" disabled={busy || missingMultiSelect}>{busy ? "Updating direction…" : "Start Discovery"} <ArrowRight size={18} /></button>
        {(clarifications.length > 0 || controls.some(({ required }) => !required)) &&
          <button type="submit" value="skip-optional" formNoValidate className="pill" disabled={busy || missingMultiSelect}>Skip optional questions</button>}
      </div>
    </form>
  );
}
