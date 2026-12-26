export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.2';
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      advance_transactions: {
        Row: {
          advance_id: string;
          amount: number;
          business_id: string;
          by_user: string | null;
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['advance_tx_kind'];
          note: string | null;
          on_date: string;
          payslip_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          advance_id: string;
          amount: number;
          business_id: string;
          by_user?: string | null;
          created_at?: string;
          id?: string;
          kind: Database['public']['Enums']['advance_tx_kind'];
          note?: string | null;
          on_date: string;
          payslip_id?: string | null;
        };
        Update: {
          advance_id?: string;
          amount?: number;
          business_id?: string;
          by_user?: string | null;
          created_at?: string;
          id?: string;
          kind?: Database['public']['Enums']['advance_tx_kind'];
          note?: string | null;
          on_date?: string;
          payslip_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'advance_transactions_advance_id_fkey';
            columns: ['advance_id'];
            isOneToOne: false;
            referencedRelation: 'staff_advances';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'advance_transactions_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'advance_transactions_by_user_fkey';
            columns: ['by_user'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'advance_transactions_payslip_fk';
            columns: ['payslip_id'];
            isOneToOne: false;
            referencedRelation: 'payslips';
            referencedColumns: ['id'];
          },
        ];
      };
      attendance_days: {
        Row: {
          business_id: string;
          computed_at: string;
          first_in: string | null;
          flags: string[];
          last_out: string | null;
          late_minutes: number;
          on_date: string;
          ot_minutes: number;
          overridden_at: string | null;
          overridden_by: string | null;
          override_note: string | null;
          override_status: Database['public']['Enums']['day_status'] | null;
          staff_id: string;
          status: Database['public']['Enums']['day_status'];
          worked_minutes: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          computed_at?: string;
          first_in?: string | null;
          flags?: string[];
          last_out?: string | null;
          late_minutes?: number;
          on_date: string;
          ot_minutes?: number;
          overridden_at?: string | null;
          overridden_by?: string | null;
          override_note?: string | null;
          override_status?: Database['public']['Enums']['day_status'] | null;
          staff_id: string;
          status: Database['public']['Enums']['day_status'];
          worked_minutes?: number;
        };
        Update: {
          business_id?: string;
          computed_at?: string;
          first_in?: string | null;
          flags?: string[];
          last_out?: string | null;
          late_minutes?: number;
          on_date?: string;
          ot_minutes?: number;
          overridden_at?: string | null;
          overridden_by?: string | null;
          override_note?: string | null;
          override_status?: Database['public']['Enums']['day_status'] | null;
          staff_id?: string;
          status?: Database['public']['Enums']['day_status'];
          worked_minutes?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'attendance_days_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_days_overridden_by_fkey';
            columns: ['overridden_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_days_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      attendance_events: {
        Row: {
          accuracy_m: number | null;
          business_id: string;
          client_uuid: string | null;
          created_at: string;
          created_by: string | null;
          device_time: string | null;
          flags: string[];
          id: string;
          kind: Database['public']['Enums']['punch_kind'];
          lat: number | null;
          lng: number | null;
          note: string | null;
          punched_at: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          selfie_deleted_at: string | null;
          selfie_path: string | null;
          server_time: string;
          source: Database['public']['Enums']['punch_source'];
          staff_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          accuracy_m?: number | null;
          business_id: string;
          client_uuid?: string | null;
          created_at?: string;
          created_by?: string | null;
          device_time?: string | null;
          flags?: string[];
          id?: string;
          kind: Database['public']['Enums']['punch_kind'];
          lat?: number | null;
          lng?: number | null;
          note?: string | null;
          punched_at: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          selfie_deleted_at?: string | null;
          selfie_path?: string | null;
          server_time?: string;
          source?: Database['public']['Enums']['punch_source'];
          staff_id: string;
          status?: string;
        };
        Update: {
          accuracy_m?: number | null;
          business_id?: string;
          client_uuid?: string | null;
          created_at?: string;
          created_by?: string | null;
          device_time?: string | null;
          flags?: string[];
          id?: string;
          kind?: Database['public']['Enums']['punch_kind'];
          lat?: number | null;
          lng?: number | null;
          note?: string | null;
          punched_at?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          selfie_deleted_at?: string | null;
          selfie_path?: string | null;
          server_time?: string;
          source?: Database['public']['Enums']['punch_source'];
          staff_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'attendance_events_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_events_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_events_reviewed_by_fkey';
            columns: ['reviewed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_events_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          after: Json | null;
          before: Json | null;
          business_id: string | null;
          created_at: string;
          entity: string;
          entity_id: string | null;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          business_id?: string | null;
          created_at?: string;
          entity: string;
          entity_id?: string | null;
          id?: never;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          business_id?: string | null;
          created_at?: string;
          entity?: string;
          entity_id?: string | null;
          id?: never;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_log_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'audit_log_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      batches: {
        Row: {
          active: boolean;
          business_id: string;
          capacity: number | null;
          created_at: string;
          days: number[];
          end_time: string;
          id: string;
          monthly_fee: number | null;
          name: string;
          start_time: string;
          subject: string | null;
          teacher_staff_id: string | null;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          business_id: string;
          capacity?: number | null;
          created_at?: string;
          days: number[];
          end_time: string;
          id?: string;
          monthly_fee?: number | null;
          name: string;
          start_time: string;
          subject?: string | null;
          teacher_staff_id?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          business_id?: string;
          capacity?: number | null;
          created_at?: string;
          days?: number[];
          end_time?: string;
          id?: string;
          monthly_fee?: number | null;
          name?: string;
          start_time?: string;
          subject?: string | null;
          teacher_staff_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'batches_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'batches_teacher_staff_id_fkey';
            columns: ['teacher_staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      business_modules: {
        Row: {
          business_id: string;
          created_at: string;
          enabled: boolean;
          module_key: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          enabled?: boolean;
          module_key: string;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          enabled?: boolean;
          module_key?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'business_modules_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'business_modules_module_key_fkey';
            columns: ['module_key'];
            isOneToOne: false;
            referencedRelation: 'modules';
            referencedColumns: ['key'];
          },
        ];
      };
      business_type_templates: {
        Row: {
          module_key: string;
          type: Database['public']['Enums']['business_type'];
        };
        ComputedFields: never;
        Insert: {
          module_key: string;
          type: Database['public']['Enums']['business_type'];
        };
        Update: {
          module_key?: string;
          type?: Database['public']['Enums']['business_type'];
        };
        Relationships: [
          {
            foreignKeyName: 'business_type_templates_module_key_fkey';
            columns: ['module_key'];
            isOneToOne: false;
            referencedRelation: 'modules';
            referencedColumns: ['key'];
          },
        ];
      };
      businesses: {
        Row: {
          address: string | null;
          charge_gst: boolean;
          created_at: string;
          creation_request_id: string | null;
          currency: string;
          geofence_radius_m: number;
          gstin: string | null;
          id: string;
          invoice_footer: string | null;
          invoice_phone: string | null;
          lat: number | null;
          lng: number | null;
          name: string;
          org_id: string;
          settings: NonNullable<Json>;
          timezone: string;
          type: Database['public']['Enums']['business_type'];
          updated_at: string;
          upi_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          charge_gst?: boolean;
          created_at?: string;
          creation_request_id?: string | null;
          currency?: string;
          geofence_radius_m?: number;
          gstin?: string | null;
          id?: string;
          invoice_footer?: string | null;
          invoice_phone?: string | null;
          lat?: number | null;
          lng?: number | null;
          name: string;
          org_id: string;
          settings?: NonNullable<Json>;
          timezone?: string;
          type: Database['public']['Enums']['business_type'];
          updated_at?: string;
          upi_id?: string | null;
        };
        Update: {
          address?: string | null;
          charge_gst?: boolean;
          created_at?: string;
          creation_request_id?: string | null;
          currency?: string;
          geofence_radius_m?: number;
          gstin?: string | null;
          id?: string;
          invoice_footer?: string | null;
          invoice_phone?: string | null;
          lat?: number | null;
          lng?: number | null;
          name?: string;
          org_id?: string;
          settings?: NonNullable<Json>;
          timezone?: string;
          type?: Database['public']['Enums']['business_type'];
          updated_at?: string;
          upi_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'businesses_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      class_sessions: {
        Row: {
          batch_id: string;
          business_id: string;
          id: string;
          marked_at: string;
          marked_by: string | null;
          on_date: string;
        };
        Insert: {
          batch_id: string;
          business_id: string;
          id?: string;
          marked_at?: string;
          marked_by?: string | null;
          on_date: string;
        };
        Update: {
          batch_id?: string;
          business_id?: string;
          id?: string;
          marked_at?: string;
          marked_by?: string | null;
          on_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'class_sessions_batch_id_fkey';
            columns: ['batch_id'];
            isOneToOne: false;
            referencedRelation: 'batches';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'class_sessions_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'class_sessions_marked_by_fkey';
            columns: ['marked_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      customers: {
        Row: {
          active: boolean;
          address: string | null;
          business_id: string;
          created_at: string;
          gstin: string | null;
          id: string;
          name: string;
          note: string | null;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          address?: string | null;
          business_id: string;
          created_at?: string;
          gstin?: string | null;
          id?: string;
          name: string;
          note?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          address?: string | null;
          business_id?: string;
          created_at?: string;
          gstin?: string | null;
          id?: string;
          name?: string;
          note?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'customers_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      enrollments: {
        Row: {
          batch_id: string;
          business_id: string;
          created_at: string;
          created_by: string | null;
          ends_on: string | null;
          fee_amount: number;
          fee_plan: string;
          id: string;
          instalments: number | null;
          starts_on: string;
          student_id: string;
        };
        Insert: {
          batch_id: string;
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          ends_on?: string | null;
          fee_amount: number;
          fee_plan: string;
          id?: string;
          instalments?: number | null;
          starts_on: string;
          student_id: string;
        };
        Update: {
          batch_id?: string;
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          ends_on?: string | null;
          fee_amount?: number;
          fee_plan?: string;
          id?: string;
          instalments?: number | null;
          starts_on?: string;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'enrollments_batch_id_fkey';
            columns: ['batch_id'];
            isOneToOne: false;
            referencedRelation: 'batches';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'enrollments_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'enrollments_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'enrollments_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
        ];
      };
      fee_dues: {
        Row: {
          adjust_reason: string | null;
          amount: number;
          business_id: string;
          created_at: string;
          due_on: string;
          enrollment_id: string;
          id: string;
          paid: number;
          period: string;
          student_id: string;
          updated_at: string;
        };
        Insert: {
          adjust_reason?: string | null;
          amount: number;
          business_id: string;
          created_at?: string;
          due_on: string;
          enrollment_id: string;
          id?: string;
          paid?: number;
          period: string;
          student_id: string;
          updated_at?: string;
        };
        Update: {
          adjust_reason?: string | null;
          amount?: number;
          business_id?: string;
          created_at?: string;
          due_on?: string;
          enrollment_id?: string;
          id?: string;
          paid?: number;
          period?: string;
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'fee_dues_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fee_dues_enrollment_id_fkey';
            columns: ['enrollment_id'];
            isOneToOne: false;
            referencedRelation: 'enrollments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fee_dues_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
        ];
      };
      fee_receipt_counters: {
        Row: {
          business_id: string;
          fy: string;
          next_no: number;
        };
        Insert: {
          business_id: string;
          fy: string;
          next_no?: number;
        };
        Update: {
          business_id?: string;
          fy?: string;
          next_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'fee_receipt_counters_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      fee_receipt_lines: {
        Row: {
          amount: number;
          business_id: string;
          due_id: string;
          receipt_id: string;
        };
        Insert: {
          amount: number;
          business_id: string;
          due_id: string;
          receipt_id: string;
        };
        Update: {
          amount?: number;
          business_id?: string;
          due_id?: string;
          receipt_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'fee_receipt_lines_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fee_receipt_lines_due_id_fkey';
            columns: ['due_id'];
            isOneToOne: false;
            referencedRelation: 'fee_dues';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fee_receipt_lines_receipt_id_fkey';
            columns: ['receipt_id'];
            isOneToOne: false;
            referencedRelation: 'fee_receipts';
            referencedColumns: ['id'];
          },
        ];
      };
      fee_receipts: {
        Row: {
          amount: number;
          biz_address: string | null;
          biz_name: string;
          biz_phone: string | null;
          business_id: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          class_label: string | null;
          created_at: string;
          created_by: string | null;
          fy: string;
          guardian_name: string | null;
          guardian_phone: string | null;
          id: string;
          method: string;
          note: string | null;
          number: string;
          paid_on: string;
          seq: number;
          status: string;
          student_id: string;
          student_name: string;
        };
        Insert: {
          amount: number;
          biz_address?: string | null;
          biz_name: string;
          biz_phone?: string | null;
          business_id: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          class_label?: string | null;
          created_at?: string;
          created_by?: string | null;
          fy: string;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          id?: string;
          method: string;
          note?: string | null;
          number: string;
          paid_on: string;
          seq: number;
          status?: string;
          student_id: string;
          student_name: string;
        };
        Update: {
          amount?: number;
          biz_address?: string | null;
          biz_name?: string;
          biz_phone?: string | null;
          business_id?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          class_label?: string | null;
          created_at?: string;
          created_by?: string | null;
          fy?: string;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          id?: string;
          method?: string;
          note?: string | null;
          number?: string;
          paid_on?: string;
          seq?: number;
          status?: string;
          student_id?: string;
          student_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'fee_receipts_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fee_receipts_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fee_receipts_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
        ];
      };
      holidays: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
          name: string;
          on_date: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          id?: string;
          name: string;
          on_date: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          on_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'holidays_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      invite_attempts: {
        Row: {
          attempted_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempted_at?: string;
          user_id: string;
        };
        Update: {
          attempted_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invite_attempts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      invites: {
        Row: {
          business_id: string;
          code: string;
          created_at: string;
          created_by: string | null;
          expires_at: string;
          id: string;
          role: Database['public']['Enums']['member_role'];
          staff_id: string;
          used_at: string | null;
          used_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          code: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          id?: string;
          role?: Database['public']['Enums']['member_role'];
          staff_id: string;
          used_at?: string | null;
          used_by?: string | null;
        };
        Update: {
          business_id?: string;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          id?: string;
          role?: Database['public']['Enums']['member_role'];
          staff_id?: string;
          used_at?: string | null;
          used_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'invites_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invites_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invites_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invites_used_by_fkey';
            columns: ['used_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      invoice_counters: {
        Row: {
          business_id: string;
          fy: string;
          next_no: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          fy: string;
          next_no?: number;
        };
        Update: {
          business_id?: string;
          fy?: string;
          next_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'invoice_counters_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      invoice_lines: {
        Row: {
          business_id: string;
          cgst: number;
          description: string;
          discount: number;
          gst_rate: number;
          hsn: string | null;
          id: string;
          invoice_id: string;
          item_id: string | null;
          line_total: number;
          movement_id: string | null;
          position: number;
          qty: number;
          rate: number;
          sgst: number;
          taxable: number;
          unit: Database['public']['Enums']['stock_unit'] | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          cgst: number;
          description: string;
          discount?: number;
          gst_rate: number;
          hsn?: string | null;
          id?: string;
          invoice_id: string;
          item_id?: string | null;
          line_total: number;
          movement_id?: string | null;
          position: number;
          qty: number;
          rate: number;
          sgst: number;
          taxable: number;
          unit?: Database['public']['Enums']['stock_unit'] | null;
        };
        Update: {
          business_id?: string;
          cgst?: number;
          description?: string;
          discount?: number;
          gst_rate?: number;
          hsn?: string | null;
          id?: string;
          invoice_id?: string;
          item_id?: string | null;
          line_total?: number;
          movement_id?: string | null;
          position?: number;
          qty?: number;
          rate?: number;
          sgst?: number;
          taxable?: number;
          unit?: Database['public']['Enums']['stock_unit'] | null;
        };
        Relationships: [
          {
            foreignKeyName: 'invoice_lines_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invoice_lines_invoice_id_fkey';
            columns: ['invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invoice_lines_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invoice_lines_movement_id_fkey';
            columns: ['movement_id'];
            isOneToOne: true;
            referencedRelation: 'stock_movements';
            referencedColumns: ['id'];
          },
        ];
      };
      invoices: {
        Row: {
          balance_due: number;
          biz_address: string | null;
          biz_footer: string | null;
          biz_gstin: string | null;
          biz_name: string;
          biz_phone: string | null;
          business_id: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cgst: number;
          charge_gst: boolean;
          created_at: string;
          created_by: string | null;
          customer_address: string | null;
          customer_gstin: string | null;
          customer_id: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          fy: string;
          grand_total: number;
          id: string;
          invoice_date: string;
          note: string | null;
          number: string;
          paid_amount: number;
          prices_include_gst: boolean;
          round_off: number;
          seq: number;
          sgst: number;
          status: string;
          subtotal: number;
        };
        ComputedFields: never;
        Insert: {
          balance_due: number;
          biz_address?: string | null;
          biz_footer?: string | null;
          biz_gstin?: string | null;
          biz_name: string;
          biz_phone?: string | null;
          business_id: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cgst: number;
          charge_gst: boolean;
          created_at?: string;
          created_by?: string | null;
          customer_address?: string | null;
          customer_gstin?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          customer_phone?: string | null;
          fy: string;
          grand_total: number;
          id?: string;
          invoice_date: string;
          note?: string | null;
          number: string;
          paid_amount?: number;
          prices_include_gst: boolean;
          round_off: number;
          seq: number;
          sgst: number;
          status?: string;
          subtotal: number;
        };
        Update: {
          balance_due?: number;
          biz_address?: string | null;
          biz_footer?: string | null;
          biz_gstin?: string | null;
          biz_name?: string;
          biz_phone?: string | null;
          business_id?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cgst?: number;
          charge_gst?: boolean;
          created_at?: string;
          created_by?: string | null;
          customer_address?: string | null;
          customer_gstin?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          customer_phone?: string | null;
          fy?: string;
          grand_total?: number;
          id?: string;
          invoice_date?: string;
          note?: string | null;
          number?: string;
          paid_amount?: number;
          prices_include_gst?: boolean;
          round_off?: number;
          seq?: number;
          sgst?: number;
          status?: string;
          subtotal?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'invoices_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invoices_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invoices_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customer_dues';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invoices_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
        ];
      };
      item_categories: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'item_categories_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      items: {
        Row: {
          active: boolean;
          business_id: string;
          category_id: string | null;
          cost_price: number | null;
          created_at: string;
          gst_rate: number;
          hsn: string | null;
          id: string;
          is_low: boolean | null;
          name: string;
          reorder_level: number;
          sale_price: number | null;
          sku: string | null;
          stock_qty: number;
          unit: Database['public']['Enums']['stock_unit'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          business_id: string;
          category_id?: string | null;
          cost_price?: number | null;
          created_at?: string;
          gst_rate?: number;
          hsn?: string | null;
          id?: string;
          is_low?: never;
          name: string;
          reorder_level?: number;
          sale_price?: number | null;
          sku?: string | null;
          stock_qty?: number;
          unit?: Database['public']['Enums']['stock_unit'];
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          business_id?: string;
          category_id?: string | null;
          cost_price?: number | null;
          created_at?: string;
          gst_rate?: number;
          hsn?: string | null;
          id?: string;
          is_low?: never;
          name?: string;
          reorder_level?: number;
          sale_price?: number | null;
          sku?: string | null;
          stock_qty?: number;
          unit?: Database['public']['Enums']['stock_unit'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'items_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'items_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'item_categories';
            referencedColumns: ['id'];
          },
        ];
      };
      job_card_lines: {
        Row: {
          approval_id: string | null;
          business_id: string;
          created_at: string;
          created_by: string | null;
          description: string;
          discount: number;
          gst_rate: number;
          hsn: string | null;
          id: string;
          item_id: string | null;
          job_card_id: string;
          kind: string;
          position: number;
          qty: number;
          rate: number;
          unit: Database['public']['Enums']['stock_unit'] | null;
        };
        Insert: {
          approval_id?: string | null;
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          description: string;
          discount?: number;
          gst_rate: number;
          hsn?: string | null;
          id?: string;
          item_id?: string | null;
          job_card_id: string;
          kind: string;
          position: number;
          qty: number;
          rate: number;
          unit?: Database['public']['Enums']['stock_unit'] | null;
        };
        Update: {
          approval_id?: string | null;
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          discount?: number;
          gst_rate?: number;
          hsn?: string | null;
          id?: string;
          item_id?: string | null;
          job_card_id?: string;
          kind?: string;
          position?: number;
          qty?: number;
          rate?: number;
          unit?: Database['public']['Enums']['stock_unit'] | null;
        };
        Relationships: [
          {
            foreignKeyName: 'job_card_lines_approval_id_fkey';
            columns: ['approval_id'];
            isOneToOne: false;
            referencedRelation: 'job_card_approvals';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_card_lines_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_card_lines_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_card_lines_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_card_lines_job_card_id_fkey';
            columns: ['job_card_id'];
            isOneToOne: false;
            referencedRelation: 'job_cards';
            referencedColumns: ['id'];
          },
        ];
      };
      job_card_approvals: {
        Row: {
          approved_at: string;
          approved_by: string;
          business_id: string;
          id: string;
          job_card_id: string;
          method: string;
          note: string | null;
          recorded_by: string | null;
          total: number;
        };
        Insert: {
          approved_at?: string;
          approved_by: string;
          business_id: string;
          id?: string;
          job_card_id: string;
          method: string;
          note?: string | null;
          recorded_by?: string | null;
          total: number;
        };
        Update: {
          approved_at?: string;
          approved_by?: string;
          business_id?: string;
          id?: string;
          job_card_id?: string;
          method?: string;
          note?: string | null;
          recorded_by?: string | null;
          total?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'job_card_approvals_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_card_approvals_job_card_id_fkey';
            columns: ['job_card_id'];
            isOneToOne: false;
            referencedRelation: 'job_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_card_approvals_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      job_cards: {
        Row: {
          belongings: string | null;
          business_id: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          complaint: string;
          condition_note: string | null;
          created_at: string;
          created_by: string | null;
          customer_id: string;
          delivered_at: string | null;
          fuel_level: number;
          id: string;
          invoice_id: string | null;
          note: string | null;
          number: string;
          odometer_km: number;
          parts_returned: boolean;
          prices_include_gst: boolean;
          promised_at: string | null;
          ready_at: string | null;
          rework_of: string | null;
          seq: number;
          started_at: string | null;
          status: string;
          updated_at: string;
          vehicle_id: string;
        };
        Insert: {
          belongings?: string | null;
          business_id: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          complaint: string;
          condition_note?: string | null;
          created_at?: string;
          created_by?: string | null;
          customer_id: string;
          delivered_at?: string | null;
          fuel_level: number;
          id?: string;
          invoice_id?: string | null;
          note?: string | null;
          number: string;
          odometer_km: number;
          parts_returned?: boolean;
          prices_include_gst?: boolean;
          promised_at?: string | null;
          ready_at?: string | null;
          rework_of?: string | null;
          seq: number;
          started_at?: string | null;
          status?: string;
          updated_at?: string;
          vehicle_id: string;
        };
        Update: {
          belongings?: string | null;
          business_id?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          complaint?: string;
          condition_note?: string | null;
          created_at?: string;
          created_by?: string | null;
          customer_id?: string;
          delivered_at?: string | null;
          fuel_level?: number;
          id?: string;
          invoice_id?: string | null;
          note?: string | null;
          number?: string;
          odometer_km?: number;
          parts_returned?: boolean;
          prices_include_gst?: boolean;
          promised_at?: string | null;
          ready_at?: string | null;
          rework_of?: string | null;
          seq?: number;
          started_at?: string | null;
          status?: string;
          updated_at?: string;
          vehicle_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'job_cards_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_cards_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_cards_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_cards_invoice_id_fkey';
            columns: ['invoice_id'];
            isOneToOne: true;
            referencedRelation: 'invoices';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_cards_rework_of_fkey';
            columns: ['rework_of'];
            isOneToOne: false;
            referencedRelation: 'job_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_cards_vehicle_id_fkey';
            columns: ['vehicle_id'];
            isOneToOne: false;
            referencedRelation: 'vehicles';
            referencedColumns: ['id'];
          },
        ];
      };
      job_card_staff: {
        Row: {
          business_id: string;
          job_card_id: string;
          staff_id: string;
        };
        Insert: {
          business_id: string;
          job_card_id: string;
          staff_id: string;
        };
        Update: {
          business_id?: string;
          job_card_id?: string;
          staff_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'job_card_staff_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_card_staff_job_card_id_fkey';
            columns: ['job_card_id'];
            isOneToOne: false;
            referencedRelation: 'job_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_card_staff_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      job_card_counters: {
        Row: {
          business_id: string;
          next_no: number;
        };
        Insert: {
          business_id: string;
          next_no?: number;
        };
        Update: {
          business_id?: string;
          next_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'job_card_counters_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: true;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      job_photos: {
        Row: {
          business_id: string;
          created_at: string;
          created_by: string | null;
          deleted_at: string | null;
          id: string;
          job_card_id: string;
          path: string;
          stage: string;
        };
        Insert: {
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          id?: string;
          job_card_id: string;
          path: string;
          stage: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          id?: string;
          job_card_id?: string;
          path?: string;
          stage?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'job_photos_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_photos_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'job_photos_job_card_id_fkey';
            columns: ['job_card_id'];
            isOneToOne: false;
            referencedRelation: 'job_cards';
            referencedColumns: ['id'];
          },
        ];
      };
      leave_requests: {
        Row: {
          business_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          from_date: string;
          id: string;
          leave_type_id: string;
          reason: string | null;
          staff_id: string;
          status: string;
          to_date: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          from_date: string;
          id?: string;
          leave_type_id: string;
          reason?: string | null;
          staff_id: string;
          status?: string;
          to_date: string;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          from_date?: string;
          id?: string;
          leave_type_id?: string;
          reason?: string | null;
          staff_id?: string;
          status?: string;
          to_date?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'leave_requests_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leave_requests_decided_by_fkey';
            columns: ['decided_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leave_requests_leave_type_id_fkey';
            columns: ['leave_type_id'];
            isOneToOne: false;
            referencedRelation: 'leave_types';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leave_requests_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      leave_types: {
        Row: {
          active: boolean;
          annual_quota: number | null;
          business_id: string;
          created_at: string;
          id: string;
          name: string;
          paid: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          annual_quota?: number | null;
          business_id: string;
          created_at?: string;
          id?: string;
          name: string;
          paid?: boolean;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          annual_quota?: number | null;
          business_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          paid?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'leave_types_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      maintenance_runs: {
        Row: {
          job: string;
          last_ok_at: string | null;
          last_run_at: string;
        };
        ComputedFields: never;
        Insert: {
          job: string;
          last_ok_at?: string | null;
          last_run_at: string;
        };
        Update: {
          job?: string;
          last_ok_at?: string | null;
          last_run_at?: string;
        };
        Relationships: [];
      };
      memberships: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
          payroll_access: boolean;
          role: Database['public']['Enums']['member_role'];
          staff_id: string | null;
          status: Database['public']['Enums']['member_status'];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          id?: string;
          payroll_access?: boolean;
          role: Database['public']['Enums']['member_role'];
          staff_id?: string | null;
          status?: Database['public']['Enums']['member_status'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          id?: string;
          payroll_access?: boolean;
          role?: Database['public']['Enums']['member_role'];
          staff_id?: string | null;
          status?: Database['public']['Enums']['member_status'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'memberships_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'memberships_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'memberships_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      modules: {
        Row: {
          created_at: string;
          depends_on: string[];
          key: string;
          min_plan: Database['public']['Enums']['plan_key'];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          depends_on?: string[];
          key: string;
          min_plan: Database['public']['Enums']['plan_key'];
        };
        Update: {
          created_at?: string;
          depends_on?: string[];
          key?: string;
          min_plan?: Database['public']['Enums']['plan_key'];
        };
        Relationships: [
          {
            foreignKeyName: 'modules_min_plan_fkey';
            columns: ['min_plan'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['key'];
          },
        ];
      };
      organizations: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          owner_id: string;
          plan: Database['public']['Enums']['plan_key'];
          plan_status: string;
          trial_ends_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          owner_id: string;
          plan?: Database['public']['Enums']['plan_key'];
          plan_status?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          owner_id?: string;
          plan?: Database['public']['Enums']['plan_key'];
          plan_status?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organizations_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'organizations_plan_fkey';
            columns: ['plan'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['key'];
          },
        ];
      };
      payments: {
        Row: {
          amount: number;
          business_id: string;
          created_at: string;
          created_by: string | null;
          customer_id: string | null;
          id: string;
          invoice_id: string;
          method: string;
          note: string | null;
          paid_on: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          customer_id?: string | null;
          id?: string;
          invoice_id: string;
          method: string;
          note?: string | null;
          paid_on: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          amount?: number;
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          customer_id?: string | null;
          id?: string;
          invoice_id?: string;
          method?: string;
          note?: string | null;
          paid_on?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customer_dues';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_invoice_id_fkey';
            columns: ['invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_voided_by_fkey';
            columns: ['voided_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      payroll_runs: {
        Row: {
          business_id: string;
          computed_at: string;
          computed_by: string | null;
          created_at: string;
          finalized_at: string | null;
          finalized_by: string | null;
          fingerprint: string;
          id: string;
          month: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          computed_at?: string;
          computed_by?: string | null;
          created_at?: string;
          finalized_at?: string | null;
          finalized_by?: string | null;
          fingerprint: string;
          id?: string;
          month: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          computed_at?: string;
          computed_by?: string | null;
          created_at?: string;
          finalized_at?: string | null;
          finalized_by?: string | null;
          fingerprint?: string;
          id?: string;
          month?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payroll_runs_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payroll_runs_computed_by_fkey';
            columns: ['computed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payroll_runs_finalized_by_fkey';
            columns: ['finalized_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      payslips: {
        Row: {
          breakdown: NonNullable<Json>;
          business_id: string;
          created_at: string;
          deductions: number;
          gross: number;
          id: string;
          month: string;
          net: number;
          paid_at: string | null;
          paid_via: Database['public']['Enums']['advance_paid_via'] | null;
          run_id: string;
          staff_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          breakdown: NonNullable<Json>;
          business_id: string;
          created_at?: string;
          deductions: number;
          gross: number;
          id?: string;
          month: string;
          net: number;
          paid_at?: string | null;
          paid_via?: Database['public']['Enums']['advance_paid_via'] | null;
          run_id: string;
          staff_id: string;
          updated_at?: string;
        };
        Update: {
          breakdown?: NonNullable<Json>;
          business_id?: string;
          created_at?: string;
          deductions?: number;
          gross?: number;
          id?: string;
          month?: string;
          net?: number;
          paid_at?: string | null;
          paid_via?: Database['public']['Enums']['advance_paid_via'] | null;
          run_id?: string;
          staff_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payslips_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payslips_run_id_fkey';
            columns: ['run_id'];
            isOneToOne: false;
            referencedRelation: 'payroll_runs';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payslips_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      plans: {
        Row: {
          created_at: string;
          key: Database['public']['Enums']['plan_key'];
          max_businesses: number;
          max_staff: number;
          name: string;
          price_inr_monthly: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          key: Database['public']['Enums']['plan_key'];
          max_businesses: number;
          max_staff: number;
          name: string;
          price_inr_monthly: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          key?: Database['public']['Enums']['plan_key'];
          max_businesses?: number;
          max_staff?: number;
          name?: string;
          price_inr_monthly?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          full_name: string | null;
          id: string;
          locale: string;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          full_name?: string | null;
          id: string;
          locale?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          full_name?: string | null;
          id?: string;
          locale?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      purchase_lines: {
        Row: {
          business_id: string;
          id: string;
          item_id: string;
          movement_id: string;
          purchase_id: string;
          qty: number;
          unit_cost: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          id?: string;
          item_id: string;
          movement_id: string;
          purchase_id: string;
          qty: number;
          unit_cost: number;
        };
        Update: {
          business_id?: string;
          id?: string;
          item_id?: string;
          movement_id?: string;
          purchase_id?: string;
          qty?: number;
          unit_cost?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'purchase_lines_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'purchase_lines_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'purchase_lines_movement_id_fkey';
            columns: ['movement_id'];
            isOneToOne: true;
            referencedRelation: 'stock_movements';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'purchase_lines_purchase_id_fkey';
            columns: ['purchase_id'];
            isOneToOne: false;
            referencedRelation: 'purchases';
            referencedColumns: ['id'];
          },
        ];
      };
      purchases: {
        Row: {
          bill_date: string;
          bill_no: string | null;
          business_id: string;
          cancel_reason: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          note: string | null;
          status: string;
          supplier_id: string | null;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          bill_date: string;
          bill_no?: string | null;
          business_id: string;
          cancel_reason?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          note?: string | null;
          status?: string;
          supplier_id?: string | null;
          total?: number;
        };
        Update: {
          bill_date?: string;
          bill_no?: string | null;
          business_id?: string;
          cancel_reason?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          note?: string | null;
          status?: string;
          supplier_id?: string | null;
          total?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'purchases_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'purchases_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'purchases_supplier_id_fkey';
            columns: ['supplier_id'];
            isOneToOne: false;
            referencedRelation: 'suppliers';
            referencedColumns: ['id'];
          },
        ];
      };
      shifts: {
        Row: {
          break_minutes: number;
          business_id: string;
          created_at: string;
          end_time: string;
          grace_minutes: number;
          id: string;
          is_default: boolean;
          min_full_day_minutes: number;
          min_half_day_minutes: number;
          name: string;
          start_time: string;
          updated_at: string;
          weekly_off: number[];
        };
        ComputedFields: never;
        Insert: {
          break_minutes?: number;
          business_id: string;
          created_at?: string;
          end_time: string;
          grace_minutes?: number;
          id?: string;
          is_default?: boolean;
          min_full_day_minutes?: number;
          min_half_day_minutes?: number;
          name: string;
          start_time: string;
          updated_at?: string;
          weekly_off?: number[];
        };
        Update: {
          break_minutes?: number;
          business_id?: string;
          created_at?: string;
          end_time?: string;
          grace_minutes?: number;
          id?: string;
          is_default?: boolean;
          min_full_day_minutes?: number;
          min_half_day_minutes?: number;
          name?: string;
          start_time?: string;
          updated_at?: string;
          weekly_off?: number[];
        };
        Relationships: [
          {
            foreignKeyName: 'shifts_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      staff: {
        Row: {
          active: boolean;
          business_id: string;
          created_at: string;
          designation: string | null;
          id: string;
          join_date: string;
          left_on: string | null;
          name: string;
          phone: string | null;
          shift_id: string | null;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          business_id: string;
          created_at?: string;
          designation?: string | null;
          id?: string;
          join_date?: string;
          left_on?: string | null;
          name: string;
          phone?: string | null;
          shift_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          active?: boolean;
          business_id?: string;
          created_at?: string;
          designation?: string | null;
          id?: string;
          join_date?: string;
          left_on?: string | null;
          name?: string;
          phone?: string | null;
          shift_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_shift_id_fkey';
            columns: ['shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_adjustments: {
        Row: {
          amount: number;
          business_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          kind: Database['public']['Enums']['adjustment_kind'];
          month: string;
          note: string | null;
          staff_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind: Database['public']['Enums']['adjustment_kind'];
          month: string;
          note?: string | null;
          staff_id: string;
        };
        Update: {
          amount?: number;
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: Database['public']['Enums']['adjustment_kind'];
          month?: string;
          note?: string | null;
          staff_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_adjustments_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_adjustments_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_adjustments_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_advances: {
        Row: {
          amount: number;
          business_id: string;
          created_at: string;
          given_by: string | null;
          given_on: string;
          id: string;
          instalment_amount: number | null;
          note: string | null;
          paid_via: Database['public']['Enums']['advance_paid_via'];
          recovery_mode: Database['public']['Enums']['recovery_mode'];
          slip_path: string | null;
          staff_id: string;
          start_month: string;
          status: Database['public']['Enums']['advance_status'];
          updated_at: string;
          void_reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          business_id: string;
          created_at?: string;
          given_by?: string | null;
          given_on: string;
          id?: string;
          instalment_amount?: number | null;
          note?: string | null;
          paid_via: Database['public']['Enums']['advance_paid_via'];
          recovery_mode?: Database['public']['Enums']['recovery_mode'];
          slip_path?: string | null;
          staff_id: string;
          start_month: string;
          status?: Database['public']['Enums']['advance_status'];
          updated_at?: string;
          void_reason?: string | null;
        };
        Update: {
          amount?: number;
          business_id?: string;
          created_at?: string;
          given_by?: string | null;
          given_on?: string;
          id?: string;
          instalment_amount?: number | null;
          note?: string | null;
          paid_via?: Database['public']['Enums']['advance_paid_via'];
          recovery_mode?: Database['public']['Enums']['recovery_mode'];
          slip_path?: string | null;
          staff_id?: string;
          start_month?: string;
          status?: Database['public']['Enums']['advance_status'];
          updated_at?: string;
          void_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_advances_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_advances_given_by_fkey';
            columns: ['given_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_advances_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_pay: {
        Row: {
          base_rate: number;
          business_id: string;
          commission_pct: number | null;
          created_at: string;
          ot_rate: number | null;
          pay_type: Database['public']['Enums']['pay_type'];
          staff_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          base_rate: number;
          business_id: string;
          commission_pct?: number | null;
          created_at?: string;
          ot_rate?: number | null;
          pay_type: Database['public']['Enums']['pay_type'];
          staff_id: string;
          updated_at?: string;
        };
        Update: {
          base_rate?: number;
          business_id?: string;
          commission_pct?: number | null;
          created_at?: string;
          ot_rate?: number | null;
          pay_type?: Database['public']['Enums']['pay_type'];
          staff_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_pay_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_pay_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: true;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_pay_history: {
        Row: {
          base_rate: number;
          business_id: string;
          commission_pct: number | null;
          created_at: string;
          effective_from: string;
          ot_rate: number | null;
          pay_type: Database['public']['Enums']['pay_type'];
          staff_id: string;
        };
        ComputedFields: never;
        Insert: {
          base_rate: number;
          business_id: string;
          commission_pct?: number | null;
          created_at?: string;
          effective_from: string;
          ot_rate?: number | null;
          pay_type: Database['public']['Enums']['pay_type'];
          staff_id: string;
        };
        Update: {
          base_rate?: number;
          business_id?: string;
          commission_pct?: number | null;
          created_at?: string;
          effective_from?: string;
          ot_rate?: number | null;
          pay_type?: Database['public']['Enums']['pay_type'];
          staff_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_pay_history_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_pay_history_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      stock_movements: {
        Row: {
          business_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          invoice_id: string | null;
          item_id: string;
          kind: Database['public']['Enums']['stock_move_kind'];
          note: string | null;
          purchase_id: string | null;
          qty: number;
          reverses_id: string | null;
          supplier_id: string | null;
          unit_cost: number | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          invoice_id?: string | null;
          item_id: string;
          kind: Database['public']['Enums']['stock_move_kind'];
          note?: string | null;
          purchase_id?: string | null;
          qty: number;
          reverses_id?: string | null;
          supplier_id?: string | null;
          unit_cost?: number | null;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          invoice_id?: string | null;
          item_id?: string;
          kind?: Database['public']['Enums']['stock_move_kind'];
          note?: string | null;
          purchase_id?: string | null;
          qty?: number;
          reverses_id?: string | null;
          supplier_id?: string | null;
          unit_cost?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_movements_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_invoice_id_fkey';
            columns: ['invoice_id'];
            isOneToOne: false;
            referencedRelation: 'invoices';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_purchase_id_fkey';
            columns: ['purchase_id'];
            isOneToOne: false;
            referencedRelation: 'purchases';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_reverses_id_fkey';
            columns: ['reverses_id'];
            isOneToOne: true;
            referencedRelation: 'stock_movements';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_supplier_id_fkey';
            columns: ['supplier_id'];
            isOneToOne: false;
            referencedRelation: 'suppliers';
            referencedColumns: ['id'];
          },
        ];
      };
      student_attendance: {
        Row: {
          business_id: string;
          present: boolean;
          session_id: string;
          student_id: string;
        };
        Insert: {
          business_id: string;
          present: boolean;
          session_id: string;
          student_id: string;
        };
        Update: {
          business_id?: string;
          present?: boolean;
          session_id?: string;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'student_attendance_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'student_attendance_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'class_sessions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'student_attendance_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
        ];
      };
      students: {
        Row: {
          active: boolean;
          business_id: string;
          class_label: string | null;
          created_at: string;
          fee_reminded_on: string | null;
          guardian_name: string | null;
          guardian_phone: string | null;
          id: string;
          joined_on: string;
          name: string;
          note: string | null;
          student_phone: string | null;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          business_id: string;
          class_label?: string | null;
          created_at?: string;
          fee_reminded_on?: string | null;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          id?: string;
          joined_on: string;
          name: string;
          note?: string | null;
          student_phone?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          business_id?: string;
          class_label?: string | null;
          created_at?: string;
          fee_reminded_on?: string | null;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          id?: string;
          joined_on?: string;
          name?: string;
          note?: string | null;
          student_phone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'students_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      suppliers: {
        Row: {
          active: boolean;
          business_id: string;
          created_at: string;
          gstin: string | null;
          id: string;
          name: string;
          note: string | null;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          business_id: string;
          created_at?: string;
          gstin?: string | null;
          id?: string;
          name: string;
          note?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          business_id?: string;
          created_at?: string;
          gstin?: string | null;
          id?: string;
          name?: string;
          note?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'suppliers_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      tuition_settings: {
        Row: {
          business_id: string;
          fee_due_day: number;
          updated_at: string;
        };
        Insert: {
          business_id: string;
          fee_due_day?: number;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          fee_due_day?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tuition_settings_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: true;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      vehicles: {
        Row: {
          active: boolean;
          business_id: string;
          created_at: string;
          customer_id: string;
          fuel: string | null;
          id: string;
          last_km: number | null;
          make: string | null;
          model: string | null;
          next_service_km: number | null;
          next_service_on: string | null;
          note: string | null;
          reg_no: string;
          reminded_on: string | null;
          updated_at: string;
          year: number | null;
        };
        Insert: {
          active?: boolean;
          business_id: string;
          created_at?: string;
          customer_id: string;
          fuel?: string | null;
          id?: string;
          last_km?: number | null;
          make?: string | null;
          model?: string | null;
          next_service_km?: number | null;
          next_service_on?: string | null;
          note?: string | null;
          reg_no: string;
          reminded_on?: string | null;
          updated_at?: string;
          year?: number | null;
        };
        Update: {
          active?: boolean;
          business_id?: string;
          created_at?: string;
          customer_id?: string;
          fuel?: string | null;
          id?: string;
          last_km?: number | null;
          make?: string | null;
          model?: string | null;
          next_service_km?: number | null;
          next_service_on?: string | null;
          note?: string | null;
          reg_no?: string;
          reminded_on?: string | null;
          updated_at?: string;
          year?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'vehicles_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'vehicles_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      batch_list: {
        Row: {
          active: boolean | null;
          business_id: string | null;
          capacity: number | null;
          created_at: string | null;
          days: number[] | null;
          end_time: string | null;
          enrolled: number | null;
          id: string | null;
          monthly_fee: number | null;
          name: string | null;
          start_time: string | null;
          subject: string | null;
          teacher_name: string | null;
          teacher_staff_id: string | null;
          updated_at: string | null;
        };
        Relationships: [];
      };
      customer_dues: {
        Row: {
          active: boolean | null;
          address: string | null;
          business_id: string | null;
          created_at: string | null;
          due: number | null;
          gstin: string | null;
          id: string | null;
          name: string | null;
          note: string | null;
          phone: string | null;
          updated_at: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'customers_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      job_board: {
        Row: {
          belongings: string | null;
          business_id: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          complaint: string | null;
          condition_note: string | null;
          created_at: string | null;
          created_by: string | null;
          customer_id: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          delivered_at: string | null;
          estimate_total: number | null;
          fuel_level: number | null;
          id: string | null;
          invoice_id: string | null;
          make: string | null;
          mechanic_ids: string[] | null;
          mechanic_names: string[] | null;
          model: string | null;
          needs_ok: number | null;
          note: string | null;
          number: string | null;
          odometer_km: number | null;
          parts_returned: boolean | null;
          prices_include_gst: boolean | null;
          promised_at: string | null;
          ready_at: string | null;
          reg_no: string | null;
          rework_number: string | null;
          rework_of: string | null;
          seq: number | null;
          started_at: string | null;
          status: string | null;
          updated_at: string | null;
          vehicle_id: string | null;
        };
        Relationships: [];
      };
      student_list: {
        Row: {
          active: boolean | null;
          balance_due: number | null;
          batch_names: string[] | null;
          business_id: string | null;
          class_label: string | null;
          created_at: string | null;
          fee_reminded_on: string | null;
          guardian_name: string | null;
          guardian_phone: string | null;
          id: string | null;
          joined_on: string | null;
          name: string | null;
          note: string | null;
          student_phone: string | null;
          updated_at: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      accept_invite: { Args: { p_code: string }; Returns: string };
      add_adjustment: {
        Args: {
          p_amount: number;
          p_kind: Database['public']['Enums']['adjustment_kind'];
          p_month: string;
          p_note: string;
          p_staff_id: string;
        };
        Returns: string;
      };
      add_job_photo: {
        Args: { p_job_id: string; p_path: string; p_stage: string };
        Returns: string;
      };
      add_manual_punch: {
        Args: {
          p_kind: Database['public']['Enums']['punch_kind'];
          p_note: string;
          p_punched_at: string;
          p_staff_id: string;
        };
        Returns: string;
      };
      add_payment: {
        Args: {
          p_amount: number;
          p_invoice_id: string;
          p_method: string;
          p_note: string;
          p_paid_on: string;
        };
        Returns: string;
      };
      adjust_fee_due: {
        Args: { p_amount: number; p_due_id: string; p_reason: string };
        Returns: undefined;
      };
      advance_outstanding: { Args: { p_advance_id: string }; Returns: number };
      approve_job_estimate: {
        Args: {
          p_approved_by: string;
          p_job_id: string;
          p_method: string;
          p_note: string;
        };
        Returns: string;
      };
      assert_access: {
        Args: {
          p_business_id: string;
          p_module: string;
          p_roles: Database['public']['Enums']['member_role'][];
        };
        Returns: undefined;
      };
      assert_month_over: {
        Args: { p_business_id: string; p_month: string };
        Returns: undefined;
      };
      assert_payroll: { Args: { p_business_id: string }; Returns: undefined };
      assert_payroll_open: {
        Args: { p_business_id: string; p_from: string; p_to: string };
        Returns: undefined;
      };
      assert_staff_capacity: {
        Args: { p_business_id: string };
        Returns: undefined;
      };
      attendance_board: {
        Args: { p_business_id: string; p_date: string; p_now?: string };
        Returns: {
          designation: string;
          first_in: string;
          flagged_count: number;
          last_out: string;
          late_minutes: number;
          name: string;
          overridden: boolean;
          staff_id: string;
          status: string;
          worked_minutes: number;
        }[];
      };
      batch_roster: {
        Args: { p_batch_id: string; p_date: string };
        Returns: Json;
      };
      bill_gst_rate: { Args: { p_rate: number }; Returns: number };
      bill_gstin: { Args: { p_gstin: string }; Returns: string };
      bill_hsn: { Args: { p_hsn: string }; Returns: string };
      bill_phone: { Args: { p_phone: string }; Returns: string };
      bill_text: { Args: { p_max: number; p_text: string }; Returns: string };
      bill_invoice_for_change: {
        Args: { p_invoice_id: string };
        Returns: {
          balance_due: number;
          biz_address: string | null;
          biz_footer: string | null;
          biz_gstin: string | null;
          biz_name: string;
          biz_phone: string | null;
          business_id: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cgst: number;
          charge_gst: boolean;
          created_at: string;
          created_by: string | null;
          customer_address: string | null;
          customer_gstin: string | null;
          customer_id: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          fy: string;
          grand_total: number;
          id: string;
          invoice_date: string;
          note: string | null;
          number: string;
          paid_amount: number;
          prices_include_gst: boolean;
          round_off: number;
          seq: number;
          sgst: number;
          status: string;
          subtotal: number;
        };
        SetofOptions: {
          from: '*';
          to: 'invoices';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      business_date: {
        Args: { p_at: string; p_business_id: string };
        Returns: string;
      };
      can_payroll: { Args: { p_business_id: string }; Returns: boolean };
      can_view_staff: { Args: { p_staff_id: string }; Returns: boolean };
      cancel_fee_receipt: {
        Args: { p_reason: string; p_receipt_id: string };
        Returns: undefined;
      };
      cancel_invoice: {
        Args: { p_invoice_id: string; p_reason: string };
        Returns: undefined;
      };
      cancel_job_card: {
        Args: { p_job_id: string; p_reason: string };
        Returns: undefined;
      };
      cancel_leave: { Args: { p_request_id: string }; Returns: undefined };
      cancel_purchase: {
        Args: { p_purchase_id: string; p_reason: string };
        Returns: undefined;
      };
      claim_maintenance_run: {
        Args: { p_job: string; p_min_gap: string };
        Returns: boolean;
      };
      cleanup_invite_attempts: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      clear_attendance_override: {
        Args: { p_date: string; p_staff_id: string };
        Returns: undefined;
      };
      collect_fee: {
        Args: {
          p_amount: number;
          p_business_id: string;
          p_due_ids: string[];
          p_method: string;
          p_note: string;
          p_paid_on: string;
          p_student_id: string;
        };
        Returns: string;
      };
      compute_attendance_day: {
        Args: { p_date: string; p_now?: string; p_staff_id: string };
        Returns: {
          business_id: string;
          computed_at: string;
          first_in: string | null;
          flags: string[];
          last_out: string | null;
          late_minutes: number;
          on_date: string;
          ot_minutes: number;
          overridden_at: string | null;
          overridden_by: string | null;
          override_note: string | null;
          override_status: Database['public']['Enums']['day_status'] | null;
          staff_id: string;
          status: Database['public']['Enums']['day_status'];
          worked_minutes: number;
        };
        SetofOptions: {
          from: '*';
          to: 'attendance_days';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      correct_punch: {
        Args: { p_event_id: string; p_note: string; p_punched_at: string };
        Returns: string;
      };
      count_leave_days: {
        Args: { p_from: string; p_staff_id: string; p_to: string };
        Returns: number;
      };
      count_stock: {
        Args: { p_counted: number; p_item_id: string; p_note: string };
        Returns: string;
      };
      create_business: {
        Args: {
          p_address?: string;
          p_geofence_radius_m?: number;
          p_lat?: number;
          p_lng?: number;
          p_name: string;
          p_request_id?: string;
          p_type: Database['public']['Enums']['business_type'];
        };
        Returns: string;
      };
      create_invoice: {
        Args: {
          p_business_id: string;
          p_customer_id: string;
          p_invoice_date: string;
          p_lines: Json;
          p_note: string;
          p_payment_amount: number;
          p_payment_method: string;
          p_payment_mode: string;
          p_prices_include_gst: boolean;
        };
        Returns: string;
      };
      create_invite: {
        Args: {
          p_role?: Database['public']['Enums']['member_role'];
          p_staff_id: string;
        };
        Returns: string;
      };
      create_job_card: {
        Args: {
          p_belongings: string;
          p_business_id: string;
          p_complaint: string;
          p_condition_note: string;
          p_fuel_level: number;
          p_mechanic_ids: string[];
          p_odometer_km: number;
          p_prices_include_gst: boolean;
          p_promised_at: string;
          p_rework_of: string;
          p_vehicle_id: string;
        };
        Returns: string;
      };
      create_purchase: {
        Args: {
          p_bill_date: string;
          p_bill_no: string;
          p_business_id: string;
          p_lines: Json;
          p_note: string;
          p_supplier_id: string;
        };
        Returns: string;
      };
      create_staff: {
        Args: {
          p_base_rate?: number;
          p_business_id: string;
          p_commission_pct?: number;
          p_designation?: string;
          p_join_date?: string;
          p_name: string;
          p_ot_rate?: number;
          p_pay_type?: Database['public']['Enums']['pay_type'];
          p_phone?: string;
          p_shift_id?: string;
        };
        Returns: string;
      };
      decide_leave: {
        Args: { p_approve: boolean; p_note?: string; p_request_id: string };
        Returns: undefined;
      };
      delete_adjustment: {
        Args: { p_adjustment_id: string };
        Returns: undefined;
      };
      delete_category: { Args: { p_category_id: string }; Returns: undefined };
      deliver_job_card: {
        Args: {
          p_job_id: string;
          p_next_service_km: number;
          p_next_service_on: string;
          p_parts_returned: boolean;
          p_payment_amount: number;
          p_payment_method: string;
          p_payment_mode: string;
        };
        Returns: string;
      };
      display_status: {
        Args: {
          d: Omit<
            Database['public']['Tables']['attendance_days']['Row'],
            Database['public']['Tables']['attendance_days']['ComputedFields']
          >;
          p_now: string;
        };
        Returns: string;
      };
      distance_m: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number };
        Returns: number;
      };
      effective_day: {
        Args: { p_date: string; p_now?: string; p_staff_id: string };
        Returns: {
          business_id: string;
          computed_at: string;
          first_in: string | null;
          flags: string[];
          last_out: string | null;
          late_minutes: number;
          on_date: string;
          ot_minutes: number;
          overridden_at: string | null;
          overridden_by: string | null;
          override_note: string | null;
          override_status: Database['public']['Enums']['day_status'] | null;
          staff_id: string;
          status: Database['public']['Enums']['day_status'];
          worked_minutes: number;
        };
        SetofOptions: {
          from: '*';
          to: 'attendance_days';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      end_enrollment: {
        Args: { p_enrollment_id: string; p_on: string };
        Returns: undefined;
      };
      enroll_student: {
        Args: {
          p_batch_id: string;
          p_fee_amount: number;
          p_fee_plan: string;
          p_instalments: number;
          p_starts_on: string;
          p_student_id: string;
        };
        Returns: string;
      };
      expired_selfie_paths: { Args: { p_limit?: number }; Returns: string[] };
      fee_dues_list: {
        Args: { p_business_id: string };
        Returns: {
          balance: number;
          class_label: string;
          dues: number;
          guardian_name: string;
          guardian_phone: string;
          name: string;
          oldest_due_on: string;
          periods: string[];
          reminded_on: string;
          student_id: string;
        }[];
      };
      finalize_payroll: { Args: { p_run_id: string }; Returns: undefined };
      finish_maintenance_run: { Args: { p_job: string }; Returns: undefined };
      fy_label: { Args: { p_date: string }; Returns: string };
      has_role: {
        Args: {
          p_business_id: string;
          p_roles?: Database['public']['Enums']['member_role'][];
        };
        Returns: boolean;
      };
      inv_item_for_change: {
        Args: { p_item_id: string };
        Returns: {
          active: boolean;
          business_id: string;
          category_id: string | null;
          cost_price: number | null;
          created_at: string;
          id: string;
          is_low: boolean | null;
          name: string;
          reorder_level: number;
          sale_price: number | null;
          sku: string | null;
          stock_qty: number;
          unit: Database['public']['Enums']['stock_unit'];
          updated_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'items';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      inv_money: { Args: { p_amount: number }; Returns: number };
      inv_name: { Args: { p_max: number; p_name: string }; Returns: string };
      inv_name_taken: {
        Args: {
          p_business_id: string;
          p_item_id: string;
          p_name: string;
          p_sku: string;
        };
        Returns: undefined;
      };
      inv_qty: { Args: { p_qty: number }; Returns: number };
      is_own_staff_folder: {
        Args: { p_business: string; p_staff: string };
        Returns: boolean;
      };
      job_estimate: {
        Args: { p_job_id: string };
        Returns: Json;
      };
      job_photo_folder: {
        Args: { p_business: string; p_job: string };
        Returns: boolean;
      };
      leave_balances: {
        Args: { p_staff_id: string };
        Returns: {
          annual_quota: number;
          leave_type_id: string;
          name: string;
          paid: boolean;
          used: number;
        }[];
      };
      leave_days: {
        Args: { p_from: string; p_staff_id: string; p_to: string };
        Returns: number;
      };
      local_today: { Args: { p_business_id: string }; Returns: string };
      manages_business_folder: {
        Args: { p_business: string };
        Returns: boolean;
      };
      manages_member: { Args: { p_profile_id: string }; Returns: boolean };
      mark_batch_attendance: {
        Args: { p_absent_ids: string[]; p_batch_id: string; p_date: string };
        Returns: string;
      };
      mark_fee_reminded: {
        Args: { p_student_id: string };
        Returns: undefined;
      };
      mark_payslip_paid: {
        Args: {
          p_paid_on: string;
          p_paid_via: Database['public']['Enums']['advance_paid_via'];
          p_payslip_id: string;
        };
        Returns: undefined;
      };
      mark_selfies_deleted: { Args: { p_paths: string[] }; Returns: number };
      mark_vehicle_reminded: {
        Args: { p_vehicle_id: string };
        Returns: undefined;
      };
      module_enabled: {
        Args: { p_business_id: string; p_module: string };
        Returns: boolean;
      };
      my_attendance: {
        Args: { p_business_id: string; p_month: string };
        Returns: {
          first_in: string;
          flags: string[];
          last_out: string;
          late_minutes: number;
          on_date: string;
          status: string;
          worked_minutes: number;
        }[];
      };
      my_batches: {
        Args: { p_business_id: string; p_date: string };
        Returns: Json;
      };
      my_jobs: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      my_staff_id: { Args: { p_business_id: string }; Returns: string };
      override_attendance_day: {
        Args: {
          p_date: string;
          p_note: string;
          p_staff_id: string;
          p_status: Database['public']['Enums']['day_status'];
        };
        Returns: undefined;
      };
      payroll_fingerprint: {
        Args: { p_business_id: string; p_month: string };
        Returns: string;
      };
      payroll_folder: { Args: { p_business: string }; Returns: boolean };
      payroll_inputs: {
        Args: { p_business_id: string; p_month: string };
        Returns: Json;
      };
      payroll_inputs_raw: {
        Args: { p_business_id: string; p_month: string };
        Returns: Json;
      };
      payroll_locked: {
        Args: { p_business_id: string; p_date: string };
        Returns: boolean;
      };
      payroll_months: {
        Args: { p_business_id: string };
        Returns: {
          month: string;
          net_total: number;
          paid_count: number;
          staff_count: number;
          status: string;
        }[];
      };
      payroll_run_finalized: { Args: { p_run_id: string }; Returns: boolean };
      plan_rank: {
        Args: { p: Database['public']['Enums']['plan_key'] };
        Returns: number;
      };
      random_invite_code: { Args: Record<PropertyKey, never>; Returns: string };
      record_advance: {
        Args: {
          p_amount: number;
          p_given_on: string;
          p_instalment_amount: number;
          p_note: string;
          p_paid_via: Database['public']['Enums']['advance_paid_via'];
          p_recovery_mode: Database['public']['Enums']['recovery_mode'];
          p_staff_id: string;
          p_start_month: string;
        };
        Returns: string;
      };
      record_punch: {
        Args: {
          p_accuracy_m: number;
          p_business_id: string;
          p_client_uuid: string;
          p_device_time: string;
          p_kind: Database['public']['Enums']['punch_kind'];
          p_lat: number;
          p_lng: number;
          p_mocked: boolean;
          p_offline: boolean;
          p_selfie_path: string;
        };
        Returns: string;
      };
      record_repayment: {
        Args: {
          p_amount: number;
          p_note: string;
          p_on_date: string;
          p_staff_id: string;
        };
        Returns: undefined;
      };
      refresh_attendance_day: {
        Args: { p_date: string; p_staff_id: string };
        Returns: undefined;
      };
      remove_job_line: {
        Args: { p_line_id: string };
        Returns: undefined;
      };
      request_leave: {
        Args: {
          p_business_id: string;
          p_from: string;
          p_leave_type_id: string;
          p_reason?: string;
          p_to: string;
        };
        Returns: string;
      };
      require_note: { Args: { p_note: string }; Returns: string };
      resolve_shift: {
        Args: { p_business_id: string; p_shift_id: string };
        Returns: string;
      };
      review_punch: {
        Args: { p_approve: boolean; p_event_id: string; p_note?: string };
        Returns: undefined;
      };
      reviewable_staff: {
        Args: { p_staff_id: string };
        Returns: {
          active: boolean;
          business_id: string;
          created_at: string;
          designation: string | null;
          id: string;
          join_date: string;
          left_on: string | null;
          name: string;
          phone: string | null;
          shift_id: string | null;
          updated_at: string;
          user_id: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'staff';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      rollup_all_yesterday: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      rollup_attendance: {
        Args: { p_business_id: string; p_date: string };
        Returns: number;
      };
      rollup_business: {
        Args: { p_business_id: string; p_date: string };
        Returns: number;
      };
      sales_report: {
        Args: { p_business_id: string; p_from: string; p_to: string };
        Returns: Json;
      };
      save_batch: {
        Args: {
          p_batch_id: string;
          p_business_id: string;
          p_capacity: number;
          p_days: number[];
          p_end_time: string;
          p_monthly_fee: number;
          p_name: string;
          p_start_time: string;
          p_subject: string;
          p_teacher_staff_id: string;
        };
        Returns: string;
      };
      save_billing_settings: {
        Args: {
          p_address: string;
          p_business_id: string;
          p_charge_gst: boolean;
          p_gstin: string;
          p_invoice_footer: string;
          p_invoice_phone: string;
          p_name: string;
          p_upi_id: string;
        };
        Returns: undefined;
      };
      save_category: {
        Args: { p_business_id: string; p_category_id: string; p_name: string };
        Returns: string;
      };
      save_customer: {
        Args: {
          p_address: string;
          p_business_id: string;
          p_customer_id: string;
          p_gstin: string;
          p_name: string;
          p_note: string;
          p_phone: string;
        };
        Returns: string;
      };
      save_item: {
        Args: {
          p_business_id: string;
          p_category_id: string;
          p_cost_price: number;
          p_gst_rate?: number;
          p_hsn?: string;
          p_item_id: string;
          p_name: string;
          p_opening_qty: number;
          p_reorder_level: number;
          p_sale_price: number;
          p_sku: string;
          p_unit: Database['public']['Enums']['stock_unit'];
        };
        Returns: string;
      };
      save_job_line: {
        Args: {
          p_description: string;
          p_discount: number;
          p_gst_rate: number;
          p_hsn: string;
          p_item_id: string;
          p_job_id: string;
          p_kind: string;
          p_line_id: string;
          p_qty: number;
          p_rate: number;
          p_unit: string;
        };
        Returns: string;
      };
      save_payroll_draft: {
        Args: {
          p_business_id: string;
          p_fingerprint: string;
          p_month: string;
          p_payslips: Json;
        };
        Returns: string;
      };
      save_student: {
        Args: {
          p_business_id: string;
          p_class_label: string;
          p_guardian_name: string;
          p_guardian_phone: string;
          p_joined_on: string;
          p_name: string;
          p_note: string;
          p_student_id: string;
          p_student_phone: string;
        };
        Returns: string;
      };
      save_supplier: {
        Args: {
          p_business_id: string;
          p_gstin: string;
          p_name: string;
          p_note: string;
          p_phone: string;
          p_supplier_id: string;
        };
        Returns: string;
      };
      save_tuition_settings: {
        Args: { p_business_id: string; p_fee_due_day: number };
        Returns: undefined;
      };
      save_vehicle: {
        Args: {
          p_business_id: string;
          p_customer_id: string;
          p_fuel: string;
          p_make: string;
          p_model: string;
          p_note: string;
          p_reg_no: string;
          p_vehicle_id: string;
          p_year: number;
        };
        Returns: string;
      };
      service_due: {
        Args: { p_business_id: string };
        Returns: {
          customer_id: string;
          customer_name: string;
          customer_phone: string;
          id: string;
          last_km: number;
          make: string;
          model: string;
          next_service_km: number;
          next_service_on: string;
          reg_no: string;
          reminded_on: string;
        }[];
      };
      set_advance_slip: {
        Args: { p_advance_id: string; p_slip_path: string };
        Returns: undefined;
      };
      set_batch_active: {
        Args: { p_active: boolean; p_batch_id: string };
        Returns: undefined;
      };
      set_customer_active: {
        Args: { p_active: boolean; p_customer_id: string };
        Returns: undefined;
      };
      set_item_active: {
        Args: { p_active: boolean; p_item_id: string };
        Returns: undefined;
      };
      set_job_status: {
        Args: { p_job_id: string; p_status: string };
        Returns: undefined;
      };
      set_member_role: {
        Args: {
          p_membership_id: string;
          p_role: Database['public']['Enums']['member_role'];
        };
        Returns: undefined;
      };
      set_next_invoice_number: {
        Args: { p_business_id: string; p_next: number };
        Returns: undefined;
      };
      set_payroll_access: {
        Args: { p_allow: boolean; p_membership_id: string };
        Returns: undefined;
      };
      set_payroll_settings: {
        Args: { p_business_id: string; p_period_days: number };
        Returns: undefined;
      };
      set_staff_active: {
        Args: { p_active: boolean; p_left_on?: string; p_staff_id: string };
        Returns: undefined;
      };
      set_student_active: {
        Args: { p_active: boolean; p_student_id: string };
        Returns: undefined;
      };
      set_supplier_active: {
        Args: { p_active: boolean; p_supplier_id: string };
        Returns: undefined;
      };
      set_vehicle_active: {
        Args: { p_active: boolean; p_vehicle_id: string };
        Returns: undefined;
      };
      staff_advance_balances: {
        Args: { p_business_id: string };
        Returns: {
          open_count: number;
          outstanding: number;
          staff_id: string;
        }[];
      };
      staff_snapshot: { Args: { p_staff_id: string }; Returns: Json };
      stock_in: {
        Args: {
          p_item_id: string;
          p_note: string;
          p_qty: number;
          p_supplier_id: string;
          p_unit_cost: number;
        };
        Returns: string;
      };
      stock_out: {
        Args: {
          p_item_id: string;
          p_kind: Database['public']['Enums']['stock_move_kind'];
          p_note: string;
          p_qty: number;
        };
        Returns: string;
      };
      sync_fee_dues: {
        Args: { p_business_id: string };
        Returns: undefined;
      };
      trigger_selfie_cleanup: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      tuition_today: {
        Args: { p_business_id: string; p_date: string };
        Returns: Json;
      };
      undo_movement: {
        Args: { p_movement_id: string; p_note: string };
        Returns: string;
      };
      unlock_payroll: {
        Args: { p_reason: string; p_run_id: string };
        Returns: undefined;
      };
      update_job_card: {
        Args: {
          p_job_id: string;
          p_mechanic_ids: string[];
          p_note: string;
          p_prices_include_gst: boolean;
          p_promised_at: string;
        };
        Returns: undefined;
      };
      update_staff: {
        Args: {
          p_base_rate?: number;
          p_commission_pct?: number;
          p_designation?: string;
          p_join_date?: string;
          p_name: string;
          p_ot_rate?: number;
          p_pay_from?: string;
          p_pay_type?: Database['public']['Enums']['pay_type'];
          p_phone?: string;
          p_shift_id?: string;
          p_staff_id: string;
        };
        Returns: undefined;
      };
      void_advance: {
        Args: { p_advance_id: string; p_reason: string };
        Returns: undefined;
      };
      void_payment: {
        Args: { p_payment_id: string; p_reason: string };
        Returns: undefined;
      };
      ws_can_see_job: {
        Args: { p_job_id: string };
        Returns: boolean;
      };
      ws_line_amounts: {
        Args: {
          p_charge_gst: boolean;
          p_discount: number;
          p_gst_rate: number;
          p_include: boolean;
          p_qty: number;
          p_rate: number;
        };
        Returns: { cgst: number; taxable: number; total: number }[];
      };
    };
    Enums: {
      adjustment_kind: 'bonus' | 'commission' | 'fine' | 'deduction';
      advance_paid_via: 'cash' | 'upi' | 'bank';
      advance_status: 'active' | 'settled' | 'void';
      advance_tx_kind: 'recovery' | 'repayment' | 'reversal';
      business_type: 'workshop' | 'tuition' | 'salon' | 'generic';
      day_status: 'present' | 'half_day' | 'absent' | 'leave' | 'holiday' | 'weekly_off';
      member_role: 'owner' | 'manager' | 'staff';
      member_status: 'active' | 'invited' | 'removed';
      pay_type: 'monthly' | 'daily' | 'hourly';
      plan_key: 'free' | 'pro' | 'business';
      punch_kind: 'in' | 'out';
      punch_source: 'self' | 'manager' | 'kiosk';
      recovery_mode: 'full' | 'instalment' | 'manual';
      stock_move_kind:
        | 'purchase'
        | 'stock_in'
        | 'used'
        | 'sold'
        | 'damaged'
        | 'lost'
        | 'returned_to_supplier'
        | 'adjustment'
        | 'reversal'
        | 'invoice'
        | 'job';
      stock_unit: 'pcs' | 'kg' | 'g' | 'l' | 'ml' | 'm' | 'box' | 'pack' | 'set' | 'pair';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      adjustment_kind: ['bonus', 'commission', 'fine', 'deduction'],
      advance_paid_via: ['cash', 'upi', 'bank'],
      advance_status: ['active', 'settled', 'void'],
      advance_tx_kind: ['recovery', 'repayment', 'reversal'],
      business_type: ['workshop', 'tuition', 'salon', 'generic'],
      day_status: ['present', 'half_day', 'absent', 'leave', 'holiday', 'weekly_off'],
      member_role: ['owner', 'manager', 'staff'],
      member_status: ['active', 'invited', 'removed'],
      pay_type: ['monthly', 'daily', 'hourly'],
      plan_key: ['free', 'pro', 'business'],
      punch_kind: ['in', 'out'],
      punch_source: ['self', 'manager', 'kiosk'],
      recovery_mode: ['full', 'instalment', 'manual'],
      stock_move_kind: [
        'purchase',
        'stock_in',
        'used',
        'sold',
        'damaged',
        'lost',
        'returned_to_supplier',
        'adjustment',
        'reversal',
        'invoice',
        'job',
      ],
      stock_unit: ['pcs', 'kg', 'g', 'l', 'ml', 'm', 'box', 'pack', 'set', 'pair'],
    },
  },
} as const;
