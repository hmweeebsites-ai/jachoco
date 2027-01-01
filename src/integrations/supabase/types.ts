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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      alert_pings: {
        Row: {
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
        }
        Update: {
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          description_ar: string
          description_en: string
          id: string
          image_url: string | null
          is_active: boolean
          name_ar: string
          name_en: string
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description_ar?: string
          description_en?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          name_ar: string
          name_en: string
          slug: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          description_ar?: string
          description_en?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          name_ar?: string
          name_en?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      delivery_zones: {
        Row: {
          created_at: string
          fee: number
          free_over: number | null
          id: string
          is_active: boolean
          name_ar: string
          name_en: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fee?: number
          free_over?: number | null
          id?: string
          is_active?: boolean
          name_ar: string
          name_en: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          fee?: number
          free_over?: number | null
          id?: string
          is_active?: boolean
          name_ar?: string
          name_en?: string
          sort_order?: number
        }
        Relationships: []
      }
      discounts: {
        Row: {
          code: string
          created_at: string
          ends_at: string | null
          id: string
          is_active: boolean
          kind: string
          max_uses: number | null
          min_order: number
          note: string
          starts_at: string | null
          used_count: number
          value: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          max_uses?: number | null
          min_order?: number
          note?: string
          starts_at?: string | null
          used_count?: number
          value: number
        }
        Update: {
          code?: string
          created_at?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          max_uses?: number | null
          min_order?: number
          note?: string
          starts_at?: string | null
          used_count?: number
          value?: number
        }
        Relationships: []
      }
      notification_deliveries: {
        Row: {
          attempts: number
          audience: string
          channel: string
          created_at: string
          dedupe_key: string
          id: string
          kind: string
          lang: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          order_id: string | null
          payload: NonNullable<Json>
          sent_at: string | null
          status: string
          subscription_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          audience: string
          channel: string
          created_at?: string
          dedupe_key: string
          id?: string
          kind: string
          lang?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          order_id?: string | null
          payload?: NonNullable<Json>
          sent_at?: string | null
          status?: string
          subscription_id?: string | null
        }
        Update: {
          attempts?: number
          audience?: string
          channel?: string
          created_at?: string
          dedupe_key?: string
          id?: string
          kind?: string
          lang?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          order_id?: string | null
          payload?: NonNullable<Json>
          sent_at?: string | null
          status?: string
          subscription_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "push_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_keys: {
        Row: {
          created_at: string
          id: number
          private_key: string
          public_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          private_key: string
          public_key: string
        }
        Update: {
          created_at?: string
          id?: number
          private_key?: string
          public_key?: string
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          data: NonNullable<Json>
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          dedupe_key: string
          id: string
          kind: string
          order_id: string | null
          product_id: string | null
          read_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          dedupe_key: string
          id?: string
          kind: string
          order_id?: string | null
          product_id?: string | null
          read_at?: string | null
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          dedupe_key?: string
          id?: string
          kind?: string
          order_id?: string | null
          product_id?: string | null
          read_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          custom_note: string
          id: string
          image_url: string | null
          line_total: number
          logo_path: string | null
          name_ar: string
          name_en: string
          options_ar: string
          options_en: string
          order_id: string
          product_id: string | null
          quantity: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          custom_note?: string
          id?: string
          image_url?: string | null
          line_total: number
          logo_path?: string | null
          name_ar: string
          name_en: string
          options_ar?: string
          options_en?: string
          order_id: string
          product_id?: string | null
          quantity: number
          unit_price: number
        }
        Update: {
          custom_note?: string
          id?: string
          image_url?: string | null
          line_total?: number
          logo_path?: string | null
          name_ar?: string
          name_en?: string
          options_ar?: string
          options_en?: string
          order_id?: string
          product_id?: string | null
          quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address: string
          admin_notes: string
          area: string
          checkout_key: string | null
          created_at: string
          customer_email: string | null
          customer_name: string
          customer_phone: string
          delivery_fee: number
          discount_amount: number
          discount_code: string | null
          id: string
          invoice_number: string
          language: string
          location_url: string
          notes: string
          order_number: string
          paid_at: string | null
          payment_method: string
          payment_status: string
          public_token: string
          status: string
          subtotal: number
          total: number
          updated_at: string
          villa_number: string
          zone_id: string | null
          zone_name_ar: string
          zone_name_en: string
        }
        ComputedFields: never
        Insert: {
          address: string
          admin_notes?: string
          area?: string
          checkout_key?: string | null
          created_at?: string
          customer_email?: string | null
          customer_name: string
          customer_phone: string
          delivery_fee?: number
          discount_amount?: number
          discount_code?: string | null
          id?: string
          invoice_number: string
          language?: string
          location_url?: string
          notes?: string
          order_number: string
          paid_at?: string | null
          payment_method?: string
          payment_status?: string
          public_token?: string
          status?: string
          subtotal: number
          total: number
          updated_at?: string
          villa_number?: string
          zone_id?: string | null
          zone_name_ar?: string
          zone_name_en?: string
        }
        Update: {
          address?: string
          admin_notes?: string
          area?: string
          checkout_key?: string | null
          created_at?: string
          customer_email?: string | null
          customer_name?: string
          customer_phone?: string
          delivery_fee?: number
          discount_amount?: number
          discount_code?: string | null
          id?: string
          invoice_number?: string
          language?: string
          location_url?: string
          notes?: string
          order_number?: string
          paid_at?: string | null
          payment_method?: string
          payment_status?: string
          public_token?: string
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
          villa_number?: string
          zone_id?: string | null
          zone_name_ar?: string
          zone_name_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "delivery_zones"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          event: string
          event_hash: string
          id: string
          intent_id: string | null
          provider_status: string | null
          received_at: string
          result: string
        }
        ComputedFields: never
        Insert: {
          event?: string
          event_hash: string
          id?: string
          intent_id?: string | null
          provider_status?: string | null
          received_at?: string
          result?: string
        }
        Update: {
          event?: string
          event_hash?: string
          id?: string
          intent_id?: string | null
          provider_status?: string | null
          received_at?: string
          result?: string
        }
        Relationships: []
      }
      payment_settings: {
        Row: {
          data: NonNullable<Json>
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_minor: number
          created_at: string
          currency: string
          details: NonNullable<Json>
          error_message: string | null
          id: string
          intent_id: string | null
          operation_id: string | null
          order_id: string
          paid_at: string | null
          provider: string
          provider_status: string | null
          redirect_url: string | null
          status: string
          updated_at: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          created_at?: string
          currency?: string
          details?: NonNullable<Json>
          error_message?: string | null
          id?: string
          intent_id?: string | null
          operation_id?: string | null
          order_id: string
          paid_at?: string | null
          provider?: string
          provider_status?: string | null
          redirect_url?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          amount_minor?: number
          created_at?: string
          currency?: string
          details?: NonNullable<Json>
          error_message?: string | null
          id?: string
          intent_id?: string | null
          operation_id?: string | null
          order_id?: string
          paid_at?: string | null
          provider?: string
          provider_status?: string | null
          redirect_url?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          allows_logo: boolean
          category_id: string | null
          compare_at_price: number | null
          created_at: string
          custom_price: number | null
          description_ar: string
          description_en: string
          id: string
          images: NonNullable<Json>
          is_active: boolean
          is_featured: boolean
          low_stock_threshold: number
          name_ar: string
          name_en: string
          options: NonNullable<Json>
          price: number
          slug: string
          sort_order: number
          stock: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allows_logo?: boolean
          category_id?: string | null
          compare_at_price?: number | null
          created_at?: string
          custom_price?: number | null
          description_ar?: string
          description_en?: string
          id?: string
          images?: NonNullable<Json>
          is_active?: boolean
          is_featured?: boolean
          low_stock_threshold?: number
          name_ar: string
          name_en: string
          options?: NonNullable<Json>
          price: number
          slug: string
          sort_order?: number
          stock?: number
          updated_at?: string
        }
        Update: {
          allows_logo?: boolean
          category_id?: string | null
          compare_at_price?: number | null
          created_at?: string
          custom_price?: number | null
          description_ar?: string
          description_en?: string
          id?: string
          images?: NonNullable<Json>
          is_active?: boolean
          is_featured?: boolean
          low_stock_threshold?: number
          name_ar?: string
          name_en?: string
          options?: NonNullable<Json>
          price?: number
          slug?: string
          sort_order?: number
          stock?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          audience: string
          auth: string
          created_at: string
          endpoint: string
          id: string
          lang: string
          order_id: string | null
          p256dh: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          audience: string
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          lang?: string
          order_id?: string | null
          p256dh: string
          user_id?: string | null
        }
        Update: {
          audience?: string
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          lang?: string
          order_id?: string | null
          p256dh?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      server_keys: {
        Row: {
          id: number
          key_hash: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          key_hash: string
        }
        Update: {
          id?: number
          key_hash?: string
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          data: NonNullable<Json>
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      upload_tickets: {
        Row: {
          expires_at: string
          path: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          path: string
        }
        Update: {
          expires_at?: string
          path?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_customers: {
        Args: Record<PropertyKey, never>
        Returns: {
          customer_email: string
          customer_name: string
          customer_phone: string
          last_order_at: string
          orders_count: number
          total_spent: number
        }[]
      }
      admin_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_sales_by_day: {
        Args: { _from: string; _to: string }
        Returns: {
          day: string
          orders: number
          revenue: number
        }[]
      }
      admin_top_products: {
        Args: { _from: string; _to: string }
        Returns: {
          name_ar: string
          name_en: string
          quantity: number
          revenue: number
        }[]
      }
      apply_payment_result: {
        Args: {
          _amount: number
          _currency: string
          _details: Json
          _intent_id: string
          _provider_status: string
        }
        Returns: string
      }
      checkout_state: { Args: { _key: string }; Returns: Json }
      claim_notification_deliveries: {
        Args: { _limit: number }
        Returns: {
          attempts: number
          audience: string
          channel: string
          created_at: string
          dedupe_key: string
          id: string
          kind: string
          lang: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          order_id: string | null
          payload: NonNullable<Json>
          sent_at: string | null
          status: string
          subscription_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "notification_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_order: { Args: { p: Json }; Returns: Json }
      emit_notification: {
        Args: {
          _data: Json
          _key: string
          _kind: string
          _order_id: string
          _product_id: string
        }
        Returns: undefined
      }
      get_order: { Args: { _token: string }; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      held_by_order: { Args: { _order_id: string }; Returns: Json }
      notif_on: { Args: { path: string[]; s: Json }; Returns: boolean }
      payment_state: { Args: { _token: string }; Returns: Json }
      place_order: { Args: { p: Json }; Returns: Json }
      price_order: {
        Args: {
          _code: string
          _held?: Json
          _lines: Json
          _now?: string
          _zone_id: string
        }
        Returns: Json
      }
      quote_order: { Args: { p: Json }; Returns: Json }
      server_action: { Args: { _key: string; p: Json }; Returns: Json }
      server_key_ok: { Args: { _key: string }; Returns: boolean }
      set_server_key: { Args: { _hash: string }; Returns: undefined }
      shop_config: { Args: { _key?: string }; Returns: Json }
      upload_allowed: { Args: { _name: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin"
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
      app_role: ["admin"],
    },
  },
} as const
