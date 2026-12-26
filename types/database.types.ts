export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      aero_conversations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          organization_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          organization_id: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          organization_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "aero_conversations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      aero_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          created_by: string
          id: string
          model: string | null
          organization_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          created_by: string
          id?: string
          model?: string | null
          organization_id: string
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          created_by?: string
          id?: string
          model?: string | null
          organization_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "aero_messages_organization_id_conversation_id_fkey"
            columns: ["organization_id", "conversation_id"]
            isOneToOne: false
            referencedRelation: "aero_conversations"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
          organization_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_webhook_events: {
        Row: {
          error_code: string | null
          event_type: string
          organization_id: string | null
          processed_at: string | null
          processing_status: string
          provider_event_id: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          error_code?: string | null
          event_type: string
          organization_id?: string | null
          processed_at?: string | null
          processing_status?: string
          provider_event_id: string
          received_at?: string
        }
        Update: {
          error_code?: string | null
          event_type?: string
          organization_id?: string | null
          processed_at?: string | null
          processing_status?: string
          provider_event_id?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_webhook_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      counterparty_intake_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          label: string
          max_files: number
          max_total_bytes: number
          organization_id: string
          recipient_email: string | null
          revoked_at: string | null
          shipment_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          label: string
          max_files?: number
          max_total_bytes?: number
          organization_id: string
          recipient_email?: string | null
          revoked_at?: string | null
          shipment_id: string
          token_hash: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          label?: string
          max_files?: number
          max_total_bytes?: number
          organization_id?: string
          recipient_email?: string | null
          revoked_at?: string | null
          shipment_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "counterparty_intake_tokens_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      counterparty_intake_uploads: {
        Row: {
          completed_at: string | null
          content_type: string
          contributor_email: string | null
          contributor_name: string | null
          contributor_note: string | null
          created_at: string
          document_id: string | null
          expires_at: string
          file_name: string
          file_size: number
          id: string
          organization_id: string
          sha256: string | null
          shipment_id: string
          status: string
          storage_path: string
          token_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          content_type: string
          contributor_email?: string | null
          contributor_name?: string | null
          contributor_note?: string | null
          created_at?: string
          document_id?: string | null
          expires_at: string
          file_name: string
          file_size: number
          id?: string
          organization_id: string
          sha256?: string | null
          shipment_id: string
          status?: string
          storage_path: string
          token_id: string
        }
        Update: {
          completed_at?: string | null
          content_type?: string
          contributor_email?: string | null
          contributor_name?: string | null
          contributor_note?: string | null
          created_at?: string
          document_id?: string | null
          expires_at?: string
          file_name?: string
          file_size?: number
          id?: string
          organization_id?: string
          sha256?: string | null
          shipment_id?: string
          status?: string
          storage_path?: string
          token_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "counterparty_intake_uploads_document_org_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "counterparty_intake_uploads_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "counterparty_intake_uploads_token_org_fk"
            columns: ["organization_id", "token_id"]
            isOneToOne: false
            referencedRelation: "counterparty_intake_tokens"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      document_customs_preflight_runs: {
        Row: {
          created_at: string
          document_id: string
          engine: string
          engine_version: string
          executed_by: string
          extraction_fingerprint: string | null
          findings: NonNullable<Json>
          id: string
          organization_id: string
          risk_reference_revision: number | null
          score: number
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_id: string
          engine: string
          engine_version: string
          executed_by?: string
          extraction_fingerprint?: string | null
          findings?: NonNullable<Json>
          id?: string
          organization_id: string
          risk_reference_revision?: number | null
          score: number
          status: string
        }
        Update: {
          created_at?: string
          document_id?: string
          engine?: string
          engine_version?: string
          executed_by?: string
          extraction_fingerprint?: string | null
          findings?: NonNullable<Json>
          id?: string
          organization_id?: string
          risk_reference_revision?: number | null
          score?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_customs_preflight_runs_document_org_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      document_reconciliations: {
        Row: {
          bill_of_lading_document_id: string
          commercial_invoice_document_id: string
          created_at: string
          created_by: string | null
          findings: NonNullable<Json>
          id: string
          organization_id: string
          packing_list_document_id: string
          shipment_id: string
          status: string
          summary: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bill_of_lading_document_id: string
          commercial_invoice_document_id: string
          created_at?: string
          created_by?: string | null
          findings?: NonNullable<Json>
          id?: string
          organization_id: string
          packing_list_document_id: string
          shipment_id: string
          status?: string
          summary?: string
          updated_at?: string
        }
        Update: {
          bill_of_lading_document_id?: string
          commercial_invoice_document_id?: string
          created_at?: string
          created_by?: string | null
          findings?: NonNullable<Json>
          id?: string
          organization_id?: string
          packing_list_document_id?: string
          shipment_id?: string
          status?: string
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_reconciliations_bl_org_fk"
            columns: ["organization_id", "bill_of_lading_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "document_reconciliations_invoice_org_fk"
            columns: ["organization_id", "commercial_invoice_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "document_reconciliations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_reconciliations_packing_org_fk"
            columns: ["organization_id", "packing_list_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "document_reconciliations_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      document_trade_risk_decisions: {
        Row: {
          decided_at: string
          decided_by: string
          decision: string
          decision_note: string
          document_id: string
          id: string
          organization_id: string
          preflight_run_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string
          decided_by: string
          decision: string
          decision_note: string
          document_id: string
          id?: string
          organization_id: string
          preflight_run_id: string
        }
        Update: {
          decided_at?: string
          decided_by?: string
          decision?: string
          decision_note?: string
          document_id?: string
          id?: string
          organization_id?: string
          preflight_run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_trade_risk_decisions_org_doc_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "document_trade_risk_decisions_org_run_fk"
            columns: ["organization_id", "preflight_run_id"]
            isOneToOne: false
            referencedRelation: "document_customs_preflight_runs"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      documents: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          content_type: string
          created_at: string
          document_type: Database["public"]["Enums"]["document_type"]
          extracted_data: Json | null
          extraction_provider: string
          extraction_review_status: string
          field_evidence: NonNullable<Json>
          file_name: string
          file_size: number
          id: string
          missing_fields: string[]
          organization_id: string
          processing_error: string | null
          processing_status: Database["public"]["Enums"]["document_status"]
          scan_review_note: string | null
          scan_reviewed_at: string | null
          scan_reviewed_by: string | null
          sha256: string
          shipment_id: string | null
          source_email_attachment_name: string | null
          source_email_message_id: string | null
          source_file_purged_at: string | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          content_type?: string
          created_at?: string
          document_type?: Database["public"]["Enums"]["document_type"]
          extracted_data?: Json | null
          extraction_provider?: string
          extraction_review_status?: string
          field_evidence?: NonNullable<Json>
          file_name: string
          file_size: number
          id?: string
          missing_fields?: string[]
          organization_id: string
          processing_error?: string | null
          processing_status?: Database["public"]["Enums"]["document_status"]
          scan_review_note?: string | null
          scan_reviewed_at?: string | null
          scan_reviewed_by?: string | null
          sha256: string
          shipment_id?: string | null
          source_email_attachment_name?: string | null
          source_email_message_id?: string | null
          source_file_purged_at?: string | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          content_type?: string
          created_at?: string
          document_type?: Database["public"]["Enums"]["document_type"]
          extracted_data?: Json | null
          extraction_provider?: string
          extraction_review_status?: string
          field_evidence?: NonNullable<Json>
          file_name?: string
          file_size?: number
          id?: string
          missing_fields?: string[]
          organization_id?: string
          processing_error?: string | null
          processing_status?: Database["public"]["Enums"]["document_status"]
          scan_review_note?: string | null
          scan_reviewed_at?: string | null
          scan_reviewed_by?: string | null
          sha256?: string
          shipment_id?: string | null
          source_email_attachment_name?: string | null
          source_email_message_id?: string | null
          source_file_purged_at?: string | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      inbound_email_attachments: {
        Row: {
          content_type: string
          created_at: string
          document_id: string | null
          email_event_id: string
          file_name: string
          file_size: number
          id: string
          organization_id: string
          provider_attachment_id: string
          sha256: string
          status: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          content_type: string
          created_at?: string
          document_id?: string | null
          email_event_id: string
          file_name: string
          file_size: number
          id?: string
          organization_id: string
          provider_attachment_id: string
          sha256: string
          status: string
          storage_path: string
        }
        Update: {
          content_type?: string
          created_at?: string
          document_id?: string | null
          email_event_id?: string
          file_name?: string
          file_size?: number
          id?: string
          organization_id?: string
          provider_attachment_id?: string
          sha256?: string
          status?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "inbound_email_attachments_document_org_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inbound_email_attachments_event_org_fk"
            columns: ["organization_id", "email_event_id"]
            isOneToOne: false
            referencedRelation: "inbound_email_events"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      inbound_email_events: {
        Row: {
          attachments_count: number
          id: string
          match_status: string
          matched_shipment_id: string | null
          organization_id: string
          processed_at: string | null
          processing_attempts: number
          processing_error: string | null
          processing_started_at: string | null
          processing_status: string
          provider: string
          provider_message_id: string
          received_at: string
          sender: string | null
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          attachments_count?: number
          id?: string
          match_status?: string
          matched_shipment_id?: string | null
          organization_id: string
          processed_at?: string | null
          processing_attempts?: number
          processing_error?: string | null
          processing_started_at?: string | null
          processing_status?: string
          provider: string
          provider_message_id: string
          received_at?: string
          sender?: string | null
          subject?: string | null
        }
        Update: {
          attachments_count?: number
          id?: string
          match_status?: string
          matched_shipment_id?: string | null
          organization_id?: string
          processed_at?: string | null
          processing_attempts?: number
          processing_error?: string | null
          processing_started_at?: string | null
          processing_status?: string
          provider?: string
          provider_message_id?: string
          received_at?: string
          sender?: string | null
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inbound_email_events_matched_shipment_org_fk"
            columns: ["organization_id", "matched_shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inbound_email_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_audit_line_items: {
        Row: {
          charge_code: string
          created_at: string
          created_by: string | null
          currency: string
          id: string
          invoice_audit_id: string
          invoiced_amount: number
          organization_id: string
          quoted_amount: number
          requires_review: boolean | null
          variance_amount: number | null
        }
        ComputedFields: never
        Insert: {
          charge_code: string
          created_at?: string
          created_by?: string | null
          currency: string
          id?: string
          invoice_audit_id: string
          invoiced_amount: number
          organization_id: string
          quoted_amount: number
          requires_review?: never
          variance_amount?: never
        }
        Update: {
          charge_code?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          invoice_audit_id?: string
          invoiced_amount?: number
          organization_id?: string
          quoted_amount?: number
          requires_review?: never
          variance_amount?: never
        }
        Relationships: [
          {
            foreignKeyName: "invoice_audit_line_items_audit_org_fk"
            columns: ["organization_id", "invoice_audit_id"]
            isOneToOne: false
            referencedRelation: "invoice_audits"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoice_audit_line_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_audits: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string | null
          discrepancy_total: number | null
          dispute_email_draft: string | null
          findings: NonNullable<Json>
          id: string
          invoice_document_id: string | null
          invoiced_total: number | null
          organization_id: string
          quote_document_id: string | null
          quoted_total: number | null
          reviewed_at: string | null
          shipment_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string | null
          discrepancy_total?: number | null
          dispute_email_draft?: string | null
          findings?: NonNullable<Json>
          id?: string
          invoice_document_id?: string | null
          invoiced_total?: number | null
          organization_id: string
          quote_document_id?: string | null
          quoted_total?: number | null
          reviewed_at?: string | null
          shipment_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string | null
          discrepancy_total?: number | null
          dispute_email_draft?: string | null
          findings?: NonNullable<Json>
          id?: string
          invoice_document_id?: string | null
          invoiced_total?: number | null
          organization_id?: string
          quote_document_id?: string | null
          quoted_total?: number | null
          reviewed_at?: string | null
          shipment_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_audits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_audits_organization_id_invoice_document_id_fkey"
            columns: ["organization_id", "invoice_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoice_audits_organization_id_quote_document_id_fkey"
            columns: ["organization_id", "quote_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoice_audits_organization_id_shipment_id_fkey"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          channel: string
          created_at: string
          created_by: string | null
          delivery_status: string
          error_code: string | null
          id: string
          idempotency_key: string
          milestone: string
          organization_id: string
          provider_message_id: string | null
          recipient: string
          sent_at: string | null
          shipment_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          created_by?: string | null
          delivery_status?: string
          error_code?: string | null
          id?: string
          idempotency_key: string
          milestone: string
          organization_id: string
          provider_message_id?: string | null
          recipient: string
          sent_at?: string | null
          shipment_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          created_by?: string | null
          delivery_status?: string
          error_code?: string | null
          id?: string
          idempotency_key?: string
          milestone?: string
          organization_id?: string
          provider_message_id?: string | null
          recipient?: string
          sent_at?: string | null
          shipment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_organization_id_shipment_id_fkey"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      organization_customer_credit_accounts: {
        Row: {
          created_at: string
          credit_limit: number
          currency: string
          customer_reference: string
          id: string
          last_synced_at: string
          normalized_customer_reference: string
          organization_id: string
          outstanding_balance: number
          overdue_balance: number
          source_reference: string | null
          source_system: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credit_limit: number
          currency: string
          customer_reference: string
          id?: string
          last_synced_at: string
          normalized_customer_reference: string
          organization_id: string
          outstanding_balance: number
          overdue_balance: number
          source_reference?: string | null
          source_system: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          created_at?: string
          credit_limit?: number
          currency?: string
          customer_reference?: string
          id?: string
          last_synced_at?: string
          normalized_customer_reference?: string
          organization_id?: string
          outstanding_balance?: number
          overdue_balance?: number
          source_reference?: string | null
          source_system?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_customer_credit_accounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          organization_id: string
          role: Database["public"]["Enums"]["organization_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
          role?: Database["public"]["Enums"]["organization_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["organization_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_notifications: {
        Row: {
          body: string
          created_at: string
          document_ids: string[]
          id: string
          inbound_email_event_id: string | null
          notification_type: string
          organization_id: string
          read_at: string | null
          recipient_user_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          document_ids?: string[]
          id?: string
          inbound_email_event_id?: string | null
          notification_type: string
          organization_id: string
          read_at?: string | null
          recipient_user_id?: string | null
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          document_ids?: string[]
          id?: string
          inbound_email_event_id?: string | null
          notification_type?: string
          organization_id?: string
          read_at?: string | null
          recipient_user_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_notifications_inbound_email_event_id_fkey"
            columns: ["inbound_email_event_id"]
            isOneToOne: false
            referencedRelation: "inbound_email_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_subscriptions: {
        Row: {
          billing_status: string
          created_at: string
          current_period_end: string | null
          current_period_start: string
          monthly_packet_limit: number
          org_id: string
          packets_used_current_period: number
          plan_tier: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_status?: string
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string
          monthly_packet_limit?: number
          org_id: string
          packets_used_current_period?: number
          plan_tier?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          billing_status?: string
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string
          monthly_packet_limit?: number
          org_id?: string
          packets_used_current_period?: number
          plan_tier?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_subscriptions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_tariff_entries: {
        Row: {
          created_at: string
          currency: string | null
          description: string
          duty_rate: number | null
          duty_type: string
          effective_from: string
          effective_until: string | null
          hs6: string | null
          id: string
          jurisdiction: string
          license_attestation: string
          organization_id: string
          rights_confirmed_at: string
          rights_confirmed_by: string
          source_name: string
          source_url: string
          source_version: string
          tariff_code: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string | null
          description: string
          duty_rate?: number | null
          duty_type?: string
          effective_from: string
          effective_until?: string | null
          hs6?: never
          id?: string
          jurisdiction: string
          license_attestation: string
          organization_id: string
          rights_confirmed_at?: string
          rights_confirmed_by: string
          source_name: string
          source_url: string
          source_version: string
          tariff_code: string
        }
        Update: {
          created_at?: string
          currency?: string | null
          description?: string
          duty_rate?: number | null
          duty_type?: string
          effective_from?: string
          effective_until?: string | null
          hs6?: never
          id?: string
          jurisdiction?: string
          license_attestation?: string
          organization_id?: string
          rights_confirmed_at?: string
          rights_confirmed_by?: string
          source_name?: string
          source_url?: string
          source_version?: string
          tariff_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_tariff_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_trade_risk_rule_versions: {
        Row: {
          organization_id: string
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          organization_id: string
          revision?: number
          updated_at?: string
        }
        Update: {
          organization_id?: string
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_trade_risk_rule_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_trade_risk_rules: {
        Row: {
          active: boolean
          created_at: string
          created_by: string
          effective_from: string | null
          effective_until: string | null
          id: string
          jurisdiction: string | null
          license_attestation: string
          match_value: string
          normalized_value: string
          organization_id: string
          review_note: string | null
          rights_confirmed_at: string
          rights_confirmed_by: string
          rule_kind: string
          source_name: string
          source_updated_at: string | null
          source_url: string | null
          source_version: string
          subject_type: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by: string
          effective_from?: string | null
          effective_until?: string | null
          id?: string
          jurisdiction?: string | null
          license_attestation: string
          match_value: string
          normalized_value: string
          organization_id: string
          review_note?: string | null
          rights_confirmed_at?: string
          rights_confirmed_by: string
          rule_kind: string
          source_name: string
          source_updated_at?: string | null
          source_url?: string | null
          source_version: string
          subject_type: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string
          effective_from?: string | null
          effective_until?: string | null
          id?: string
          jurisdiction?: string | null
          license_attestation?: string
          match_value?: string
          normalized_value?: string
          organization_id?: string
          review_note?: string | null
          rights_confirmed_at?: string
          rights_confirmed_by?: string
          rule_kind?: string
          source_name?: string
          source_updated_at?: string | null
          source_url?: string | null
          source_version?: string
          subject_type?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_trade_risk_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_usage_monthly: {
        Row: {
          active_seats: number
          ocr_pages_used: number
          organization_id: string
          packets_processed: number
          updated_at: string
          usage_month: string
        }
        ComputedFields: never
        Insert: {
          active_seats?: number
          ocr_pages_used?: number
          organization_id: string
          packets_processed?: number
          updated_at?: string
          usage_month: string
        }
        Update: {
          active_seats?: number
          ocr_pages_used?: number
          organization_id?: string
          packets_processed?: number
          updated_at?: string
          usage_month?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_usage_monthly_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_usage_reservations: {
        Row: {
          created_at: string
          ocr_pages: number
          organization_id: string
          reservation_id: string
          status: string
          updated_at: string
          usage_month: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ocr_pages?: number
          organization_id: string
          reservation_id: string
          status?: string
          updated_at?: string
          usage_month: string
        }
        Update: {
          created_at?: string
          ocr_pages?: number
          organization_id?: string
          reservation_id?: string
          status?: string
          updated_at?: string
          usage_month?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_usage_reservation_organization_id_usage_month_fkey"
            columns: ["organization_id", "usage_month"]
            isOneToOne: false
            referencedRelation: "organization_usage_monthly"
            referencedColumns: ["organization_id", "usage_month"]
          },
        ]
      }
      organization_webhook_endpoints: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          enabled: boolean
          encrypted_secret: string
          endpoint_url: string
          event_types: string[]
          id: string
          last_failure_at: string | null
          last_success_at: string | null
          organization_id: string
          secret_auth_tag: string
          secret_iv: string
          secret_key_version: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string
          enabled?: boolean
          encrypted_secret: string
          endpoint_url: string
          event_types?: string[]
          id?: string
          last_failure_at?: string | null
          last_success_at?: string | null
          organization_id: string
          secret_auth_tag: string
          secret_iv: string
          secret_key_version?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          enabled?: boolean
          encrypted_secret?: string
          endpoint_url?: string
          event_types?: string[]
          id?: string
          last_failure_at?: string | null
          last_success_at?: string | null
          organization_id?: string
          secret_auth_tag?: string
          secret_iv?: string
          secret_key_version?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_webhook_endpoints_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_webhook_outbox: {
        Row: {
          attempt_count: number
          created_at: string
          delivered_at: string | null
          delivery_status: string
          endpoint_id: string
          event_type: string
          id: string
          idempotency_key: string
          last_error_code: string | null
          last_http_status: number | null
          locked_at: string | null
          next_attempt_at: string
          organization_id: string
          payload: NonNullable<Json>
          source_audit_log_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          created_at?: string
          delivered_at?: string | null
          delivery_status?: string
          endpoint_id: string
          event_type: string
          id?: string
          idempotency_key: string
          last_error_code?: string | null
          last_http_status?: number | null
          locked_at?: string | null
          next_attempt_at?: string
          organization_id: string
          payload: NonNullable<Json>
          source_audit_log_id: string
        }
        Update: {
          attempt_count?: number
          created_at?: string
          delivered_at?: string | null
          delivery_status?: string
          endpoint_id?: string
          event_type?: string
          id?: string
          idempotency_key?: string
          last_error_code?: string | null
          last_http_status?: number | null
          locked_at?: string | null
          next_attempt_at?: string
          organization_id?: string
          payload?: NonNullable<Json>
          source_audit_log_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_webhook_outbox_endpoint_id_fkey"
            columns: ["endpoint_id"]
            isOneToOne: false
            referencedRelation: "organization_webhook_endpoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_webhook_outbox_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_webhook_outbox_source_audit_log_id_fkey"
            columns: ["source_audit_log_id"]
            isOneToOne: false
            referencedRelation: "audit_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          billing_period_end: string | null
          billing_status: string
          created_at: string
          created_by: string
          id: string
          inbound_email_alias: string
          name: string
          plan_tier: string
          retention_days: number
          slug: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_period_end?: string | null
          billing_status?: string
          created_at?: string
          created_by: string
          id?: string
          inbound_email_alias: string
          name: string
          plan_tier?: string
          retention_days?: number
          slug: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          billing_period_end?: string | null
          billing_status?: string
          created_at?: string
          created_by?: string
          id?: string
          inbound_email_alias?: string
          name?: string
          plan_tier?: string
          retention_days?: number
          slug?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      public_demo_rate_limits: {
        Row: {
          key_hash: string
          last_seen_at: string
          request_count: number
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          key_hash: string
          last_seen_at?: string
          request_count: number
          window_started_at: string
        }
        Update: {
          key_hash?: string
          last_seen_at?: string
          request_count?: number
          window_started_at?: string
        }
        Relationships: []
      }
      public_tracking_secrets: {
        Row: {
          created_at: string
          organization_id: string
          shipment_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
          shipment_id: string
          token: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          shipment_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_tracking_secrets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_tracking_secrets_organization_id_shipment_id_fkey"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: true
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_approval_idempotency: {
        Row: {
          actor_id: string
          created_at: string
          document_id: string
          idempotency_key: string
          organization_id: string
          response: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          document_id: string
          idempotency_key: string
          organization_id: string
          response: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          created_at?: string
          document_id?: string
          idempotency_key?: string
          organization_id?: string
          response?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "shipment_approval_idempotency_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_approval_idempotency_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_containers: {
        Row: {
          check_digit: string
          check_digit_valid: boolean
          container_number: string
          container_type: string | null
          created_at: string
          equipment_category: string
          expected_check_digit: number
          id: string
          organization_id: string
          override_by: string | null
          override_reason: string | null
          owner_code: string
          seal_number: string | null
          serial_number: string
          shipment_id: string
          source_document_id: string
        }
        ComputedFields: never
        Insert: {
          check_digit: string
          check_digit_valid: boolean
          container_number: string
          container_type?: string | null
          created_at?: string
          equipment_category: string
          expected_check_digit: number
          id?: string
          organization_id: string
          override_by?: string | null
          override_reason?: string | null
          owner_code: string
          seal_number?: string | null
          serial_number: string
          shipment_id: string
          source_document_id: string
        }
        Update: {
          check_digit?: string
          check_digit_valid?: boolean
          container_number?: string
          container_type?: string | null
          created_at?: string
          equipment_category?: string
          expected_check_digit?: number
          id?: string
          organization_id?: string
          override_by?: string | null
          override_reason?: string | null
          owner_code?: string
          seal_number?: string | null
          serial_number?: string
          shipment_id?: string
          source_document_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_containers_org_document_fk"
            columns: ["organization_id", "source_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_containers_org_shipment_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_discrepancies: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          field_key: string
          id: string
          observed_values: NonNullable<Json>
          organization_id: string
          resolved_at: string | null
          resolved_by: string | null
          rule_code: string
          severity: string
          shipment_id: string
          source_document_ids: string[]
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description: string
          field_key: string
          id?: string
          observed_values?: NonNullable<Json>
          organization_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          rule_code: string
          severity: string
          shipment_id: string
          source_document_ids?: string[]
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          field_key?: string
          id?: string
          observed_values?: NonNullable<Json>
          organization_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          rule_code?: string
          severity?: string
          shipment_id?: string
          source_document_ids?: string[]
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_discrepancies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_discrepancies_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_field_corrections: {
        Row: {
          created_at: string
          created_by: string | null
          document_id: string
          field_key: string
          id: string
          note: string
          organization_id: string
          original_value: Json | null
          original_value_present: boolean
          proposed_value: NonNullable<Json>
          reviewed_at: string | null
          reviewed_by: string | null
          shipment_id: string
          shipment_original_value: Json | null
          shipment_original_value_present: boolean
          source_evidence: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          document_id: string
          field_key: string
          id?: string
          note: string
          organization_id: string
          original_value?: Json | null
          original_value_present: boolean
          proposed_value: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          shipment_id: string
          shipment_original_value?: Json | null
          shipment_original_value_present?: boolean
          source_evidence?: NonNullable<Json>
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          document_id?: string
          field_key?: string
          id?: string
          note?: string
          organization_id?: string
          original_value?: Json | null
          original_value_present?: boolean
          proposed_value?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          shipment_id?: string
          shipment_original_value?: Json | null
          shipment_original_value_present?: boolean
          source_evidence?: NonNullable<Json>
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_field_corrections_document_org_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_field_corrections_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_financial_charge_items: {
        Row: {
          amount: number
          charge_kind: string
          created_at: string
          currency: string
          customer_billed: boolean
          customer_invoice_reference: string | null
          description: string
          direction: string
          evidence_note: string | null
          id: string
          incurred_at: string | null
          organization_id: string
          recorded_by: string
          reference_number: string | null
          shipment_id: string
          source_document_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          charge_kind: string
          created_at?: string
          currency: string
          customer_billed?: boolean
          customer_invoice_reference?: string | null
          description: string
          direction: string
          evidence_note?: string | null
          id?: string
          incurred_at?: string | null
          organization_id: string
          recorded_by: string
          reference_number?: string | null
          shipment_id: string
          source_document_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          charge_kind?: string
          created_at?: string
          currency?: string
          customer_billed?: boolean
          customer_invoice_reference?: string | null
          description?: string
          direction?: string
          evidence_note?: string | null
          id?: string
          incurred_at?: string | null
          organization_id?: string
          recorded_by?: string
          reference_number?: string | null
          shipment_id?: string
          source_document_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_financial_charge_items_document_fk"
            columns: ["organization_id", "source_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_financial_charge_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_financial_charge_items_shipment_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_financial_release_decisions: {
        Row: {
          credit_account_id: string | null
          credit_limit_snapshot: number | null
          currency: string
          customer_reference: string
          decided_at: string
          decided_by: string
          decision: string
          id: string
          organization_id: string
          outstanding_snapshot: number | null
          overdue_snapshot: number | null
          reason: string
          release_type: string
          shipment_amount: number
          shipment_id: string
        }
        ComputedFields: never
        Insert: {
          credit_account_id?: string | null
          credit_limit_snapshot?: number | null
          currency: string
          customer_reference: string
          decided_at?: string
          decided_by: string
          decision: string
          id?: string
          organization_id: string
          outstanding_snapshot?: number | null
          overdue_snapshot?: number | null
          reason: string
          release_type: string
          shipment_amount: number
          shipment_id: string
        }
        Update: {
          credit_account_id?: string | null
          credit_limit_snapshot?: number | null
          currency?: string
          customer_reference?: string
          decided_at?: string
          decided_by?: string
          decision?: string
          id?: string
          organization_id?: string
          outstanding_snapshot?: number | null
          overdue_snapshot?: number | null
          reason?: string
          release_type?: string
          shipment_amount?: number
          shipment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_financial_release_decisions_credit_fk"
            columns: ["organization_id", "credit_account_id"]
            isOneToOne: false
            referencedRelation: "organization_customer_credit_accounts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_financial_release_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_financial_release_decisions_shipment_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_free_time_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          created_at: string
          due_at: string
          id: string
          organization_id: string
          shipment_id: string
          stage: string
          watch_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          due_at: string
          id?: string
          organization_id: string
          shipment_id: string
          stage: string
          watch_id: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          due_at?: string
          id?: string
          organization_id?: string
          shipment_id?: string
          stage?: string
          watch_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_free_time_alerts_org_shipment_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_free_time_alerts_org_watch_fk"
            columns: ["organization_id", "watch_id"]
            isOneToOne: false
            referencedRelation: "shipment_free_time_watches"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_free_time_watches: {
        Row: {
          charge_type: string
          container_number: string | null
          created_at: string
          created_by: string
          currency: string | null
          daily_rate_tiers: NonNullable<Json>
          free_days: number | null
          free_time_expires_at: string
          id: string
          note: string | null
          organization_id: string
          shipment_id: string
          source_document_id: string | null
          start_at: string
          start_event_type: string
          status: string
          terms_reference: string | null
          timezone: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          charge_type: string
          container_number?: string | null
          created_at?: string
          created_by: string
          currency?: string | null
          daily_rate_tiers?: NonNullable<Json>
          free_days?: number | null
          free_time_expires_at: string
          id?: string
          note?: string | null
          organization_id: string
          shipment_id: string
          source_document_id?: string | null
          start_at: string
          start_event_type: string
          status?: string
          terms_reference?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          charge_type?: string
          container_number?: string | null
          created_at?: string
          created_by?: string
          currency?: string | null
          daily_rate_tiers?: NonNullable<Json>
          free_days?: number | null
          free_time_expires_at?: string
          id?: string
          note?: string | null
          organization_id?: string
          shipment_id?: string
          source_document_id?: string | null
          start_at?: string
          start_event_type?: string
          status?: string
          terms_reference?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipment_free_time_watches_org_document_fk"
            columns: ["organization_id", "source_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_free_time_watches_org_shipment_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_operator_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string
          assigned_user_id: string
          organization_id: string
          shipment_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by: string
          assigned_user_id: string
          organization_id: string
          shipment_id: string
          updated_at?: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string
          assigned_user_id?: string
          organization_id?: string
          shipment_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_operator_assignments_member_fk"
            columns: ["organization_id", "assigned_user_id"]
            isOneToOne: false
            referencedRelation: "organization_members"
            referencedColumns: ["organization_id", "user_id"]
          },
          {
            foreignKeyName: "shipment_operator_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_operator_assignments_shipment_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: true
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipment_review_events: {
        Row: {
          actor_id: string | null
          after_snapshot: Json | null
          before_snapshot: Json | null
          created_at: string
          document_id: string | null
          entity_id: string
          entity_type: string
          event_type: string
          id: string
          note: string
          organization_id: string
          shipment_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after_snapshot?: Json | null
          before_snapshot?: Json | null
          created_at?: string
          document_id?: string | null
          entity_id: string
          entity_type: string
          event_type: string
          id?: string
          note: string
          organization_id: string
          shipment_id: string
        }
        Update: {
          actor_id?: string | null
          after_snapshot?: Json | null
          before_snapshot?: Json | null
          created_at?: string
          document_id?: string | null
          entity_id?: string
          entity_type?: string
          event_type?: string
          id?: string
          note?: string
          organization_id?: string
          shipment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_review_events_document_org_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_review_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_review_events_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      shipments: {
        Row: {
          air_waybill_number: string | null
          bill_of_lading_number: string | null
          booking_reference: string | null
          cargo_description: string | null
          carrier: string | null
          consignee: string | null
          consignee_email: string | null
          consignee_notification_consent_at: string | null
          consignee_phone: string | null
          container_numbers: string[]
          country_of_origin: string | null
          created_at: string
          created_by: string | null
          customs_required: boolean
          declared_currency: string | null
          declared_value: number | null
          demurrage_currency: string | null
          demurrage_deadline: string | null
          destination_port: string | null
          destination_unlocode: string | null
          driver_name: string | null
          estimated_demurrage_daily_rate: number | null
          free_time_days: number
          freight_payment_terms: string | null
          gross_weight: number | null
          house_bill_of_lading_number: string | null
          hs_codes: string[]
          id: string
          incoterms: string | null
          measurement_cbm: number | null
          net_weight: number | null
          net_weight_unit: string | null
          notify_party: string | null
          organization_id: string
          origin_port: string | null
          origin_unlocode: string | null
          package_count: number | null
          package_unit: string | null
          public_tracking_enabled: boolean
          public_tracking_token_hash: string | null
          reference: string | null
          risk_level: string
          scac: string | null
          shipper: string | null
          status: Database["public"]["Enums"]["shipment_status"]
          tracking_number: string | null
          transport_mode: string | null
          updated_at: string
          updated_by: string | null
          vehicle_registration: string | null
          vessel_eta: string | null
          vessel_or_flight_number: string | null
          weight_unit: string | null
        }
        ComputedFields: never
        Insert: {
          air_waybill_number?: string | null
          bill_of_lading_number?: string | null
          booking_reference?: string | null
          cargo_description?: string | null
          carrier?: string | null
          consignee?: string | null
          consignee_email?: string | null
          consignee_notification_consent_at?: string | null
          consignee_phone?: string | null
          container_numbers?: string[]
          country_of_origin?: string | null
          created_at?: string
          created_by?: string | null
          customs_required?: boolean
          declared_currency?: string | null
          declared_value?: number | null
          demurrage_currency?: string | null
          demurrage_deadline?: string | null
          destination_port?: string | null
          destination_unlocode?: string | null
          driver_name?: string | null
          estimated_demurrage_daily_rate?: number | null
          free_time_days?: number
          freight_payment_terms?: string | null
          gross_weight?: number | null
          house_bill_of_lading_number?: string | null
          hs_codes?: string[]
          id?: string
          incoterms?: string | null
          measurement_cbm?: number | null
          net_weight?: number | null
          net_weight_unit?: string | null
          notify_party?: string | null
          organization_id: string
          origin_port?: string | null
          origin_unlocode?: string | null
          package_count?: number | null
          package_unit?: string | null
          public_tracking_enabled?: boolean
          public_tracking_token_hash?: string | null
          reference?: string | null
          risk_level?: string
          scac?: string | null
          shipper?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          tracking_number?: string | null
          transport_mode?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_registration?: string | null
          vessel_eta?: string | null
          vessel_or_flight_number?: string | null
          weight_unit?: string | null
        }
        Update: {
          air_waybill_number?: string | null
          bill_of_lading_number?: string | null
          booking_reference?: string | null
          cargo_description?: string | null
          carrier?: string | null
          consignee?: string | null
          consignee_email?: string | null
          consignee_notification_consent_at?: string | null
          consignee_phone?: string | null
          container_numbers?: string[]
          country_of_origin?: string | null
          created_at?: string
          created_by?: string | null
          customs_required?: boolean
          declared_currency?: string | null
          declared_value?: number | null
          demurrage_currency?: string | null
          demurrage_deadline?: string | null
          destination_port?: string | null
          destination_unlocode?: string | null
          driver_name?: string | null
          estimated_demurrage_daily_rate?: number | null
          free_time_days?: number
          freight_payment_terms?: string | null
          gross_weight?: number | null
          house_bill_of_lading_number?: string | null
          hs_codes?: string[]
          id?: string
          incoterms?: string | null
          measurement_cbm?: number | null
          net_weight?: number | null
          net_weight_unit?: string | null
          notify_party?: string | null
          organization_id?: string
          origin_port?: string | null
          origin_unlocode?: string | null
          package_count?: number | null
          package_unit?: string | null
          public_tracking_enabled?: boolean
          public_tracking_token_hash?: string | null
          reference?: string | null
          risk_level?: string
          scac?: string | null
          shipper?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          tracking_number?: string | null
          transport_mode?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_registration?: string | null
          vessel_eta?: string | null
          vessel_or_flight_number?: string | null
          weight_unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tracking_events: {
        Row: {
          created_at: string
          created_by: string | null
          event_code: string
          event_description: string | null
          id: string
          location: string | null
          occurred_at: string
          organization_id: string
          payload: NonNullable<Json>
          shipment_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          event_code: string
          event_description?: string | null
          id?: string
          location?: string | null
          occurred_at?: string
          organization_id: string
          payload?: NonNullable<Json>
          shipment_id: string
          source?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          event_code?: string
          event_description?: string | null
          id?: string
          location?: string | null
          occurred_at?: string
          organization_id?: string
          payload?: NonNullable<Json>
          shipment_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "tracking_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracking_events_organization_id_shipment_id_fkey"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      approve_kyrqen_financial_release_override: {
        Args: {
          p_currency: string
          p_customer_reference: string
          p_reason: string
          p_release_type: string
          p_shipment_amount: number
          p_shipment_id: string
        }
        Returns: Json
      }
      approve_shipment_draft: {
        Args: { p_document_id: string; p_override_reason?: string }
        Returns: Json
      }
      approve_shipment_draft_idempotent: {
        Args: {
          p_document_id: string
          p_idempotency_key: string
          p_override_reason: string
        }
        Returns: Json
      }
      assign_kyrqen_shipment_operator: {
        Args: {
          p_assigned_user_id: string
          p_organization_id: string
          p_shipment_id: string
        }
        Returns: Json
      }
      begin_kyrqen_document_retry: {
        Args: { p_document_id: string; p_organization_id: string }
        Returns: Json
      }
      change_kyrqen_member_role: {
        Args: {
          p_organization_id: string
          p_role: Database["public"]["Enums"]["organization_role"]
          p_user_id: string
        }
        Returns: Json
      }
      claim_kyrqen_webhook_outbox: {
        Args: { p_limit?: number }
        Returns: {
          attempt_count: number
          endpoint_id: string
          event_type: string
          id: string
          organization_id: string
          payload: Json
        }[]
      }
      claim_public_demo_rate_limit: {
        Args: { p_key_hash: string; p_limit: number; p_window_seconds: number }
        Returns: Json
      }
      complete_counterparty_intake_upload: {
        Args: { p_sha256: string; p_token: string; p_upload_id: string }
        Returns: Json
      }
      create_counterparty_intake_token: {
        Args: {
          p_expires_in_hours: number
          p_label: string
          p_max_files: number
          p_max_total_bytes: number
          p_recipient_email: string
          p_shipment_id: string
        }
        Returns: Json
      }
      create_invoice_charge_audit: {
        Args: {
          p_currency: string
          p_dispute_email_draft?: string
          p_invoice_document_id?: string
          p_line_items: Json
          p_organization_id: string
          p_quote_document_id?: string
          p_shipment_id?: string
        }
        Returns: string
      }
      decide_shipment_field_correction: {
        Args: { p_correction_id: string; p_decision: string; p_note?: string }
        Returns: Json
      }
      evaluate_kyrqen_shipment_release_gate: {
        Args: {
          p_currency: string
          p_customer_reference: string
          p_release_type: string
          p_shipment_amount: number
          p_shipment_id: string
        }
        Returns: Json
      }
      finalize_kyrqen_document: {
        Args: {
          p_document_id: string
          p_document_type: string
          p_extracted_data: Json
          p_extraction_provider: string
          p_field_evidence: Json
          p_missing_fields: string[]
          p_organization_id: string
          p_processing_error: string
          p_processing_status: string
        }
        Returns: Json
      }
      finalize_kyrqen_inbound_document: {
        Args: {
          p_document_id: string
          p_document_type: string
          p_extracted_data: Json
          p_field_evidence: Json
          p_missing_fields: string[]
          p_organization_id: string
          p_processing_error: string
          p_processing_status: string
        }
        Returns: Json
      }
      finish_kyrqen_usage_reservation: {
        Args: {
          p_commit: boolean
          p_organization_id: string
          p_reservation_id: string
        }
        Returns: Json
      }
      finish_kyrqen_webhook_delivery: {
        Args: {
          p_error_code: string
          p_http_status: number
          p_outbox_id: string
          p_success: boolean
        }
        Returns: Json
      }
      get_counterparty_intake_info: { Args: { p_token: string }; Returns: Json }
      get_counterparty_upload_path: {
        Args: { p_token: string; p_upload_id: string }
        Returns: string
      }
      get_kyrqen_customs_preflight_state: {
        Args: { p_document_id: string }
        Returns: Json
      }
      get_kyrqen_public_tracking: {
        Args: { p_token_hash: string }
        Returns: Json
      }
      kyrqen_dashboard_risk_counts: {
        Args: { p_organization_ids: string[] }
        Returns: {
          open_cross_document_findings: number
          overdue_pending_reviews: number
          shipments_missing_incoterms: number
        }[]
      }
      link_kyrqen_supporting_document: {
        Args: { p_document_id: string; p_shipment_id: string }
        Returns: Json
      }
      list_kyrqen_retention_candidates: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          document_id: string
          file_name: string
          organization_id: string
          retention_days: number
          storage_path: string
        }[]
      }
      mark_kyrqen_source_purged: {
        Args: { p_document_id: string }
        Returns: Json
      }
      prepare_counterparty_intake_upload: {
        Args: {
          p_content_type: string
          p_contributor_email: string
          p_contributor_name: string
          p_contributor_note: string
          p_file_name: string
          p_file_size: number
          p_token: string
        }
        Returns: Json
      }
      propose_shipment_field_correction: {
        Args: {
          p_document_id: string
          p_field_key: string
          p_note: string
          p_proposed_value: Json
        }
        Returns: Json
      }
      record_kyrqen_customs_preflight: {
        Args: {
          p_actor_id: string
          p_document_id: string
          p_engine: string
          p_engine_version: string
          p_evidence_snapshot: Json
          p_extracted_snapshot: Json
          p_findings: Json
          p_risk_reference_revision: number
          p_score: number
          p_status: string
        }
        Returns: Json
      }
      record_kyrqen_scan_review: {
        Args: { p_document_id: string; p_note: string }
        Returns: Json
      }
      record_kyrqen_trade_risk_decision: {
        Args: {
          p_decision: string
          p_decision_note: string
          p_preflight_run_id: string
        }
        Returns: Json
      }
      register_kyrqen_document_upload: {
        Args: {
          p_content_type: string
          p_document_id: string
          p_file_name: string
          p_file_size: number
          p_organization_id: string
          p_sha256: string
          p_storage_path: string
        }
        Returns: Json
      }
      register_kyrqen_tracking_token: {
        Args: { p_shipment_id: string; p_token_hash: string }
        Returns: Json
      }
      reject_counterparty_intake_upload: {
        Args: { p_reason: string; p_token: string; p_upload_id: string }
        Returns: Json
      }
      reject_kyrqen_document: { Args: { p_document_id: string }; Returns: Json }
      reject_kyrqen_document_with_reason: {
        Args: { p_document_id: string; p_reason: string }
        Returns: Json
      }
      remove_kyrqen_member: {
        Args: { p_organization_id: string; p_user_id: string }
        Returns: Json
      }
      reserve_kyrqen_ocr_pages: {
        Args: {
          p_organization_id: string
          p_page_count: number
          p_reservation_id: string
        }
        Returns: Json
      }
      reserve_kyrqen_packet_slot: {
        Args: { p_organization_id: string; p_reservation_id: string }
        Returns: Json
      }
      resolve_shipment_discrepancy: {
        Args: { p_discrepancy_id: string; p_note: string; p_resolution: string }
        Returns: Json
      }
      revoke_counterparty_intake_token: {
        Args: { p_token_id: string }
        Returns: Json
      }
      update_kyrqen_document_draft: {
        Args: {
          p_document_id: string
          p_document_type: string
          p_extracted_data: Json
          p_field_evidence: Json
          p_missing_fields: string[]
        }
        Returns: Json
      }
    }
    Enums: {
      document_status:
        | "uploaded"
        | "processing"
        | "processed"
        | "needs_review"
        | "failed"
      document_type:
        | "bill_of_lading"
        | "commercial_invoice"
        | "packing_list"
        | "customs_declaration"
        | "other"
        | "unknown"
        | "consignment_note"
        | "delivery_order"
        | "air_waybill"
        | "certificate_of_origin"
      organization_role:
        | "owner"
        | "admin"
        | "org_admin"
        | "ops"
        | "senior_operator"
        | "junior_clerk"
        | "finance"
        | "viewer"
        | "auditor"
      shipment_status:
        | "document_received"
        | "booked"
        | "in_transit"
        | "arrived"
        | "delivered"
        | "exception"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      document_status: [
        "uploaded",
        "processing",
        "processed",
        "needs_review",
        "failed",
      ],
      document_type: [
        "bill_of_lading",
        "commercial_invoice",
        "packing_list",
        "customs_declaration",
        "other",
        "unknown",
        "consignment_note",
        "delivery_order",
        "air_waybill",
        "certificate_of_origin",
      ],
      organization_role: [
        "owner",
        "admin",
        "org_admin",
        "ops",
        "senior_operator",
        "junior_clerk",
        "finance",
        "viewer",
        "auditor",
      ],
      shipment_status: [
        "document_received",
        "booked",
        "in_transit",
        "arrived",
        "delivered",
        "exception",
      ],
    },
  },
} as const
