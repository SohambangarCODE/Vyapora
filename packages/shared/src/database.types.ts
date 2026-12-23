// Supabase database types. Regenerate with `pnpm db:types` (needs the local Supabase stack);
// CI fails if this file differs from the generated output.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '12';
  };
  public: {
    Tables: {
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
      memberships: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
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
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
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
      has_role: {
        Args: {
          p_business_id: string;
          p_roles?: Database['public']['Enums']['member_role'][];
        };
        Returns: boolean;
      };
      manages_member: {
        Args: { p_profile_id: string };
        Returns: boolean;
      };
      module_enabled: {
        Args: { p_business_id: string; p_module: string };
        Returns: boolean;
      };
      plan_rank: {
        Args: { p: Database['public']['Enums']['plan_key'] };
        Returns: number;
      };
    };
    Enums: {
      business_type: 'workshop' | 'tuition' | 'salon' | 'generic';
      member_role: 'owner' | 'manager' | 'staff';
      member_status: 'active' | 'invited' | 'removed';
      plan_key: 'free' | 'pro' | 'business';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
