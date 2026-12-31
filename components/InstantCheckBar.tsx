"use client";

import { useMemo, useState, type FormEvent } from "react";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import {
  reconcileGrossAndNetWeight,
  type WeightUnit
} from "@/lib/compliance/weightReconciler";
import styles from "./InstantCheckBar.module.css";

type WeightCheck =
  | { state: "empty" }
  | { state: "incomplete" }
  | { state: "invalid" }
  | { state: "valid"; grossKg: number; netKg: number; packagingKg: number }
  | { state: "exceeds"; excessKg: number };

const weightUnits: WeightUnit[] = ["KG", "LB", "MT"];
const LB_PER_KG = 2.20462262185;

function formatValue(value: number, maximumFractionDigits = 3): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits,
    minimumFractionDigits: 0
  }).format(value);
}

function formatAllUnits(kg: number): string {
  return formatValue(kg) + " KG  ·  " +
    formatValue(kg * LB_PER_KG) + " LB  ·  " +
    formatValue(kg / 1000, 6) + " MT";
}

export function InstantCheckBar() {
  const [containerNumber, setContainerNumber] = useState("");
  const [grossWeight, setGrossWeight] = useState("");
  const [grossUnit, setGrossUnit] = useState<WeightUnit>("KG");
  const [netWeight, setNetWeight] = useState("");
  const [netUnit, setNetUnit] = useState<WeightUnit>("KG");
  const [hasRun, setHasRun] = useState(false);

  const containerResult = useMemo(
    () => containerNumber.trim() ? validateISO6346ContainerNumber(containerNumber) : null,
    [containerNumber]
  );

  const weightResult = useMemo<WeightCheck>(() => {
    if (!grossWeight.trim() && !netWeight.trim()) return { state: "empty" };
    if (!grossWeight.trim() || !netWeight.trim()) return { state: "incomplete" };

    const gross = Number(grossWeight);
    const net = Number(netWeight);
    if (!Number.isFinite(gross) || gross < 0 || !Number.isFinite(net) || net < 0) {
      return { state: "invalid" };
    }

    const result = reconcileGrossAndNetWeight({ gross, grossUnit, net, netUnit });
    return result.isConsistent
      ? {
          state: "valid",
          grossKg: result.grossKg,
          netKg: result.netKg,
          packagingKg: result.packagingKg
        }
      : { state: "exceeds", excessKg: result.netKg - result.grossKg };
  }, [grossWeight, grossUnit, netWeight, netUnit]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHasRun(true);
  }

  function setPreset(
    preset: "invalid-container" | "valid-container" | "weight-conflict"
  ) {
    if (preset === "invalid-container") {
      setContainerNumber("MSKU9048215");
      setGrossWeight("");
      setNetWeight("");
      setGrossUnit("KG");
      setNetUnit("KG");
    } else if (preset === "valid-container") {
      // CMAU1234564 is the valid ISO 6346 example. CMAU1234565 calculates to 4.
      setContainerNumber("CMAU1234564");
      setGrossWeight("");
      setNetWeight("");
      setGrossUnit("KG");
      setNetUnit("KG");
    } else {
      setContainerNumber("");
      setGrossWeight("18000");
      setNetWeight("18500");
      setGrossUnit("KG");
      setNetUnit("KG");
    }
    setHasRun(true);
  }

  const hasInput = Boolean(
    containerNumber.trim() || grossWeight.trim() || netWeight.trim()
  );

  return (
    <section className={styles.panel} id="quick-check" aria-labelledby="instant-check-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>ZERO-SIGN-UP UTILITY · CLIENT-SIDE CALCULATIONS</span>
          <h2 id="instant-check-title">Quick Check</h2>
          <p>Validate an ISO 6346 container identifier and reconcile gross versus net weight. Inputs stay in this browser.</p>
        </div>
        <span className={styles.localTag}>No API · No account</span>
      </div>

      <div className={styles.presets} aria-label="Load a test case">
        <span className={styles.presetLabel}>RUN A TEST CASE</span>
        <button type="button" onClick={() => setPreset("invalid-container")}>Test invalid check digit <strong>MSKU9048215</strong></button>
        <button type="button" onClick={() => setPreset("valid-container")}>Test valid container <strong>CMAU1234564</strong></button>
        <button type="button" onClick={() => setPreset("weight-conflict")}>Test weight conflict <strong>Net &gt; Gross</strong></button>
      </div>
      <p className={styles.presetNote}>Accuracy note: CMAU1234565 does not pass the current ISO 6346 calculation; its expected check digit is 4. The valid preset uses CMAU1234564.</p>

      <form className={styles.form} onSubmit={handleSubmit}>
        <label className={styles.containerField}>
          <span>CONTAINER NUMBER</span>
          <input
            autoCapitalize="characters"
            autoComplete="off"
            className={styles.input}
            maxLength={20}
            onChange={(event) => {
              setContainerNumber(event.target.value.toUpperCase());
              setHasRun(false);
            }}
            placeholder="Example: CSQU3054383"
            spellCheck={false}
            value={containerNumber}
          />
        </label>

        <div className={styles.weightField}>
          <label>
            <span>GROSS WEIGHT</span>
            <input
              className={styles.input}
              inputMode="decimal"
              min="0"
              onChange={(event) => { setGrossWeight(event.target.value); setHasRun(false); }}
              placeholder="0.00"
              step="any"
              type="number"
              value={grossWeight}
            />
          </label>
          <label>
            <span>UNIT</span>
            <select className={styles.input} onChange={(event) => { setGrossUnit(event.target.value as WeightUnit); setHasRun(false); }} value={grossUnit}>
              {weightUnits.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
            </select>
          </label>
        </div>

        <div className={styles.weightField}>
          <label>
            <span>NET WEIGHT</span>
            <input
              className={styles.input}
              inputMode="decimal"
              min="0"
              onChange={(event) => { setNetWeight(event.target.value); setHasRun(false); }}
              placeholder="0.00"
              step="any"
              type="number"
              value={netWeight}
            />
          </label>
          <label>
            <span>UNIT</span>
            <select className={styles.input} onChange={(event) => { setNetUnit(event.target.value as WeightUnit); setHasRun(false); }} value={netUnit}>
              {weightUnits.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
            </select>
          </label>
        </div>

        <button className={styles.submit} disabled={!hasInput} type="submit">Run checks <span aria-hidden="true">→</span></button>
      </form>

      <div className={styles.results} aria-live="polite" aria-atomic="true">
        {!hasRun ? (
          <p className={styles.waiting}>Choose a preset or enter a container number and/or both weights, then run the checks.</p>
        ) : (
          <>
            <div className={styles.resultRow}>
              <span>ISO 6346 CONTAINER CHECK</span>
              {!containerResult ? (
                <strong className={styles.neutral}>No container number entered</strong>
              ) : !containerResult.formatValid ? (
                <strong className={styles.warning}>Format needs review</strong>
              ) : containerResult.valid ? (
                <strong className={styles.good}>Verified check digit match</strong>
              ) : (
                <strong className={styles.danger}>Check digit mismatch</strong>
              )}
            </div>
            {containerResult && (
              <p className={styles.resultDetail}>
                {!containerResult.formatValid
                  ? containerResult.error
                  : "Supplied digit " + containerResult.suppliedCheckDigit +
                    ". Calculated digit " + containerResult.calculatedCheckDigit + "." +
                    (containerResult.valid ? " The supplied digit matches the calculation." : " Verify the printed identifier before requesting an amendment.")}
              </p>
            )}

            <div className={styles.resultRow}>
              <span>GROSS AND NET WEIGHT</span>
              {weightResult.state === "empty" ? (
                <strong className={styles.neutral}>No weights entered</strong>
              ) : weightResult.state === "incomplete" ? (
                <strong className={styles.warning}>Enter both weights</strong>
              ) : weightResult.state === "invalid" ? (
                <strong className={styles.warning}>Check the weight values</strong>
              ) : weightResult.state === "valid" ? (
                <strong className={styles.good}>Net weight is within gross weight</strong>
              ) : (
                <strong className={styles.danger}>Net weight exceeds gross weight</strong>
              )}
            </div>
            {weightResult.state === "valid" && (
              <div className={styles.conversionDetail}>
                <p>Gross <strong>{formatAllUnits(weightResult.grossKg)}</strong></p>
                <p>Net <strong>{formatAllUnits(weightResult.netKg)}</strong></p>
                <p>Packaging difference <strong>{formatAllUnits(weightResult.packagingKg)}</strong></p>
              </div>
            )}
            {weightResult.state === "exceeds" && (
              <p className={styles.resultDetail}>Net weight is {formatAllUnits(weightResult.excessKg)} above gross weight after unit conversion.</p>
            )}
            {weightResult.state === "incomplete" && <p className={styles.resultDetail}>Enter both gross and net weight to compare them.</p>}
            {weightResult.state === "invalid" && <p className={styles.resultDetail}>Use finite values of zero or greater.</p>}
          </>
        )}
      </div>
      <p className={styles.disclaimer}>Deterministic checks catch data-entry and arithmetic discrepancies. They do not confirm physical equipment identity or replace source-document and operator review.</p>
    </section>
  );
}
