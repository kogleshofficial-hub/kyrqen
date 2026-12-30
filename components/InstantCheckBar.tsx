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

function formatKg(value: number): string {
  return new Intl.NumberFormat("en-MY", {
    maximumFractionDigits: 3
  }).format(value);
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

  function markDirty() {
    setHasRun(false);
  }

  const hasInput = Boolean(
    containerNumber.trim() || grossWeight.trim() || netWeight.trim()
  );

  return (
    <section className={styles.panel} aria-labelledby="instant-check-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>QUICK CHECK / NO SIGN-UP</span>
          <h2 id="instant-check-title">Check a container and its weights.</h2>
          <p>Run the ISO 6346 digit calculation and compare gross and net weight in one place.</p>
        </div>
        <span className={styles.localTag}>Runs in this browser</span>
      </div>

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
              markDirty();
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
              onChange={(event) => {
                setGrossWeight(event.target.value);
                markDirty();
              }}
              placeholder="0.00"
              step="any"
              type="number"
              value={grossWeight}
            />
          </label>
          <label>
            <span>UNIT</span>
            <select
              className={styles.input}
              onChange={(event) => {
                setGrossUnit(event.target.value as WeightUnit);
                markDirty();
              }}
              value={grossUnit}
            >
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
              onChange={(event) => {
                setNetWeight(event.target.value);
                markDirty();
              }}
              placeholder="0.00"
              step="any"
              type="number"
              value={netWeight}
            />
          </label>
          <label>
            <span>UNIT</span>
            <select
              className={styles.input}
              onChange={(event) => {
                setNetUnit(event.target.value as WeightUnit);
                markDirty();
              }}
              value={netUnit}
            >
              {weightUnits.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
            </select>
          </label>
        </div>

        <button className={styles.submit} disabled={!hasInput} type="submit">
          Run checks
        </button>
      </form>

      <div className={styles.results} aria-live="polite" aria-atomic="true">
        {!hasRun ? (
          <p className={styles.waiting}>Enter a container number or both weights, then run the checks.</p>
        ) : (
          <>
            <div className={styles.resultRow}>
              <span>ISO 6346 CONTAINER CHECK</span>
              {!containerResult ? (
                <strong className={styles.neutral}>No container number entered</strong>
              ) : !containerResult.formatValid ? (
                <strong className={styles.warning}>Format needs review</strong>
              ) : containerResult.valid ? (
                <strong className={styles.good}>Calculated digit matches</strong>
              ) : (
                <strong className={styles.danger}>Check digit mismatch</strong>
              )}
            </div>
            {containerResult && (
              <p className={styles.resultDetail}>
                {!containerResult.formatValid
                  ? containerResult.error
                  : containerResult.valid
                    ? `Supplied digit ${containerResult.suppliedCheckDigit}. Calculated digit ${containerResult.calculatedCheckDigit}.`
                    : `Supplied digit ${containerResult.suppliedCheckDigit}. Calculated digit ${containerResult.calculatedCheckDigit}. Check the original identifier before requesting an amendment.`}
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
              <p className={styles.resultDetail}>
                Gross {formatKg(weightResult.grossKg)} KG. Net {formatKg(weightResult.netKg)} KG.
                Packaging difference {formatKg(weightResult.packagingKg)} KG.
              </p>
            )}
            {weightResult.state === "exceeds" && (
              <p className={styles.resultDetail}>
                Net weight is {formatKg(weightResult.excessKg)} KG above gross weight after unit conversion.
              </p>
            )}
            {weightResult.state === "incomplete" && (
              <p className={styles.resultDetail}>Enter both gross and net weight to compare them.</p>
            )}
            {weightResult.state === "invalid" && (
              <p className={styles.resultDetail}>Use finite values of zero or greater.</p>
            )}
          </>
        )}
      </div>

      <p className={styles.disclaimer}>
        These calculations catch data-entry differences only. They do not confirm the physical container,
        prove the source documents are correct, or provide a customs ruling.
      </p>
    </section>
  );
}
