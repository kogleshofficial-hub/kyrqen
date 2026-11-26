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
          prev_hash: string
          entry_hash: string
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
          prev_hash?: string
          entry_hash?: string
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
          prev_hash?: string
          entry_hash?: string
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
      document_extraction_rate_limits: {
        Row: {
          id: number
          organization_id: string
          user_id: string
          requested_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          user_id: string
          requested_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          user_id?: string
          requested_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_extraction_rate_limits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          }
        ]
      }
      document_reconciliations: {
        Row: {
          bill_of_lading_document_id: string
          commercial_invoice_document_id: string
          created_at: string
          created_by: string | null
          findings: Json
          id: string
          organization_id: string
          packing_list_document_id: string
          shipment_id: string
          status: string
          summary: string
          updated_at: string
        }
        Insert: {
          bill_of_lading_document_id: string
          commercial_invoice_document_id: string
          created_at?: string
          created_by?: string | null
          findings?: Json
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
          findings?: Json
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
      document_extractions: {
        Row: {
          id: string
          organization_id: string
          document_id: string
          file_sha256: string
          extraction_provider: string
          extracted_data: Json
          field_evidence: Json
          processing_status: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          document_id: string
          file_sha256: string
          extraction_provider: string
          extracted_data: Json
          field_evidence?: Json
          processing_status: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          document_id?: string
          file_sha256?: string
          extraction_provider?: string
          extracted_data?: Json
          field_evidence?: Json
          processing_status?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_extractions_org_document_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: true
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          }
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
          field_evidence: Json
          file_name: string
          file_sha256: string
          file_size: number
          id: string
          missing_fields: string[]
          organization_id: string
          processing_error: string | null
          processing_status: Database["public"]["Enums"]["document_status"]
          sha256: string
          shipment_id: string | null
          source_email_attachment_name: string | null
          source_email_message_id: string | null
          storage_bucket: string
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
          extraction_provider?: string
          extraction_review_status?: string
          field_evidence?: Json
          file_name: string
          file_sha256?: string
          file_size: number
          id?: string
          missing_fields?: string[]
          organization_id: string
          processing_error?: string | null
          processing_status?: Database["public"]["Enums"]["document_status"]
          sha256: string
          shipment_id?: string | null
          source_email_attachment_name?: string | null
          source_email_message_id?: string | null
          storage_bucket?: string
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
          field_evidence?: Json
          file_name?: string
          file_sha256?: string
          file_size?: number
          id?: string
          missing_fields?: string[]
          organization_id?: string
          processing_error?: string | null
          processing_status?: Database["public"]["Enums"]["document_status"]
          sha256?: string
          shipment_id?: string | null
          source_email_attachment_name?: string | null
          source_email_message_id?: string | null
          storage_bucket?: string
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
          organization_id: string
          processed_at: string | null
          processing_error: string | null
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
          organization_id: string
          processed_at?: string | null
          processing_error?: string | null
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
          organization_id?: string
          processed_at?: string | null
          processing_error?: string | null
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
          requires_review?: boolean | null
          variance_amount?: number | null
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
          requires_review?: boolean | null
          variance_amount?: number | null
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
          member_status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          role?: Database["public"]["Enums"]["organization_role"]
          member_status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["organization_role"]
          member_status?: string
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
          billing_cycle_start: string
          created_at: string
          created_by: string
          current_month_shipments: number
          id: string
          inbound_email_alias: string
          is_founding_partner: boolean
          monthly_shipment_limit: number
          name: string
          plan_tier: string
          slug: string
          updated_at: string
        }
        Insert: {
          billing_cycle_start?: string
          created_at?: string
          created_by: string
          current_month_shipments?: number
          id?: string
          inbound_email_alias: string
          is_founding_partner?: boolean
          monthly_shipment_limit?: number
          name: string
          plan_tier?: string
          slug: string
          updated_at?: string
        }
        Update: {
          billing_cycle_start?: string
          created_at?: string
          created_by?: string
          current_month_shipments?: number
          id?: string
          inbound_email_alias?: string
          is_founding_partner?: boolean
          monthly_shipment_limit?: number
          name?: string
          plan_tier?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      public_tracking_links: {
        Row: {
          id: string
          organization_id: string
          shipment_id: string
          token_hash: string
          expires_at: string
          revoked_at: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          shipment_id: string
          token_hash: string
          expires_at?: string
          revoked_at?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          shipment_id?: string
          token_hash?: string
          expires_at?: string
          revoked_at?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_tracking_links_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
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
      reconciliation_findings: {
        Row: {
          id: string
          organization_id: string
          shipment_id: string
          finding_code: string
          field_key: string
          severity: string
          status: string
          title: string
          description: string
          expected_value: Json | null
          observed_value: Json | null
          source_document_ids: string[]
          created_by: string | null
          resolved_by: string | null
          resolved_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          shipment_id: string
          finding_code: string
          field_key: string
          severity: string
          status?: string
          title: string
          description: string
          expected_value?: Json | null
          observed_value?: Json | null
          source_document_ids?: string[]
          created_by?: string | null
          resolved_by?: string | null
          resolved_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          shipment_id?: string
          finding_code?: string
          field_key?: string
          severity?: string
          status?: string
          title?: string
          description?: string
          expected_value?: Json | null
          observed_value?: Json | null
          source_document_ids?: string[]
          created_by?: string | null
          resolved_by?: string | null
          resolved_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reconciliation_findings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reconciliation_findings_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          }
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
      shipment_documents: {
        Row: {
          organization_id: string
          shipment_id: string
          document_id: string
          linked_by: string | null
          linked_at: string
        }
        Insert: {
          organization_id: string
          shipment_id: string
          document_id: string
          linked_by?: string | null
          linked_at?: string
        }
        Update: {
          organization_id?: string
          shipment_id?: string
          document_id?: string
          linked_by?: string | null
          linked_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_documents_org_shipment_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "shipment_documents_org_document_fk"
            columns: ["organization_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["organization_id", "id"]
          }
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
      approve_document_to_shipment: {
        Args: { p_document_id: string }
        Returns: string
      }
      consume_document_extraction_rate_limit: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      get_public_shipment_tracking: {
        Args: { raw_token: string }
        Returns: Json
      }
      has_org_role: {
        Args: { allowed_roles: string[]; target_org_id: string }
        Returns: boolean
      }
      is_org_member: {
        Args: { target_org_id: string }
        Returns: boolean
      }
      reject_kyrqen_document: {
        Args: { p_document_id: string }
        Returns: undefined
      }
      register_public_shipment_tracking_link: {
        Args: { p_expires_at?: string; p_shipment_id: string; p_token_hash: string }
        Returns: string
      }
      begin_kyrqen_document_retry: {
        Args: { p_document_id: string; p_organization_id: string }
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
      get_kyrqen_public_tracking: {
        Args: { p_token_hash: string }
        Returns: Json
      }
      kyrqen_dashboard_free_time_alert_count: {
        Args: { p_organization_ids: string[] }
        Returns: number
      }
      kyrqen_dashboard_risk_counts: {
        Args: { p_organization_ids: string[] }
        Returns: {
          open_cross_document_findings: number
          overdue_pending_reviews: number
          shipments_missing_incoterms: number
        }[]
      }
      register_kyrqen_tracking_token: {
        Args: { p_shipment_id: string; p_token_hash: string }
        Returns: Json
      }
      review_kyrqen_document: {
        Args: { p_decision: string; p_document_id: string }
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
      organization_role: "owner" | "admin" | "ops" | "operator" | "auditor" | "external_viewer" | "finance" | "viewer"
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
      ],
      organization_role: ["owner", "admin", "ops", "operator", "auditor", "external_viewer", "finance", "viewer"],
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
