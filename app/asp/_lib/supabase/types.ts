// Generated from supabase/migrations by `npm run types:gen`. Do not edit.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      asp_audit_events: {
        Row: {
          action: 'create' | 'update' | 'delete';
          changes: Json | null;
          entity_id: string;
          entity_type: string;
          id: string;
          performed_at: string;
          performed_by: string | null;
        };
        Insert: {
          action: 'create' | 'update' | 'delete';
          changes?: Json | null | undefined;
          entity_id: string;
          entity_type: string;
          id?: string | undefined;
          performed_at?: string | undefined;
          performed_by?: string | null | undefined;
        };
        Update: {
          action?: 'create' | 'update' | 'delete' | undefined;
          changes?: Json | null | undefined;
          entity_id?: string | undefined;
          entity_type?: string | undefined;
          id?: string | undefined;
          performed_at?: string | undefined;
          performed_by?: string | null | undefined;
        };
        Relationships: [
        ];
      };
      asp_calendar_rules: {
        Row: {
          created_at: string;
          created_by: string | null;
          days_of_week: string[] | null;
          description: string | null;
          early_dismissal_time: string | null;
          end_date: string;
          id: string;
          is_active: boolean;
          rule_type: 'District-Wide Break' | 'District Pro-D Day' | 'School-Specific Holiday' | 'School Pro-D Day' | 'Early Dismissal' | 'Student Temporary Absence' | 'Student Recurring Schedule' | 'Attends Every Other Week' | 'Temporary Day Switch' | 'Extra Pickup Day';
          start_date: string;
          start_week: 'Absent' | 'Present' | null;
          switch_from_to: string | null;
          target_name: string | null;
          target_school_id: string | null;
          target_student_id: string | null;
          target_type: 'all' | 'school' | 'student';
          to_confirm: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          days_of_week?: string[] | null | undefined;
          description?: string | null | undefined;
          early_dismissal_time?: string | null | undefined;
          end_date: string;
          id?: string | undefined;
          is_active?: boolean | undefined;
          rule_type: 'District-Wide Break' | 'District Pro-D Day' | 'School-Specific Holiday' | 'School Pro-D Day' | 'Early Dismissal' | 'Student Temporary Absence' | 'Student Recurring Schedule' | 'Attends Every Other Week' | 'Temporary Day Switch' | 'Extra Pickup Day';
          start_date: string;
          start_week?: 'Absent' | 'Present' | null | undefined;
          switch_from_to?: string | null | undefined;
          target_name?: string | null | undefined;
          target_school_id?: string | null | undefined;
          target_student_id?: string | null | undefined;
          target_type: 'all' | 'school' | 'student';
          to_confirm?: boolean | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          days_of_week?: string[] | null | undefined;
          description?: string | null | undefined;
          early_dismissal_time?: string | null | undefined;
          end_date?: string | undefined;
          id?: string | undefined;
          is_active?: boolean | undefined;
          rule_type?: 'District-Wide Break' | 'District Pro-D Day' | 'School-Specific Holiday' | 'School Pro-D Day' | 'Early Dismissal' | 'Student Temporary Absence' | 'Student Recurring Schedule' | 'Attends Every Other Week' | 'Temporary Day Switch' | 'Extra Pickup Day' | undefined;
          start_date?: string | undefined;
          start_week?: 'Absent' | 'Present' | null | undefined;
          switch_from_to?: string | null | undefined;
          target_name?: string | null | undefined;
          target_school_id?: string | null | undefined;
          target_student_id?: string | null | undefined;
          target_type?: 'all' | 'school' | 'student' | undefined;
          to_confirm?: boolean | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_calendar_rules_target_school_id_fkey'; columns: ['target_school_id']; isOneToOne: false; referencedRelation: 'asp_schools'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_calendar_rules_target_student_id_fkey'; columns: ['target_student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      asp_daily_attendance: {
        Row: {
          applied_rule_ids: string[] | null;
          created_at: string;
          created_by: string | null;
          date: string;
          effective_dismissal_time: string | null;
          id: string;
          is_manual_override: boolean;
          materialized_at: string;
          modified_by: string;
          needs_booster: boolean | null;
          original_status: string | null;
          resolved_dismissal_time: string | null;
          resolved_status: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D' | null;
          status: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D';
          student_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          applied_rule_ids?: string[] | null | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date: string;
          effective_dismissal_time?: string | null | undefined;
          id?: string | undefined;
          is_manual_override?: boolean | undefined;
          materialized_at?: string | undefined;
          modified_by?: string | undefined;
          needs_booster?: boolean | null | undefined;
          original_status?: string | null | undefined;
          resolved_dismissal_time?: string | null | undefined;
          resolved_status?: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D' | null | undefined;
          status: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D';
          student_id: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          applied_rule_ids?: string[] | null | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date?: string | undefined;
          effective_dismissal_time?: string | null | undefined;
          id?: string | undefined;
          is_manual_override?: boolean | undefined;
          materialized_at?: string | undefined;
          modified_by?: string | undefined;
          needs_booster?: boolean | null | undefined;
          original_status?: string | null | undefined;
          resolved_dismissal_time?: string | null | undefined;
          resolved_status?: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D' | null | undefined;
          status?: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D' | undefined;
          student_id?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_daily_attendance_student_id_fkey'; columns: ['student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      asp_distance_cache: {
        Row: {
          cached_at: string;
          destination_lat_lng: string;
          distance_km: number;
          duration_min: number;
          id: string;
          origin_lat_lng: string;
          provider: string;
          travel_mode: string;
        };
        Insert: {
          cached_at?: string | undefined;
          destination_lat_lng: string;
          distance_km: number;
          duration_min: number;
          id?: string | undefined;
          origin_lat_lng: string;
          provider: string;
          travel_mode?: string | undefined;
        };
        Update: {
          cached_at?: string | undefined;
          destination_lat_lng?: string | undefined;
          distance_km?: number | undefined;
          duration_min?: number | undefined;
          id?: string | undefined;
          origin_lat_lng?: string | undefined;
          provider?: string | undefined;
          travel_mode?: string | undefined;
        };
        Relationships: [
        ];
      };
      asp_enrollments: {
        Row: {
          answered_on: string | null;
          asked_on: string | null;
          closed_reason: 'not_returning' | 'no_reply' | 'left' | 'mistake' | null;
          contract_days: string[];
          created_at: string;
          created_by: string | null;
          dismissal_time: string | null;
          drop_off_days: string[];
          early_dismissal_time: string | null;
          end_date: string;
          first_pickup_date: string | null;
          home_address: string | null;
          id: string;
          notes: string | null;
          paperwork_done_on: string | null;
          renewed_from: string | null;
          reply_by: string | null;
          school_id: string;
          school_year_id: string;
          start_date: string;
          status: 'pending' | 'active' | 'cancelled';
          student_id: string;
          updated_at: string;
          updated_by: string | null;
          uses_home_drop_off: boolean;
        };
        Insert: {
          answered_on?: string | null | undefined;
          asked_on?: string | null | undefined;
          closed_reason?: 'not_returning' | 'no_reply' | 'left' | 'mistake' | null | undefined;
          contract_days: string[];
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          dismissal_time?: string | null | undefined;
          drop_off_days?: string[] | undefined;
          early_dismissal_time?: string | null | undefined;
          end_date: string;
          first_pickup_date?: string | null | undefined;
          home_address?: string | null | undefined;
          id?: string | undefined;
          notes?: string | null | undefined;
          paperwork_done_on?: string | null | undefined;
          renewed_from?: string | null | undefined;
          reply_by?: string | null | undefined;
          school_id: string;
          school_year_id: string;
          start_date: string;
          status?: 'pending' | 'active' | 'cancelled' | undefined;
          student_id: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          uses_home_drop_off?: boolean | undefined;
        };
        Update: {
          answered_on?: string | null | undefined;
          asked_on?: string | null | undefined;
          closed_reason?: 'not_returning' | 'no_reply' | 'left' | 'mistake' | null | undefined;
          contract_days?: string[] | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          dismissal_time?: string | null | undefined;
          drop_off_days?: string[] | undefined;
          early_dismissal_time?: string | null | undefined;
          end_date?: string | undefined;
          first_pickup_date?: string | null | undefined;
          home_address?: string | null | undefined;
          id?: string | undefined;
          notes?: string | null | undefined;
          paperwork_done_on?: string | null | undefined;
          renewed_from?: string | null | undefined;
          reply_by?: string | null | undefined;
          school_id?: string | undefined;
          school_year_id?: string | undefined;
          start_date?: string | undefined;
          status?: 'pending' | 'active' | 'cancelled' | undefined;
          student_id?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          uses_home_drop_off?: boolean | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_enrollments_renewed_from_fkey'; columns: ['renewed_from']; isOneToOne: false; referencedRelation: 'asp_enrollments'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_enrollments_school_id_fkey'; columns: ['school_id']; isOneToOne: false; referencedRelation: 'asp_schools'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_enrollments_school_year_id_fkey'; columns: ['school_year_id']; isOneToOne: false; referencedRelation: 'asp_school_years'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_enrollments_student_id_fkey'; columns: ['student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      asp_guardians: {
        Row: {
          created_at: string;
          created_by: string | null;
          email: string | null;
          id: string;
          is_primary: boolean;
          name: string;
          phone: string | null;
          student_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          email?: string | null | undefined;
          id?: string | undefined;
          is_primary?: boolean | undefined;
          name: string;
          phone?: string | null | undefined;
          student_id: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          email?: string | null | undefined;
          id?: string | undefined;
          is_primary?: boolean | undefined;
          name?: string | undefined;
          phone?: string | null | undefined;
          student_id?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_guardians_student_id_fkey'; columns: ['student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      asp_gym_ends: {
        Row: {
          enrollment_id: string;
          own_end: string | null;
          written_end: string | null;
        };
        Insert: {
          enrollment_id: string;
          own_end?: string | null | undefined;
          written_end?: string | null | undefined;
        };
        Update: {
          enrollment_id?: string | undefined;
          own_end?: string | null | undefined;
          written_end?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_gym_ends_enrollment_id_fkey'; columns: ['enrollment_id']; isOneToOne: true; referencedRelation: 'asp_enrollments'; referencedColumns: ['id'] },
        ];
      };
      asp_gym_exits: {
        Row: {
          cancellation_id: string;
          cancelled_for: string | null;
          changed_at: string;
          enrollment_id: string;
          last_day: string;
          state: 'leaving' | 'unsure' | 'ended' | 'returned' | 'owner';
          student_id: string;
        };
        Insert: {
          cancellation_id: string;
          cancelled_for?: string | null | undefined;
          changed_at?: string | undefined;
          enrollment_id: string;
          last_day: string;
          state: 'leaving' | 'unsure' | 'ended' | 'returned' | 'owner';
          student_id: string;
        };
        Update: {
          cancellation_id?: string | undefined;
          cancelled_for?: string | null | undefined;
          changed_at?: string | undefined;
          enrollment_id?: string | undefined;
          last_day?: string | undefined;
          state?: 'leaving' | 'unsure' | 'ended' | 'returned' | 'owner' | undefined;
          student_id?: string | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_gym_exits_enrollment_id_fkey'; columns: ['enrollment_id']; isOneToOne: false; referencedRelation: 'asp_enrollments'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_gym_exits_student_id_fkey'; columns: ['student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      asp_gym_signups: {
        Row: {
          enrollment_id: string;
          made_on: string;
          signup_id: string;
          student_id: string;
        };
        Insert: {
          enrollment_id: string;
          made_on: string;
          signup_id: string;
          student_id: string;
        };
        Update: {
          enrollment_id?: string | undefined;
          made_on?: string | undefined;
          signup_id?: string | undefined;
          student_id?: string | undefined;
        };
        Relationships: [
        ];
      };
      asp_map_calls: {
        Row: {
          calls: number;
          day: string;
          service: 'routes' | 'geocoding';
        };
        Insert: {
          calls?: number | undefined;
          day: string;
          service: 'routes' | 'geocoding';
        };
        Update: {
          calls?: number | undefined;
          day?: string | undefined;
          service?: 'routes' | 'geocoding' | undefined;
        };
        Relationships: [
        ];
      };
      asp_plan_changes: {
        Row: {
          created_at: string;
          detail: string;
          id: string;
          kind: 'removed' | 'time' | 'unseated' | 'staff' | 'vehicle';
          plan_id: string;
          subject_id: string;
          subject_name: string;
        };
        Insert: {
          created_at?: string | undefined;
          detail: string;
          id?: string | undefined;
          kind: 'removed' | 'time' | 'unseated' | 'staff' | 'vehicle';
          plan_id: string;
          subject_id: string;
          subject_name: string;
        };
        Update: {
          created_at?: string | undefined;
          detail?: string | undefined;
          id?: string | undefined;
          kind?: 'removed' | 'time' | 'unseated' | 'staff' | 'vehicle' | undefined;
          plan_id?: string | undefined;
          subject_id?: string | undefined;
          subject_name?: string | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_plan_changes_plan_id_fkey'; columns: ['plan_id']; isOneToOne: false; referencedRelation: 'asp_route_plans'; referencedColumns: ['id'] },
        ];
      };
      asp_route_exports: {
        Row: {
          created_at: string;
          created_by: string | null;
          document: Json;
          filename: string;
          fingerprint: string;
          id: string;
          override_reason: string | null;
          route_id: string;
          version: number;
        };
        Insert: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          document: Json;
          filename: string;
          fingerprint: string;
          id?: string | undefined;
          override_reason?: string | null | undefined;
          route_id: string;
          version: number;
        };
        Update: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          document?: Json | undefined;
          filename?: string | undefined;
          fingerprint?: string | undefined;
          id?: string | undefined;
          override_reason?: string | null | undefined;
          route_id?: string | undefined;
          version?: number | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_route_exports_route_id_fkey'; columns: ['route_id']; isOneToOne: false; referencedRelation: 'asp_routes'; referencedColumns: ['id'] },
        ];
      };
      asp_route_plan_students: {
        Row: {
          attendance_status: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D';
          created_at: string;
          created_by: string | null;
          dismissal_time: string | null;
          drop_off_only: boolean;
          id: string;
          needs_booster: boolean;
          plan_id: string;
          school_id: string | null;
          school_name_snapshot: string;
          student_id: string;
          student_name_snapshot: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          attendance_status: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D';
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          dismissal_time?: string | null | undefined;
          drop_off_only?: boolean | undefined;
          id?: string | undefined;
          needs_booster?: boolean | undefined;
          plan_id: string;
          school_id?: string | null | undefined;
          school_name_snapshot: string;
          student_id: string;
          student_name_snapshot: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          attendance_status?: 'P' | 'A' | 'N' | 'E' | 'ED' | 'D' | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          dismissal_time?: string | null | undefined;
          drop_off_only?: boolean | undefined;
          id?: string | undefined;
          needs_booster?: boolean | undefined;
          plan_id?: string | undefined;
          school_id?: string | null | undefined;
          school_name_snapshot?: string | undefined;
          student_id?: string | undefined;
          student_name_snapshot?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_route_plan_students_plan_id_fkey'; columns: ['plan_id']; isOneToOne: false; referencedRelation: 'asp_route_plans'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_route_plan_students_school_id_fkey'; columns: ['school_id']; isOneToOne: false; referencedRelation: 'asp_schools'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_route_plan_students_student_id_fkey'; columns: ['student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      asp_route_plans: {
        Row: {
          absent_count: number;
          created_at: string;
          created_by: string | null;
          drop_off_count: number;
          finalized_at: string | null;
          finalized_by: string | null;
          generated_at: string;
          generated_by: string | null;
          id: string;
          plan_date: string;
          present_count: number;
          routable_count: number;
          school_count: number;
          status: 'draft' | 'finalized';
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          absent_count?: number | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          drop_off_count?: number | undefined;
          finalized_at?: string | null | undefined;
          finalized_by?: string | null | undefined;
          generated_at?: string | undefined;
          generated_by?: string | null | undefined;
          id?: string | undefined;
          plan_date: string;
          present_count?: number | undefined;
          routable_count?: number | undefined;
          school_count?: number | undefined;
          status?: 'draft' | 'finalized' | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          absent_count?: number | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          drop_off_count?: number | undefined;
          finalized_at?: string | null | undefined;
          finalized_by?: string | null | undefined;
          generated_at?: string | undefined;
          generated_by?: string | null | undefined;
          id?: string | undefined;
          plan_date?: string | undefined;
          present_count?: number | undefined;
          routable_count?: number | undefined;
          school_count?: number | undefined;
          status?: 'draft' | 'finalized' | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
        ];
      };
      asp_route_stops: {
        Row: {
          created_at: string;
          created_by: string | null;
          dismissal_time_snapshot: string | null;
          distance_from_prev_km: number | null;
          duration_from_prev_min: number | null;
          id: string;
          needs_booster: boolean;
          order_index: number;
          responsible_staff_id: string | null;
          responsible_staff_name_snapshot: string | null;
          route_id: string;
          school_address_snapshot: string | null;
          school_id: string;
          school_name_snapshot: string;
          seat_number: number;
          stop_order: string | null;
          student_id: string;
          student_name_snapshot: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          dismissal_time_snapshot?: string | null | undefined;
          distance_from_prev_km?: number | null | undefined;
          duration_from_prev_min?: number | null | undefined;
          id?: string | undefined;
          needs_booster?: boolean | undefined;
          order_index: number;
          responsible_staff_id?: string | null | undefined;
          responsible_staff_name_snapshot?: string | null | undefined;
          route_id: string;
          school_address_snapshot?: string | null | undefined;
          school_id: string;
          school_name_snapshot: string;
          seat_number: number;
          stop_order?: string | null | undefined;
          student_id: string;
          student_name_snapshot: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          dismissal_time_snapshot?: string | null | undefined;
          distance_from_prev_km?: number | null | undefined;
          duration_from_prev_min?: number | null | undefined;
          id?: string | undefined;
          needs_booster?: boolean | undefined;
          order_index?: number | undefined;
          responsible_staff_id?: string | null | undefined;
          responsible_staff_name_snapshot?: string | null | undefined;
          route_id?: string | undefined;
          school_address_snapshot?: string | null | undefined;
          school_id?: string | undefined;
          school_name_snapshot?: string | undefined;
          seat_number?: number | undefined;
          stop_order?: string | null | undefined;
          student_id?: string | undefined;
          student_name_snapshot?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_route_stops_responsible_staff_id_fkey'; columns: ['responsible_staff_id']; isOneToOne: false; referencedRelation: 'asp_staff'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_route_stops_route_id_fkey'; columns: ['route_id']; isOneToOne: false; referencedRelation: 'asp_routes'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_route_stops_school_id_fkey'; columns: ['school_id']; isOneToOne: false; referencedRelation: 'asp_schools'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_route_stops_student_id_fkey'; columns: ['student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      asp_routes: {
        Row: {
          created_at: string;
          created_by: string | null;
          date: string;
          driver_is_manual: boolean;
          driver_name_snapshot: string | null;
          driver_staff_id: string | null;
          exported_at: string | null;
          exported_by: string | null;
          helper_is_manual: boolean;
          helper_name_snapshot: string | null;
          helper_staff_id: string | null;
          id: string;
          plan_id: string | null;
          plate_number_snapshot: string | null;
          run_number: number;
          status: 'draft' | 'active' | 'completed' | 'stale';
          total_distance_km: number | null;
          trip_label: string | null;
          trip_notes: string | null;
          updated_at: string;
          updated_by: string | null;
          vehicle_id: string | null;
          vehicle_name_snapshot: string | null;
        };
        Insert: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date: string;
          driver_is_manual?: boolean | undefined;
          driver_name_snapshot?: string | null | undefined;
          driver_staff_id?: string | null | undefined;
          exported_at?: string | null | undefined;
          exported_by?: string | null | undefined;
          helper_is_manual?: boolean | undefined;
          helper_name_snapshot?: string | null | undefined;
          helper_staff_id?: string | null | undefined;
          id?: string | undefined;
          plan_id?: string | null | undefined;
          plate_number_snapshot?: string | null | undefined;
          run_number?: number | undefined;
          status?: 'draft' | 'active' | 'completed' | 'stale' | undefined;
          total_distance_km?: number | null | undefined;
          trip_label?: string | null | undefined;
          trip_notes?: string | null | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          vehicle_id?: string | null | undefined;
          vehicle_name_snapshot?: string | null | undefined;
        };
        Update: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date?: string | undefined;
          driver_is_manual?: boolean | undefined;
          driver_name_snapshot?: string | null | undefined;
          driver_staff_id?: string | null | undefined;
          exported_at?: string | null | undefined;
          exported_by?: string | null | undefined;
          helper_is_manual?: boolean | undefined;
          helper_name_snapshot?: string | null | undefined;
          helper_staff_id?: string | null | undefined;
          id?: string | undefined;
          plan_id?: string | null | undefined;
          plate_number_snapshot?: string | null | undefined;
          run_number?: number | undefined;
          status?: 'draft' | 'active' | 'completed' | 'stale' | undefined;
          total_distance_km?: number | null | undefined;
          trip_label?: string | null | undefined;
          trip_notes?: string | null | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          vehicle_id?: string | null | undefined;
          vehicle_name_snapshot?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_routes_driver_staff_id_fkey'; columns: ['driver_staff_id']; isOneToOne: false; referencedRelation: 'asp_staff'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_routes_helper_staff_id_fkey'; columns: ['helper_staff_id']; isOneToOne: false; referencedRelation: 'asp_staff'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_routes_plan_id_fkey'; columns: ['plan_id']; isOneToOne: false; referencedRelation: 'asp_route_plans'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_routes_vehicle_id_fkey'; columns: ['vehicle_id']; isOneToOne: false; referencedRelation: 'asp_vehicles'; referencedColumns: ['id'] },
        ];
      };
      asp_school_prospects: {
        Row: {
          address: string;
          created_at: string;
          created_by: string | null;
          dismissal_time: string;
          id: string;
          lat: number | null;
          lng: number | null;
          name: string;
          school_id: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          address: string;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          dismissal_time: string;
          id?: string | undefined;
          lat?: number | null | undefined;
          lng?: number | null | undefined;
          name: string;
          school_id?: string | null | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          address?: string | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          dismissal_time?: string | undefined;
          id?: string | undefined;
          lat?: number | null | undefined;
          lng?: number | null | undefined;
          name?: string | undefined;
          school_id?: string | null | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_school_prospects_school_id_fkey'; columns: ['school_id']; isOneToOne: false; referencedRelation: 'asp_schools'; referencedColumns: ['id'] },
        ];
      };
      asp_school_year_schools: {
        Row: {
          confirmed_on: string | null;
          early_dismissal_time: string | null;
          no_days_off: boolean;
          school_id: string;
          school_year_id: string;
          service: 'automatic' | 'keep' | 'stop';
          standard_dismissal_time: string | null;
          updated_at: string;
          weekday_dismissal_times: Json;
        };
        Insert: {
          confirmed_on?: string | null | undefined;
          early_dismissal_time?: string | null | undefined;
          no_days_off?: boolean | undefined;
          school_id: string;
          school_year_id: string;
          service?: 'automatic' | 'keep' | 'stop' | undefined;
          standard_dismissal_time?: string | null | undefined;
          updated_at?: string | undefined;
          weekday_dismissal_times?: Json | undefined;
        };
        Update: {
          confirmed_on?: string | null | undefined;
          early_dismissal_time?: string | null | undefined;
          no_days_off?: boolean | undefined;
          school_id?: string | undefined;
          school_year_id?: string | undefined;
          service?: 'automatic' | 'keep' | 'stop' | undefined;
          standard_dismissal_time?: string | null | undefined;
          updated_at?: string | undefined;
          weekday_dismissal_times?: Json | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_school_year_schools_school_id_fkey'; columns: ['school_id']; isOneToOne: false; referencedRelation: 'asp_schools'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_school_year_schools_school_year_id_fkey'; columns: ['school_year_id']; isOneToOne: false; referencedRelation: 'asp_school_years'; referencedColumns: ['id'] },
        ];
      };
      asp_school_years: {
        Row: {
          base_week: string | null;
          class_start: string | null;
          dates_confirmed: boolean;
          ends_on: string;
          id: string;
          renewals_opened_on: string | null;
          reply_by: string | null;
          starts_on: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          base_week?: string | null | undefined;
          class_start?: string | null | undefined;
          dates_confirmed?: boolean | undefined;
          ends_on: string;
          id?: string | undefined;
          renewals_opened_on?: string | null | undefined;
          reply_by?: string | null | undefined;
          starts_on: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          base_week?: string | null | undefined;
          class_start?: string | null | undefined;
          dates_confirmed?: boolean | undefined;
          ends_on?: string | undefined;
          id?: string | undefined;
          renewals_opened_on?: string | null | undefined;
          reply_by?: string | null | undefined;
          starts_on?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
        ];
      };
      asp_schools: {
        Row: {
          address: string | null;
          created_at: string;
          created_by: string | null;
          early_dismissal_time: string | null;
          id: string;
          lat: number | null;
          lng: number | null;
          name: string;
          standard_dismissal_time: string | null;
          status: 'active' | 'inactive';
          updated_at: string;
          updated_by: string | null;
          weekday_dismissal_times: Json;
        };
        Insert: {
          address?: string | null | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          early_dismissal_time?: string | null | undefined;
          id?: string | undefined;
          lat?: number | null | undefined;
          lng?: number | null | undefined;
          name: string;
          standard_dismissal_time?: string | null | undefined;
          status?: 'active' | 'inactive' | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          weekday_dismissal_times?: Json | undefined;
        };
        Update: {
          address?: string | null | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          early_dismissal_time?: string | null | undefined;
          id?: string | undefined;
          lat?: number | null | undefined;
          lng?: number | null | undefined;
          name?: string | undefined;
          standard_dismissal_time?: string | null | undefined;
          status?: 'active' | 'inactive' | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          weekday_dismissal_times?: Json | undefined;
        };
        Relationships: [
        ];
      };
      asp_settings: {
        Row: {
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: Json;
        };
        Insert: {
          key: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          value: Json;
        };
        Update: {
          key?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          value?: Json | undefined;
        };
        Relationships: [
        ];
      };
      asp_staff: {
        Row: {
          capabilities: string[];
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          name: string;
          staff_member_id: string | null;
          standing_days: string[];
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          capabilities: string[];
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          id?: string | undefined;
          is_active?: boolean | undefined;
          name: string;
          staff_member_id?: string | null | undefined;
          standing_days?: string[] | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          capabilities?: string[] | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          id?: string | undefined;
          is_active?: boolean | undefined;
          name?: string | undefined;
          staff_member_id?: string | null | undefined;
          standing_days?: string[] | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_staff_staff_member_id_fkey'; columns: ['staff_member_id']; isOneToOne: false; referencedRelation: 'staff_members'; referencedColumns: ['id'] },
        ];
      };
      asp_staff_assignments: {
        Row: {
          created_at: string;
          created_by: string | null;
          date: string;
          id: string;
          role: 'driver' | 'helper';
          staff_id: string;
          updated_at: string;
          updated_by: string | null;
          vehicle_id: string;
        };
        Insert: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date: string;
          id?: string | undefined;
          role: 'driver' | 'helper';
          staff_id: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          vehicle_id: string;
        };
        Update: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date?: string | undefined;
          id?: string | undefined;
          role?: 'driver' | 'helper' | undefined;
          staff_id?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          vehicle_id?: string | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_staff_assignments_staff_id_fkey'; columns: ['staff_id']; isOneToOne: false; referencedRelation: 'asp_staff'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_staff_assignments_vehicle_id_fkey'; columns: ['vehicle_id']; isOneToOne: false; referencedRelation: 'asp_vehicles'; referencedColumns: ['id'] },
        ];
      };
      asp_staff_availability: {
        Row: {
          created_at: string;
          created_by: string | null;
          date: string;
          id: string;
          is_available: boolean;
          staff_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date: string;
          id?: string | undefined;
          is_available?: boolean | undefined;
          staff_id: string;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date?: string | undefined;
          id?: string | undefined;
          is_available?: boolean | undefined;
          staff_id?: string | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_staff_availability_staff_id_fkey'; columns: ['staff_id']; isOneToOne: false; referencedRelation: 'asp_staff'; referencedColumns: ['id'] },
        ];
      };
      asp_students: {
        Row: {
          comments_dropoff: string | null;
          comments_pickup: string | null;
          created_at: string;
          created_by: string | null;
          date_of_birth: string | null;
          dismissal_time: string | null;
          drop_off_only: boolean;
          early_dismissal_time: string | null;
          first_pickup_date: string | null;
          home_address: string | null;
          id: string;
          member_id: string | null;
          name: string;
          name_normalized: string | null;
          school_id: string;
          status: 'active' | 'pending' | 'former';
          updated_at: string;
          updated_by: string | null;
          uses_home_drop_off: boolean;
        };
        Insert: {
          comments_dropoff?: string | null | undefined;
          comments_pickup?: string | null | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date_of_birth?: string | null | undefined;
          dismissal_time?: string | null | undefined;
          drop_off_only?: boolean | undefined;
          early_dismissal_time?: string | null | undefined;
          first_pickup_date?: string | null | undefined;
          home_address?: string | null | undefined;
          id?: string | undefined;
          member_id?: string | null | undefined;
          name: string;
          name_normalized?: string | null | undefined;
          school_id: string;
          status?: 'active' | 'pending' | 'former' | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          uses_home_drop_off?: boolean | undefined;
        };
        Update: {
          comments_dropoff?: string | null | undefined;
          comments_pickup?: string | null | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date_of_birth?: string | null | undefined;
          dismissal_time?: string | null | undefined;
          drop_off_only?: boolean | undefined;
          early_dismissal_time?: string | null | undefined;
          first_pickup_date?: string | null | undefined;
          home_address?: string | null | undefined;
          id?: string | undefined;
          member_id?: string | null | undefined;
          name?: string | undefined;
          name_normalized?: string | null | undefined;
          school_id?: string | undefined;
          status?: 'active' | 'pending' | 'former' | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          uses_home_drop_off?: boolean | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_students_member_id_fkey'; columns: ['member_id']; isOneToOne: false; referencedRelation: 'members'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_students_school_id_fkey'; columns: ['school_id']; isOneToOne: false; referencedRelation: 'asp_schools'; referencedColumns: ['id'] },
        ];
      };
      asp_sync_events: {
        Row: {
          created_at: string;
          event_type: string;
          id: string;
          member_id: string | null;
          payload: Json | null;
          reviewed: boolean;
          reviewed_at: string | null;
          reviewed_by: string | null;
          source_system: string;
          student_id: string | null;
        };
        Insert: {
          created_at?: string | undefined;
          event_type: string;
          id?: string | undefined;
          member_id?: string | null | undefined;
          payload?: Json | null | undefined;
          reviewed?: boolean | undefined;
          reviewed_at?: string | null | undefined;
          reviewed_by?: string | null | undefined;
          source_system: string;
          student_id?: string | null | undefined;
        };
        Update: {
          created_at?: string | undefined;
          event_type?: string | undefined;
          id?: string | undefined;
          member_id?: string | null | undefined;
          payload?: Json | null | undefined;
          reviewed?: boolean | undefined;
          reviewed_at?: string | null | undefined;
          reviewed_by?: string | null | undefined;
          source_system?: string | undefined;
          student_id?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_sync_events_student_id_fkey'; columns: ['student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      asp_vehicles: {
        Row: {
          booster_seats: number;
          created_at: string;
          created_by: string | null;
          default_driver_id: string | null;
          default_helper_id: string | null;
          id: string;
          in_use_from: string | null;
          in_use_until: string | null;
          is_active: boolean;
          is_automatic: boolean;
          is_walking: boolean;
          kids_seats: number;
          license_plate: string | null;
          name: string;
          next_booster_seats: number | null;
          next_kids_seats: number | null;
          seats_change_on: string | null;
          sort_order: number;
          total_seats: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          booster_seats?: number | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          default_driver_id?: string | null | undefined;
          default_helper_id?: string | null | undefined;
          id?: string | undefined;
          in_use_from?: string | null | undefined;
          in_use_until?: string | null | undefined;
          is_active?: boolean | undefined;
          is_automatic?: boolean | undefined;
          is_walking?: boolean | undefined;
          kids_seats: number;
          license_plate?: string | null | undefined;
          name: string;
          next_booster_seats?: number | null | undefined;
          next_kids_seats?: number | null | undefined;
          seats_change_on?: string | null | undefined;
          sort_order?: number | undefined;
          total_seats: number;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Update: {
          booster_seats?: number | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          default_driver_id?: string | null | undefined;
          default_helper_id?: string | null | undefined;
          id?: string | undefined;
          in_use_from?: string | null | undefined;
          in_use_until?: string | null | undefined;
          is_active?: boolean | undefined;
          is_automatic?: boolean | undefined;
          is_walking?: boolean | undefined;
          kids_seats?: number | undefined;
          license_plate?: string | null | undefined;
          name?: string | undefined;
          next_booster_seats?: number | null | undefined;
          next_kids_seats?: number | null | undefined;
          seats_change_on?: string | null | undefined;
          sort_order?: number | undefined;
          total_seats?: number | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_vehicles_default_driver_id_fkey'; columns: ['default_driver_id']; isOneToOne: false; referencedRelation: 'asp_staff'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_vehicles_default_helper_id_fkey'; columns: ['default_helper_id']; isOneToOne: false; referencedRelation: 'asp_staff'; referencedColumns: ['id'] },
        ];
      };
      asp_waitlist: {
        Row: {
          carried_over: boolean;
          child_name: string;
          created_at: string;
          created_by: string | null;
          date_of_birth: string | null;
          id: string;
          intended_days: string[] | null;
          manual_position: number | null;
          notes: string | null;
          offered_days: string[] | null;
          offered_on: string | null;
          parent_email: string | null;
          parent_name: string | null;
          parent_phone: string | null;
          prospect_id: string | null;
          reply_by: string | null;
          request_id: string | null;
          school_id: string | null;
          school_name: string | null;
          school_year_id: string;
          start_on: string | null;
          status: 'waiting' | 'offered' | 'enrolled' | 'declined';
          student_id: string | null;
          updated_at: string;
          updated_by: string | null;
          waitlisted_on: string;
          wanted_days: string[] | null;
        };
        Insert: {
          carried_over?: boolean | undefined;
          child_name: string;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date_of_birth?: string | null | undefined;
          id?: string | undefined;
          intended_days?: string[] | null | undefined;
          manual_position?: number | null | undefined;
          notes?: string | null | undefined;
          offered_days?: string[] | null | undefined;
          offered_on?: string | null | undefined;
          parent_email?: string | null | undefined;
          parent_name?: string | null | undefined;
          parent_phone?: string | null | undefined;
          prospect_id?: string | null | undefined;
          reply_by?: string | null | undefined;
          request_id?: string | null | undefined;
          school_id?: string | null | undefined;
          school_name?: string | null | undefined;
          school_year_id: string;
          start_on?: string | null | undefined;
          status?: 'waiting' | 'offered' | 'enrolled' | 'declined' | undefined;
          student_id?: string | null | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          waitlisted_on?: string | undefined;
          wanted_days?: string[] | null | undefined;
        };
        Update: {
          carried_over?: boolean | undefined;
          child_name?: string | undefined;
          created_at?: string | undefined;
          created_by?: string | null | undefined;
          date_of_birth?: string | null | undefined;
          id?: string | undefined;
          intended_days?: string[] | null | undefined;
          manual_position?: number | null | undefined;
          notes?: string | null | undefined;
          offered_days?: string[] | null | undefined;
          offered_on?: string | null | undefined;
          parent_email?: string | null | undefined;
          parent_name?: string | null | undefined;
          parent_phone?: string | null | undefined;
          prospect_id?: string | null | undefined;
          reply_by?: string | null | undefined;
          request_id?: string | null | undefined;
          school_id?: string | null | undefined;
          school_name?: string | null | undefined;
          school_year_id?: string | undefined;
          start_on?: string | null | undefined;
          status?: 'waiting' | 'offered' | 'enrolled' | 'declined' | undefined;
          student_id?: string | null | undefined;
          updated_at?: string | undefined;
          updated_by?: string | null | undefined;
          waitlisted_on?: string | undefined;
          wanted_days?: string[] | null | undefined;
        };
        Relationships: [
          { foreignKeyName: 'asp_waitlist_prospect_id_fkey'; columns: ['prospect_id']; isOneToOne: false; referencedRelation: 'asp_school_prospects'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_waitlist_school_id_fkey'; columns: ['school_id']; isOneToOne: false; referencedRelation: 'asp_schools'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_waitlist_school_year_id_fkey'; columns: ['school_year_id']; isOneToOne: false; referencedRelation: 'asp_school_years'; referencedColumns: ['id'] },
          { foreignKeyName: 'asp_waitlist_student_id_fkey'; columns: ['student_id']; isOneToOne: false; referencedRelation: 'asp_students'; referencedColumns: ['id'] },
        ];
      };
      cancellations: {
        Row: {
          created_at: string | null;
          date: string | null;
          details_done_at: string | null;
          id: string;
          kind: 'left' | 'asp_ended' | 'regular_ended' | 'plan_change' | null;
          month: string | null;
          name: string;
          name_normalized: string | null;
          reason: string | null;
          received_on: string | null;
          source: string | null;
          undone_on: string | null;
          undone_reason: 'returned' | 'replaced' | null;
          year: number | null;
          zp_person_id: string | null;
        };
        Insert: {
          created_at?: string | null | undefined;
          date?: string | null | undefined;
          details_done_at?: string | null | undefined;
          id?: string | undefined;
          kind?: 'left' | 'asp_ended' | 'regular_ended' | 'plan_change' | null | undefined;
          month?: string | null | undefined;
          name: string;
          name_normalized?: string | null | undefined;
          reason?: string | null | undefined;
          received_on?: string | null | undefined;
          source?: string | null | undefined;
          undone_on?: string | null | undefined;
          undone_reason?: 'returned' | 'replaced' | null | undefined;
          year?: number | null | undefined;
          zp_person_id?: string | null | undefined;
        };
        Update: {
          created_at?: string | null | undefined;
          date?: string | null | undefined;
          details_done_at?: string | null | undefined;
          id?: string | undefined;
          kind?: 'left' | 'asp_ended' | 'regular_ended' | 'plan_change' | null | undefined;
          month?: string | null | undefined;
          name?: string | undefined;
          name_normalized?: string | null | undefined;
          reason?: string | null | undefined;
          received_on?: string | null | undefined;
          source?: string | null | undefined;
          undone_on?: string | null | undefined;
          undone_reason?: 'returned' | 'replaced' | null | undefined;
          year?: number | null | undefined;
          zp_person_id?: string | null | undefined;
        };
        Relationships: [
        ];
      };
      members: {
        Row: {
          birth_date: string | null;
          email: string | null;
          first_name: string | null;
          id: string;
          last_name: string | null;
          membership_type: string | null;
          name: string | null;
          name_normalized: string | null;
          phone: string | null;
          status: string | null;
          zp_person_id: string | null;
        };
        Insert: {
          birth_date?: string | null | undefined;
          email?: string | null | undefined;
          first_name?: string | null | undefined;
          id?: string | undefined;
          last_name?: string | null | undefined;
          membership_type?: string | null | undefined;
          name?: string | null | undefined;
          name_normalized?: string | null | undefined;
          phone?: string | null | undefined;
          status?: string | null | undefined;
          zp_person_id?: string | null | undefined;
        };
        Update: {
          birth_date?: string | null | undefined;
          email?: string | null | undefined;
          first_name?: string | null | undefined;
          id?: string | undefined;
          last_name?: string | null | undefined;
          membership_type?: string | null | undefined;
          name?: string | null | undefined;
          name_normalized?: string | null | undefined;
          phone?: string | null | undefined;
          status?: string | null | undefined;
          zp_person_id?: string | null | undefined;
        };
        Relationships: [
        ];
      };
      signups: {
        Row: {
          created_at: string | null;
          first_payment_date: string | null;
          id: string;
          membership: string | null;
          membership_date: string | null;
          month: string | null;
          name: string;
          notes: string | null;
          updated_at: string | null;
        };
        Insert: {
          created_at?: string | null | undefined;
          first_payment_date?: string | null | undefined;
          id?: string | undefined;
          membership?: string | null | undefined;
          membership_date?: string | null | undefined;
          month?: string | null | undefined;
          name: string;
          notes?: string | null | undefined;
          updated_at?: string | null | undefined;
        };
        Update: {
          created_at?: string | null | undefined;
          first_payment_date?: string | null | undefined;
          id?: string | undefined;
          membership?: string | null | undefined;
          membership_date?: string | null | undefined;
          month?: string | null | undefined;
          name?: string | undefined;
          notes?: string | null | undefined;
          updated_at?: string | null | undefined;
        };
        Relationships: [
        ];
      };
      staff_members: {
        Row: {
          full_name: string;
          id: string;
        };
        Insert: {
          full_name: string;
          id?: string | undefined;
        };
        Update: {
          full_name?: string | undefined;
          id?: string | undefined;
        };
        Relationships: [
        ];
      };
      user_profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          full_name: string;
          id: string;
          role: 'owner' | 'staff';
          updated_at: string;
        };
        Insert: {
          avatar_url?: string | null | undefined;
          created_at?: string | undefined;
          full_name: string;
          id: string;
          role?: 'owner' | 'staff' | undefined;
          updated_at?: string | undefined;
        };
        Update: {
          avatar_url?: string | null | undefined;
          created_at?: string | undefined;
          full_name?: string | undefined;
          id?: string | undefined;
          role?: 'owner' | 'staff' | undefined;
          updated_at?: string | undefined;
        };
        Relationships: [
        ];
      };
      zenplanner_people: {
        Row: {
          birth_date: string | null;
          last_event_at: string;
          left_at: string | null;
          name: string;
          person_id: string;
          returned_at: string | null;
          status: string;
          status_since: string;
        };
        Insert: {
          birth_date?: string | null | undefined;
          last_event_at?: string | undefined;
          left_at?: string | null | undefined;
          name: string;
          person_id: string;
          returned_at?: string | null | undefined;
          status: string;
          status_since?: string | undefined;
        };
        Update: {
          birth_date?: string | null | undefined;
          last_event_at?: string | undefined;
          left_at?: string | null | undefined;
          name?: string | undefined;
          person_id?: string | undefined;
          returned_at?: string | null | undefined;
          status?: string | undefined;
          status_since?: string | undefined;
        };
        Relationships: [
        ];
      };
    };
    Views: {
    };
    Functions: {
      asp_accept_place: { Args: { p_id: string | null; p_days: string[] | null; p_from: string | null; p_stamp: string | null; p_place?: number | null }; Returns: boolean };
      asp_accept_request: { Args: { p_waitlist_id: string | null; p_days: string[] | null; p_from?: string | null }; Returns: undefined };
      asp_add_child: { Args: { p_student: Json | null; p_enrollment: Json | null; p_guardians: Json | null }; Returns: string };
      asp_answer_renewal: { Args: { p_enrollment_id: string | null; p_answer: string | null; p_reason?: string | null }; Returns: undefined };
      asp_assign_route_school_group: { Args: { p_route_id: string | null; p_school_id: string | null }; Returns: number };
      asp_assign_route_student: { Args: { p_route_id: string | null; p_student_id: string | null; p_responsible_staff_id: string | null; p_seat_number?: number | null }; Returns: Database['public']['Tables']['asp_route_stops']['Row'] };
      asp_change_attendance: { Args: { p_student_id: string | null; p_date: string | null; p_status: string | null; p_dismissal_time: string | null; p_rows: Json | null }; Returns: undefined };
      asp_change_enrollment: { Args: { p_id: string | null; p_from: string | null; p_changes: Json | null }; Returns: string };
      asp_create_plan: { Args: { p_date: string | null; p_rows: Json | null; p_copy_last_week: boolean | null }; Returns: string };
      asp_create_route_lane: { Args: { p_plan_id: string | null }; Returns: Database['public']['Tables']['asp_routes']['Row'] };
      asp_delete_route_lane: { Args: { p_route_id: string | null; p_confirm_nonempty: boolean | null }; Returns: string };
      asp_delete_student: { Args: { p_student_id: string | null }; Returns: undefined };
      asp_enroll_from_waitlist: { Args: { p_waitlist_id: string | null; p_student: Json | null; p_enrollment: Json | null; p_guardians: Json | null; p_opened: Json | null }; Returns: string };
      asp_finalize_route_plan: { Args: { p_plan_id: string | null; p_acknowledged_warnings: string[] | null; p_overridden_blockers: string[] | null; p_override_reason: string | null }; Returns: Database['public']['Tables']['asp_route_plans']['Row'] };
      asp_gym_notices: { Args: Record<PropertyKey, never>; Returns: Json };
      asp_leave: { Args: { p_student_id: string | null; p_last_day: string | null; p_gym: string | null; p_next_year: boolean | null; p_reason?: string | null }; Returns: boolean };
      asp_mark_absent: { Args: { p_student_ids: string[] | null; p_start_date: string | null; p_end_date: string | null }; Returns: undefined };
      asp_move_on_waitlist: { Args: { p_id: string | null; p_from: number | null; p_to: number | null; p_seen: Json | null }; Returns: boolean };
      asp_move_route_stop: { Args: { p_stop_id: string | null; p_target_route_id: string | null; p_seat_number?: number | null }; Returns: Database['public']['Tables']['asp_route_stops']['Row'] };
      asp_offer_place: { Args: { p_id: string | null; p_days: string[] | null; p_reply_by: string | null; p_stamp: string | null; p_place?: number | null }; Returns: boolean };
      asp_persist_materialized_attendance_and_sync_plan: { Args: { p_date: string | null; p_rows: Json | null }; Returns: undefined };
      asp_refresh_statuses: { Args: Record<PropertyKey, never>; Returns: undefined };
      asp_remove_route_stop: { Args: { p_stop_id: string | null }; Returns: string };
      asp_remove_staff_assignment_for_vehicle_date_role: { Args: { p_date: string | null; p_vehicle_id: string | null; p_role: string | null }; Returns: string };
      asp_reopen_route_plan: { Args: { p_plan_id: string | null; p_reason: string | null }; Returns: Database['public']['Tables']['asp_route_plans']['Row'] };
      asp_reorder_route_stops: { Args: { p_route_id: string | null; p_stop_ids: string[] | null }; Returns: number };
      asp_replace_route_plan_snapshot: { Args: { p_plan_date: string | null; p_students: Json | null }; Returns: Database['public']['Tables']['asp_route_plans']['Row'] };
      asp_reposition_route_stop_seat: { Args: { p_stop_id: string | null; p_seat_number: number | null }; Returns: Database['public']['Tables']['asp_route_stops']['Row'] };
      asp_request_change: { Args: { p_enrollment_id: string | null; p_days: string[] | null; p_school_id: string | null; p_notes?: string | null; p_coming?: boolean | null }; Returns: string };
      asp_reset_setting: { Args: { p_key: string | null }; Returns: undefined };
      asp_save_attendance: { Args: { p_date: string | null; p_rows: Json | null }; Returns: undefined };
      asp_save_attendance_override_and_sync_plan: { Args: { p_student_id: string | null; p_date: string | null; p_status: string | null; p_effective_dismissal_time: string | null }; Returns: Database['public']['Tables']['asp_daily_attendance']['Row'] };
      asp_save_export: { Args: { p_route_id: string | null; p_fingerprint: string | null; p_filename: string | null; p_document: Json | null; p_override_reason: string | null; p_checked: Json | null }; Returns: Database['public']['Tables']['asp_route_exports']['Row'] };
      asp_save_settings: { Args: { p_values: Json | null }; Returns: undefined };
      asp_save_year: { Args: { p_id: string | null; p_values: Json | null }; Returns: undefined };
      asp_seats_stamp: { Args: { p_year_id: string | null }; Returns: string };
      asp_set_responsible: { Args: { p_stop_id: string | null; p_staff_id: string | null; p_whole_school: boolean | null }; Returns: undefined };
      asp_set_route_stop_responsible_staff: { Args: { p_stop_id: string | null; p_staff_id: string | null }; Returns: Database['public']['Tables']['asp_route_stops']['Row'] };
      asp_set_route_vehicle: { Args: { p_route_id: string | null; p_vehicle_id: string | null }; Returns: Database['public']['Tables']['asp_routes']['Row'] };
      asp_set_stop_order: { Args: { p_stop_id: string | null; p_order: string | null; p_whole_school: boolean | null }; Returns: undefined };
      asp_set_trip_label: { Args: { p_route_id: string | null; p_label: string | null }; Returns: undefined };
      asp_set_trip_notes: { Args: { p_route_id: string | null; p_notes: string | null }; Returns: undefined };
      asp_set_trip_staff: { Args: { p_route_id: string | null; p_role: string | null; p_staff_id: string | null }; Returns: undefined };
      asp_start_year: { Args: { p_year_id: string | null; p_reply_by?: string | null }; Returns: number };
      asp_take_map_call: { Args: { p_service: string | null }; Returns: boolean };
      asp_undo_start_year: { Args: { p_year_id: string | null }; Returns: undefined };
      asp_update_child: { Args: { p_student_id: string | null; p_year_id: string | null; p_student: Json | null; p_also_next?: boolean | null }; Returns: undefined };
      asp_upsert_staff_assignment_for_vehicle_date: { Args: { p_staff_id: string | null; p_date: string | null; p_vehicle_id: string | null; p_role: string | null }; Returns: Database['public']['Tables']['asp_staff_assignments']['Row'] };
      is_owner: { Args: Record<PropertyKey, never>; Returns: boolean };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};

type Tables = Database['public']['Tables'];
export type Row<T extends keyof Tables> = Tables[T]['Row'];
export type Insert<T extends keyof Tables> = Tables[T]['Insert'];
export type Update<T extends keyof Tables> = Tables[T]['Update'];
