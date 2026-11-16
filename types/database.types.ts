// Generated from the Kyrqen Supabase project. Regenerate after schema changes.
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
          shipment_id: string | null
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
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
          shipment_id?: string | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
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
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      shipments: {
        Row: {
          cargo_description: string | null
          carrier: string | null
          consignee_email: string | null
          consignee_notification_consent_at: string | null
          consignee_phone: string | null
          customs_required: boolean
          consignee: string | null
          container_numbers: string[]
          created_at: string
          created_by: string | null
          demurrage_currency: string | null
          demurrage_deadline: string | null
          destination_port: string | null
          estimated_demurrage_daily_rate: number | null
          gross_weight: number | null
          id: string
          incoterms: string | null
          organization_id: string
          origin_port: string | null
          public_tracking_enabled: boolean
          public_tracking_token_hash: string | null
          reference: string | null
          risk_level: string
          shipper: string | null
          status: Database["public"]["Enums"]["shipment_status"]
          tracking_number: string | null
          updated_at: string
          updated_by: string | null
          vessel_or_flight_number: string | null
          weight_unit: string | null
        }
        Insert: {
          cargo_description?: string | null
          carrier?: string | null
          consignee_email?: string | null
          consignee_notification_consent_at?: string | null
          consignee_phone?: string | null
          customs_required?: boolean
          consignee_email?: string | null
          consignee_notification_consent_at?: string | null
          consignee_phone?: string | null
          customs_required?: boolean
          consignee?: string | null
          container_numbers?: string[]
          created_at?: string
          created_by?: string | null
          demurrage_currency?: string | null
          demurrage_deadline?: string | null
          destination_port?: string | null
          estimated_demurrage_daily_rate?: number | null
          gross_weight?: number | null
          id?: string
          incoterms?: string | null
          organization_id: string
          origin_port?: string | null
          public_tracking_enabled?: boolean
          public_tracking_token_hash?: string | null
          reference?: string | null
          risk_level?: string
          shipper?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          tracking_number?: string | null
          updated_at?: string
          updated_by?: string | null
          vessel_or_flight_number?: string | null
          weight_unit?: string | null
        }
        Update: {
          cargo_description?: string | null
          carrier?: string | null
          consignee?: string | null
          container_numbers?: string[]
          created_at?: string
          created_by?: string | null
          demurrage_currency?: string | null
          demurrage_deadline?: string | null
          destination_port?: string | null
          estimated_demurrage_daily_rate?: number | null
          gross_weight?: number | null
          id?: string
          incoterms?: string | null
          organization_id?: string
          origin_port?: string | null
          public_tracking_enabled?: boolean
          public_tracking_token_hash?: string | null
          reference?: string | null
          risk_level?: string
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
      [_ in never]: never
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
        "bill_of_lading",
        "commercial_invoice",
        "packing_list",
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
