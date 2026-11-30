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
          metadata: Json
          organization_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: Json
          organization_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: Json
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
      documents: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          content_type: string
          created_at: string
          document_type: Database["public"]["Enums"]["document_type"]
          extracted_data: Json | null
          extraction_review_status: string
          field_evidence: Json
          file_name: string
          file_size: number
          id: string
          missing_fields: string[]
          organization_id: string
          processing_error: string | null
          processing_status: Database["public"]["Enums"]["document_status"]
          sha256: string
          source_file_purged_at: string | null
          shipment_id: string | null
          source_email_attachment_name: string | null
          source_email_message_id: string | null
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          content_type?: string
          created_at?: string
          document_type?: Database["public"]["Enums"]["document_type"]
          extracted_data?: Json | null
          extraction_review_status?: string
          field_evidence?: Json
          file_name: string
          file_size: number
          id?: string
          missing_fields?: string[]
          organization_id: string
          processing_error?: string | null
          processing_status?: Database["public"]["Enums"]["document_status"]
          sha256: string
          source_file_purged_at?: string | null
          shipment_id?: string | null
          source_email_attachment_name?: string | null
          source_email_message_id?: string | null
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
          extraction_review_status?: string
          field_evidence?: Json
          file_name?: string
          file_size?: number
          id?: string
          missing_fields?: string[]
          organization_id?: string
          processing_error?: string | null
          processing_status?: Database["public"]["Enums"]["document_status"]
          sha256?: string
          source_file_purged_at?: string | null
          shipment_id?: string | null
          source_email_attachment_name?: string | null
          source_email_message_id?: string | null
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
      inbound_email_events: {
        Row: {
          attachments_count: number
          id: string
          match_status: string
          matched_shipment_id: string | null
          organization_id: string
          processed_at: string | null
          processing_error: string | null
          processing_started_at: string | null
          processing_attempts: number
          processing_status: string
          provider: string
          provider_message_id: string
          received_at: string
          sender: string | null
          subject: string | null
        }
        Insert: {
          attachments_count?: number
          id?: string
          match_status?: string
          matched_shipment_id?: string | null
          organization_id: string
          processed_at?: string | null
          processing_error?: string | null
          processing_started_at?: string | null
          processing_attempts?: number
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
          processing_error?: string | null
          processing_started_at?: string | null
          processing_attempts?: number
          processing_status?: string
          provider?: string
          provider_message_id?: string
          received_at?: string
          sender?: string | null
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inbound_email_events_organization_id_fkey"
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
      invoice_audits: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string | null
          discrepancy_total: number | null
          dispute_email_draft: string | null
          findings: Json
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
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string | null
          discrepancy_total?: number | null
          dispute_email_draft?: string | null
          findings?: Json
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
          findings?: Json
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
      organization_members: {
        Row: {
          created_at: string
          organization_id: string
          role: Database["public"]["Enums"]["organization_role"]
          user_id: string
        }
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
      organizations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          inbound_email_alias: string
          name: string
          slug: string
          updated_at: string
          plan_tier: string
          retention_days: number
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          billing_status: string
          billing_period_end: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          inbound_email_alias?: string
          name: string
          slug: string
          updated_at?: string
          plan_tier?: string
          retention_days?: number
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          billing_status?: string
          billing_period_end?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          inbound_email_alias?: string
          name?: string
          slug?: string
          updated_at?: string
          plan_tier?: string
          retention_days?: number
        }
        Relationships: []
      }
      organization_webhook_endpoints: {
        Row: {
          id: string
          organization_id: string
          endpoint_url: string
          description: string
          encrypted_secret: string
          secret_iv: string
          secret_auth_tag: string
          secret_key_version: number
          event_types: string[]
          enabled: boolean
          created_by: string | null
          created_at: string
          updated_at: string
          last_success_at: string | null
          last_failure_at: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          endpoint_url: string
          description?: string
          encrypted_secret: string
          secret_iv: string
          secret_auth_tag: string
          secret_key_version?: number
          event_types?: string[]
          enabled?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
          last_success_at?: string | null
          last_failure_at?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          endpoint_url?: string
          description?: string
          encrypted_secret?: string
          secret_iv?: string
          secret_auth_tag?: string
          secret_key_version?: number
          event_types?: string[]
          enabled?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
          last_success_at?: string | null
          last_failure_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_webhook_endpoints_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          }
        ]
      }
      organization_webhook_outbox: {
        Row: {
          id: string
          organization_id: string
          endpoint_id: string
          source_audit_log_id: string
          event_type: string
          idempotency_key: string
          payload: Json
          delivery_status: string
          attempt_count: number
          next_attempt_at: string
          locked_at: string | null
          delivered_at: string | null
          last_http_status: number | null
          last_error_code: string | null
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          endpoint_id: string
          source_audit_log_id: string
          event_type: string
          idempotency_key: string
          payload: Json
          delivery_status?: string
          attempt_count?: number
          next_attempt_at?: string
          locked_at?: string | null
          delivered_at?: string | null
          last_http_status?: number | null
          last_error_code?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          endpoint_id?: string
          source_audit_log_id?: string
          event_type?: string
          idempotency_key?: string
          payload?: Json
          delivery_status?: string
          attempt_count?: number
          next_attempt_at?: string
          locked_at?: string | null
          delivered_at?: string | null
          last_http_status?: number | null
          last_error_code?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_webhook_outbox_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_webhook_outbox_endpoint_id_fkey"
            columns: ["endpoint_id"]
            isOneToOne: false
            referencedRelation: "organization_webhook_endpoints"
            referencedColumns: ["id"]
          }
        ]
      }
      organization_notifications: {
        Row: {
          id: string
          organization_id: string
          inbound_email_event_id: string | null
          notification_type: string
          title: string
          body: string
          document_ids: string[]
          created_at: string
          read_at: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          inbound_email_event_id?: string | null
          notification_type: string
          title: string
          body: string
          document_ids?: string[]
          created_at?: string
          read_at?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          inbound_email_event_id?: string | null
          notification_type?: string
          title?: string
          body?: string
          document_ids?: string[]
          created_at?: string
          read_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_notifications_inbound_email_event_id_fkey"
            columns: ["inbound_email_event_id"]
            isOneToOne: false
            referencedRelation: "inbound_email_events"
            referencedColumns: ["id"]
          }
        ]
      }
      organization_usage_monthly: {
        Row: {
          organization_id: string
          usage_month: string
          packets_processed: number
          ocr_pages_used: number
          active_seats: number
          updated_at: string
        }
        Insert: {
          organization_id: string
          usage_month: string
          packets_processed?: number
          ocr_pages_used?: number
          active_seats?: number
          updated_at?: string
        }
        Update: {
          organization_id?: string
          usage_month?: string
          packets_processed?: number
          ocr_pages_used?: number
          active_seats?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_usage_monthly_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          }
        ]
      }
      public_tracking_secrets: {
        Row: {
          created_at: string
          organization_id: string
          shipment_id: string
          token: string
        }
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
      shipment_discrepancies: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          field_key: string
          id: string
          observed_values: Json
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
        Insert: {
          created_at?: string
          created_by?: string | null
          description: string
          field_key: string
          id?: string
          observed_values?: Json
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
          observed_values?: Json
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
            foreignKeyName: "shipment_review_events_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_review_events_document_org_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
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
          proposed_value: Json
          reviewed_at: string | null
          reviewed_by: string | null
          shipment_id: string
          shipment_original_value: Json | null
          shipment_original_value_present: boolean
          source_evidence: Json
          status: string
        }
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
          proposed_value: Json
          reviewed_at?: string | null
          reviewed_by?: string | null
          shipment_id: string
          shipment_original_value?: Json | null
          shipment_original_value_present?: boolean
          source_evidence?: Json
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
          proposed_value?: Json
          reviewed_at?: string | null
          reviewed_by?: string | null
          shipment_id?: string
          shipment_original_value?: Json | null
          shipment_original_value_present?: boolean
          source_evidence?: Json
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_field_corrections_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_field_corrections_document_org_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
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
          created_at: string
          created_by: string | null
          customs_required: boolean
          declared_currency: string | null
          declared_value: number | null
          demurrage_currency: string | null
          demurrage_deadline: string | null
          destination_port: string | null
          destination_unlocode: string | null
          estimated_demurrage_daily_rate: number | null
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
          updated_at: string
          updated_by: string | null
          vessel_or_flight_number: string | null
          weight_unit: string | null
        }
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
          created_at?: string
          created_by?: string | null
          customs_required?: boolean
          declared_currency?: string | null
          declared_value?: number | null
          demurrage_currency?: string | null
          demurrage_deadline?: string | null
          destination_port?: string | null
          destination_unlocode?: string | null
          estimated_demurrage_daily_rate?: number | null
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
          updated_at?: string
          updated_by?: string | null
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
          created_at?: string
          created_by?: string | null
          customs_required?: boolean
          declared_currency?: string | null
          declared_value?: number | null
          demurrage_currency?: string | null
          demurrage_deadline?: string | null
          destination_port?: string | null
          destination_unlocode?: string | null
          estimated_demurrage_daily_rate?: number | null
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
          updated_at?: string
          updated_by?: string | null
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
          payload: Json
          shipment_id: string
          source: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          event_code: string
          event_description?: string | null
          id?: string
          location?: string | null
          occurred_at?: string
          organization_id: string
          payload?: Json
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
          payload?: Json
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
      claim_public_demo_rate_limit: {
        Args: {
          p_key_hash: string
          p_limit: number
          p_window_seconds: number
        }
        Returns: Json
      }
      decide_shipment_field_correction: {
        Args: {
          p_correction_id: string
          p_decision: string
          p_note?: string | null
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
      resolve_shipment_discrepancy: {
        Args: {
          p_discrepancy_id: string
          p_note: string
          p_resolution: string
        }
        Returns: Json
      }
      complete_counterparty_intake_upload: {
        Args: { p_token: string; p_upload_id: string; p_sha256: string }
        Returns: Json
      }
      create_counterparty_intake_token: {
        Args: {
          p_expires_in_hours: number
          p_label: string
          p_max_files: number
          p_max_total_bytes: number
          p_recipient_email: string | null
          p_shipment_id: string
        }
        Returns: Json
      }
      get_counterparty_intake_info: {
        Args: { p_token: string }
        Returns: Json
      }
      get_counterparty_upload_path: {
        Args: { p_token: string; p_upload_id: string }
        Returns: string
      }
      prepare_counterparty_intake_upload: {
        Args: {
          p_contributor_email: string | null
          p_contributor_name: string | null
          p_contributor_note: string | null
          p_content_type: string
          p_file_name: string
          p_file_size: number
          p_token: string
        }
        Returns: Json
      }
      reject_counterparty_intake_upload: {
        Args: { p_reason: string | null; p_token: string; p_upload_id: string }
        Returns: Json
      }
      revoke_counterparty_intake_token: {
        Args: { p_token_id: string }
        Returns: Json
      }
      link_kyrqen_supporting_document: {
        Args: {
          p_document_id: string
          p_shipment_id: string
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
      approve_shipment_draft: {
        Args: {
          p_document_id: string
          p_override_reason?: string | null
        }
        Returns: Json
      }
      approve_shipment_draft_idempotent: {
        Args: {
          p_document_id: string
          p_override_reason: string | null
          p_idempotency_key: string
        }
        Returns: Json
      }
      reject_kyrqen_document: {
        Args: {
          p_document_id: string
        }
        Returns: Json
      }
      reject_kyrqen_document_with_reason: {
        Args: {
          p_document_id: string
          p_reason: string
        }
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
      change_kyrqen_member_role: {
        Args: {
          p_organization_id: string
          p_user_id: string
          p_role: Database["public"]["Enums"]["organization_role"]
        }
        Returns: Json
      }
      reserve_kyrqen_packet_slot: {
        Args: {
          p_organization_id: string
          p_reservation_id: string
        }
        Returns: Json
      }
      reserve_kyrqen_ocr_pages: {
        Args: {
          p_organization_id: string
          p_reservation_id: string
          p_page_count: number
        }
        Returns: Json
      }
      finish_kyrqen_usage_reservation: {
        Args: {
          p_organization_id: string
          p_reservation_id: string
          p_commit: boolean
        }
        Returns: Json
      }
      claim_kyrqen_webhook_outbox: {
        Args: { p_limit?: number }
        Returns: {
          id: string
          organization_id: string
          endpoint_id: string
          event_type: string
          payload: Json
          attempt_count: number
        }[]
      }
      finish_kyrqen_webhook_delivery: {
        Args: {
          p_outbox_id: string
          p_success: boolean
          p_http_status: number | null
          p_error_code: string | null
        }
        Returns: Json
      }
      remove_kyrqen_member: {
        Args: {
          p_organization_id: string
          p_user_id: string
        }
        Returns: Json
      }
      list_kyrqen_retention_candidates: {
        Args: {
          p_limit?: number
        }
        Returns: {
          document_id: string
          organization_id: string
          storage_path: string
          file_name: string
          created_at: string
          retention_days: number
        }[]
      }
      mark_kyrqen_source_purged: {
        Args: {
          p_document_id: string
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
        | "consignment_note"
        | "delivery_order"
        | "air_waybill"
        | "other"
        | "unknown"
      organization_role: "owner" | "admin" | "org_admin" | "ops" | "senior_operator" | "junior_clerk" | "finance" | "viewer" | "auditor"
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
        "consignment_note",
        "delivery_order",
        "air_waybill",
        "other",
        "unknown",
      ],
      organization_role: ["owner", "admin", "ops", "finance", "viewer"],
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
