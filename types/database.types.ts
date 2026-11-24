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
          customs_review_warnings: string[]
          hs_code_review_status: string
          hs_code_suggestions: Json
          content_type: string
          created_at: string
          document_type: Database["public"]["Enums"]["document_type"]
          extracted_data: Json | null
          extraction_provider: string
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
          source_email_message_id: string | null
          source_email_attachment_name: string | null
          shipment_id: string | null
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          customs_review_warnings?: string[]
          hs_code_review_status?: string
          hs_code_suggestions?: Json
          content_type?: string
          created_at?: string
          document_type?: Database["public"]["Enums"]["document_type"]
          extracted_data?: Json | null
          extraction_provider?: string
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
          source_email_message_id?: string | null
          source_email_attachment_name?: string | null
          shipment_id?: string | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          customs_review_warnings?: string[]
          hs_code_review_status?: string
          hs_code_suggestions?: Json
          content_type?: string
          created_at?: string
          document_type?: Database["public"]["Enums"]["document_type"]
          extracted_data?: Json | null
          extraction_provider?: string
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
          source_email_message_id?: string | null
          source_email_attachment_name?: string | null
          shipment_id?: string | null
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
            foreignKeyName: "document_reconciliations_shipment_org_fk"
            columns: ["organization_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["organization_id", "id"]
          },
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
            foreignKeyName: "document_reconciliations_packing_org_fk"
            columns: ["organization_id", "packing_list_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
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
          invoiced_line_items: Json
          invoiced_total: number | null
          line_item_variances: Json
          organization_id: string
          quote_document_id: string | null
          quoted_line_items: Json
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
          invoiced_line_items?: Json
          invoiced_total?: number | null
          line_item_variances?: Json
          organization_id: string
          quote_document_id?: string | null
          quoted_line_items?: Json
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
          invoiced_line_items?: Json
          invoiced_total?: number | null
          line_item_variances?: Json
          organization_id?: string
          quote_document_id?: string | null
          quoted_line_items?: Json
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
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          inbound_email_alias: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          inbound_email_alias?: string
          name?: string
          slug?: string
          updated_at?: string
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
      shipments: {
        Row: {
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
          free_time_days: number
          vessel_eta: string | null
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
          free_time_days?: number
          vessel_eta?: string | null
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
          free_time_days?: number
          vessel_eta?: string | null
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
      kyrqen_create_carrier_charge_audit: {
        Args: {
          p_shipment_id: string
          p_quote_document_id: string
          p_invoice_document_id: string
          p_currency: string
          p_quoted_total: number | null
          p_invoiced_total: number | null
          p_discrepancy_total: number
          p_quoted_line_items: Json
          p_invoiced_line_items: Json
          p_line_item_variances: Json
          p_findings: Json
          p_dispute_email_draft: string
        }
        Returns: string
      }
      kyrqen_update_shipment_free_time: {
        Args: {
          p_shipment_id: string
          p_vessel_eta: string | null
          p_free_time_days: number
          p_demurrage_deadline: string | null
        }
        Returns: undefined
      }
      kyrqen_dashboard_risk_counts: {
        Args: { p_organization_ids: string[] }
        Returns: {
          open_cross_document_findings: number
          overdue_pending_reviews: number
          shipments_missing_incoterms: number
        }[]
      }
      get_kyrqen_public_tracking: {
        Args: { p_token_hash: string }
        Returns: Json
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
        | "consignment_note"
        | "commercial_invoice"
        | "delivery_order"
        | "packing_list"
        | "bill_of_lading"
        | "air_waybill"
        | "customs_declaration"
        | "other"
        | "unknown"
      organization_role: "owner" | "admin" | "ops" | "finance" | "viewer"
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
        "consignment_note",
        "commercial_invoice",
        "delivery_order",
        "packing_list",
        "bill_of_lading",
        "air_waybill",
        "customs_declaration",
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
