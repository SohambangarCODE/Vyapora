// Supabase database types, generated from the migrations by supabase/scripts/gen-types.ts.
// Regenerate with `pnpm db:types:local` (no Docker) or `pnpm db:types:linked` (cloud project).
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: { PostgrestVersion: '12' };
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
          selfie_path: string | null;
          server_time: string;
          source: Database['public']['Enums']['punch_source'];
          staff_id: string;
          status: string;
        };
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
      business_modules: {
        Row: {
          business_id: string;
          created_at: string;
          enabled: boolean;
          module_key: string;
          updated_at: string;
        };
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
          created_at: string;
          creation_request_id: string | null;
          currency: string;
          geofence_radius_m: number;
          gstin: string | null;
          id: string;
          lat: number | null;
          lng: number | null;
          name: string;
          org_id: string;
          settings: Json;
          timezone: string;
          type: Database['public']['Enums']['business_type'];
          updated_at: string;
          upi_id: string | null;
        };
        Insert: {
          address?: string | null;
          created_at?: string;
          creation_request_id?: string | null;
          currency?: string;
          geofence_radius_m?: number;
          gstin?: string | null;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          name: string;
          org_id: string;
          settings?: Json;
          timezone?: string;
          type: Database['public']['Enums']['business_type'];
          updated_at?: string;
          upi_id?: string | null;
        };
        Update: {
          address?: string | null;
          created_at?: string;
          creation_request_id?: string | null;
          currency?: string;
          geofence_radius_m?: number;
          gstin?: string | null;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          name?: string;
          org_id?: string;
          settings?: Json;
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
      holidays: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
          name: string;
          on_date: string;
        };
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
          breakdown: Json;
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
        Insert: {
          breakdown: Json;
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
          breakdown?: Json;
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
    };
    Views: { [_ in never]: never };
    Functions: {
      accept_invite: {
        Args: { p_code: string };
        Returns: string;
      };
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
      add_manual_punch: {
        Args: {
          p_kind: Database['public']['Enums']['punch_kind'];
          p_note: string;
          p_punched_at: string;
          p_staff_id: string;
        };
        Returns: string;
      };
      advance_outstanding: {
        Args: { p_advance_id: string };
        Returns: number;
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
      can_payroll: {
        Args: { p_business_id: string };
        Returns: boolean;
      };
      cancel_leave: {
        Args: { p_request_id: string };
        Returns: undefined;
      };
      clear_attendance_override: {
        Args: { p_date: string; p_staff_id: string };
        Returns: undefined;
      };
      correct_punch: {
        Args: { p_event_id: string; p_note: string; p_punched_at: string };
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
      create_invite: {
        Args: { p_role?: Database['public']['Enums']['member_role']; p_staff_id: string };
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
      distance_m: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number };
        Returns: number;
      };
      finalize_payroll: {
        Args: { p_run_id: string };
        Returns: undefined;
      };
      has_role: {
        Args: { p_business_id: string; p_roles?: Database['public']['Enums']['member_role'][] };
        Returns: boolean;
      };
      is_own_staff_folder: {
        Args: { p_business: string; p_staff: string };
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
      manages_business_folder: {
        Args: { p_business: string };
        Returns: boolean;
      };
      manages_member: {
        Args: { p_profile_id: string };
        Returns: boolean;
      };
      mark_payslip_paid: {
        Args: {
          p_paid_on: string;
          p_paid_via: Database['public']['Enums']['advance_paid_via'];
          p_payslip_id: string;
        };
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
      override_attendance_day: {
        Args: {
          p_date: string;
          p_note: string;
          p_staff_id: string;
          p_status: Database['public']['Enums']['day_status'];
        };
        Returns: undefined;
      };
      payroll_folder: {
        Args: { p_business: string };
        Returns: boolean;
      };
      payroll_inputs: {
        Args: { p_business_id: string; p_month: string };
        Returns: Json;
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
      payroll_run_finalized: {
        Args: { p_run_id: string };
        Returns: boolean;
      };
      plan_rank: {
        Args: { p: Database['public']['Enums']['plan_key'] };
        Returns: number;
      };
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
        Args: { p_amount: number; p_note: string; p_on_date: string; p_staff_id: string };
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
      review_punch: {
        Args: { p_approve: boolean; p_event_id: string; p_note?: string };
        Returns: undefined;
      };
      rollup_attendance: {
        Args: { p_business_id: string; p_date: string };
        Returns: number;
      };
      save_payroll_draft: {
        Args: { p_business_id: string; p_fingerprint: string; p_month: string; p_payslips: Json };
        Returns: string;
      };
      set_advance_slip: {
        Args: { p_advance_id: string; p_slip_path: string };
        Returns: undefined;
      };
      set_member_role: {
        Args: { p_membership_id: string; p_role: Database['public']['Enums']['member_role'] };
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
      staff_advance_balances: {
        Args: { p_business_id: string };
        Returns: { open_count: number; outstanding: number; staff_id: string }[];
      };
      unlock_payroll: {
        Args: { p_reason: string; p_run_id: string };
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
    };
    CompositeTypes: { [_ in never]: never };
  };
};
