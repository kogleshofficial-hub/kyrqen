"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createAnonymousClient } from "@/lib/supabase/anonymous";

export type CounterpartyIntakeInfo = {
  valid: true;
  organization_name: string;
  shipment_reference: string | null;
  label: string;
  expires_at: string;
  max_files: number;
  uploaded_files: number;
  reserved_files: number;
  remaining_files: number;
  max_file_bytes: number;
  max_total_bytes: number;
  recipient_email_required: boolean;
};

const MAX_FILE_BYTES = 4 * 1024 * 1024;

type UploadReservation = {
  upload_id: string;
  storage_path: string;
  file_name: string;
  file_size: number;
};

export function CounterpartyContributionForm({
  token,
  info
}: {
  token: string;
  info: CounterpartyIntakeInfo;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [supabase] = useState(() => createAnonymousClient());
  const [contributorName, setContributorName] = useState("");
  const [contributorEmail, setContributorEmail] = useState("");
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState<string[]>([]);
  const [currentFile, setCurrentFile] = useState("");

  function chooseFiles(nextFiles: FileList | null) {
    setError("");
    setMessage("");
    const selected = Array.from(nextFiles ?? []);
    if (selected.length > info.remaining_files) {
      setError("This link has room for " + info.remaining_files + " more file(s).");
      setFiles([]);
      return;
    }
    const invalid = selected.find((file) =>
      !file.name.toLowerCase().endsWith(".pdf")
      || file.size < 1
      || file.size > Math.min(MAX_FILE_BYTES, info.max_file_bytes)
    );
    if (invalid) {
      setError("Only PDF files up to 4 MiB each are accepted. Invalid file: " + invalid.name);
      setFiles([]);
      return;
    }
    setFiles(selected);
  }

  async function failReservation(uploadId: string, storagePath: string, reason: string) {
    await supabase.storage.from("shipment-documents").remove([storagePath]);
    await supabase.rpc("reject_counterparty_intake_upload", {
      p_token: token,
      p_upload_id: uploadId,
      p_reason: reason
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setCompleted([]);

    if (info.recipient_email_required && !contributorEmail.trim()) {
      setError("Enter the intended recipient email address associated with this request.");
      return;
    }
    if (!files.length) {
      setError("Choose at least one PDF file.");
      return;
    }
    if (files.length > info.remaining_files) {
      setError("The number of selected files exceeds the remaining link allowance.");
      return;
    }

    setIsSubmitting(true);
    const accepted: string[] = [];

    try {
      for (const file of files) {
        setCurrentFile(file.name);

        const reservationResult = await supabase.rpc("prepare_counterparty_intake_upload", {
          p_token: token,
          p_file_name: file.name,
          p_content_type: "application/pdf",
          p_file_size: file.size,
          p_contributor_name: contributorName.trim() || null,
          p_contributor_email: contributorEmail.trim() || null,
          p_contributor_note: note.trim() || null
        });

        if (reservationResult.error || !reservationResult.data || typeof reservationResult.data !== "object") {
          throw new Error(reservationResult.error?.message || "The upload could not be reserved.");
        }

        const reservation = reservationResult.data as unknown as UploadReservation;
        if (!reservation.upload_id || !reservation.storage_path) {
          throw new Error("The upload service returned an incomplete reservation.");
        }

        const uploadResult = await supabase.storage
          .from("shipment-documents")
          .upload(reservation.storage_path, file, {
            contentType: "application/pdf",
            cacheControl: "3600",
            upsert: false
          });

        if (uploadResult.error) {
          await failReservation(reservation.upload_id, reservation.storage_path, "Storage upload failed.");
          throw new Error("Could not upload " + file.name + ". " + uploadResult.error.message);
        }

        const completionResponse = await fetch("/api/portal/contribute/" + token + "/complete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uploadId: reservation.upload_id }),
          cache: "no-store"
        });

        const completion = await completionResponse.json().catch(() => null) as { error?: string } | null;
        if (!completionResponse.ok) {
          await failReservation(
            reservation.upload_id,
            reservation.storage_path,
            "Server-side PDF verification or document registration failed."
          );
          throw new Error(completion?.error || "The uploaded file could not be verified.");
        }

        accepted.push(file.name);
        setCompleted([...accepted]);
      }

      setFiles([]);
      if (inputRef.current) inputRef.current.value = "";
      setMessage(accepted.length + " PDF file(s) received. The shipment team can now review the original documents.");
      setContributorName("");
      setContributorEmail("");
      setNote("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The upload could not be completed.");
    } finally {
      setCurrentFile("");
      setIsSubmitting(false);
    }
  }

  return (
    <form className="counterparty-upload-form" onSubmit={submit}>
      <div className="counterparty-upload-header">
        <div>
          <span className="counterparty-field-kicker">SOURCE FILES</span>
          <h2>Upload PDFs</h2>
        </div>
        <span className="counterparty-limit-chip">{info.remaining_files} upload slot(s) available</span>
      </div>

      <label className="counterparty-upload-dropzone" htmlFor="counterparty-files">
        <span className="counterparty-upload-icon">↑</span>
        <strong>Select shipment documents</strong>
        <span>PDF only · up to 4 MiB per file · private upload</span>
        <input
          ref={inputRef}
          id="counterparty-files"
          type="file"
          accept="application/pdf,.pdf"
          multiple
          disabled={isSubmitting || info.remaining_files <= 0}
          onChange={(event) => chooseFiles(event.currentTarget.files)}
        />
      </label>

      {files.length > 0 ? (
        <div className="counterparty-selected-files">
          {files.map((file) => (
            <div key={file.name + file.size}>
              <span>{file.name}</span>
              <small>{(file.size / 1024).toFixed(0)} KB</small>
            </div>
          ))}
        </div>
      ) : null}

      <div className="counterparty-contributor-fields">
        <label>
          Your name (optional)
          <input value={contributorName} onChange={(event) => setContributorName(event.target.value)} maxLength={100} autoComplete="name"/>
        </label>
        <label>
          {info.recipient_email_required ? "Intended recipient email (required)" : "Contact email (optional)"}
          <input type="email" value={contributorEmail} onChange={(event) => setContributorEmail(event.target.value)} maxLength={254} autoComplete="email" required={info.recipient_email_required}/>
          {info.recipient_email_required ? <small className="counterparty-email-hint">This email must match the address specified by the shipment team. This is a self-reported field, not identity verification.</small> : null}
        </label>
      </div>
      <label className="counterparty-note-field">
        Note for the shipment team (optional)
        <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={2000} placeholder="Identify the document or explain what the team should review."/>
      </label>

      {currentFile ? <p className="counterparty-upload-progress" role="status">Uploading and verifying: {currentFile}</p> : null}
      {error ? <div className="counterparty-form-error" role="alert">{error}</div> : null}
      {message ? <div className="counterparty-form-success" role="status">{message}</div> : null}
      {completed.length > 0 ? (
        <div className="counterparty-completed-list">
          {completed.map((name) => <span key={name}>Received · {name}</span>)}
        </div>
      ) : null}

      <button className="button button-primary counterparty-submit" type="submit" disabled={isSubmitting || files.length === 0 || info.remaining_files <= 0}>
        {isSubmitting ? "Submitting source files…" : "Submit documents securely"}
      </button>
      <p className="counterparty-review-disclaimer">
        Uploading does not approve a document, confirm carrier information, or certify a customs declaration. Shipment staff review each original PDF before relying on its contents.
      </p>
    </form>
  );
}
