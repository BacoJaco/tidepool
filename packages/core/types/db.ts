
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "avatars": {
                  Row: {
                    "default_theme": string,"id": string,"label": string
                  }
                  ComputedFields: never
                  Insert: {
                    "default_theme": string,"id": string,"label": string
                  }
                  Update: {
                    "default_theme"?: string,"id"?: string,"label"?: string
                  }
                  Relationships: [
                    
                  ]
                },"bucket_items": {
                  Row: {
                    "category": string,"client_id": string | null,"created_at": string,"created_by": string,"done": boolean,"done_at": string | null,"done_by": string | null,"due_at": string | null,"id": string,"note": string | null,"scrapbook_entry_id": string | null,"sort": number,"space_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string,"client_id"?: string | null,"created_at"?: string,"created_by"?: string,"done"?: boolean,"done_at"?: string | null,"done_by"?: string | null,"due_at"?: string | null,"id"?: string,"note"?: string | null,"scrapbook_entry_id"?: string | null,"sort"?: number,"space_id": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"client_id"?: string | null,"created_at"?: string,"created_by"?: string,"done"?: boolean,"done_at"?: string | null,"done_by"?: string | null,"due_at"?: string | null,"id"?: string,"note"?: string | null,"scrapbook_entry_id"?: string | null,"sort"?: number,"space_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bucket_items_scrapbook_entry_id_fkey"
      columns: ["scrapbook_entry_id"]
isOneToOne: false
      referencedRelation: "scrapbook_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bucket_items_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"daily_prompts": {
                  Row: {
                    "activity_at": string | null,"created_at": string,"day": string,"prompt_id": number,"space_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_at"?: string | null,"created_at"?: string,"day": string,"prompt_id": number,"space_id": string
                  }
                  Update: {
                    "activity_at"?: string | null,"created_at"?: string,"day"?: string,"prompt_id"?: number,"space_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_prompts_prompt_id_fkey"
      columns: ["prompt_id"]
isOneToOne: false
      referencedRelation: "prompts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "daily_prompts_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"kind": string,"space_id": string,"starts_at": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"kind"?: string,"space_id": string,"starts_at": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"kind"?: string,"space_id"?: string,"starts_at"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"pings": {
                  Row: {
                    "client_id": string | null,"created_at": string,"created_by": string,"id": string,"kind": string,"space_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"kind"?: string,"space_id": string
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"kind"?: string,"space_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pings_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"pokes": {
                  Row: {
                    "client_id": string | null,"created_at": string,"created_by": string,"id": string,"kind": string,"seen_at": string | null,"space_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"kind": string,"seen_at"?: string | null,"space_id": string
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"kind"?: string,"seen_at"?: string | null,"space_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pokes_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_id": string | null,"birthday": string | null,"city_label": string | null,"created_at": string,"display_name": string,"lat": number | null,"lon": number | null,"notify_prefs": NonNullable<Json>,"quiet_hours": NonNullable<Json>,"sleep_end": string | null,"sleep_start": string | null,"temp_unit": string,"theme": NonNullable<Json>,"timezone": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_id"?: string | null,"birthday"?: string | null,"city_label"?: string | null,"created_at"?: string,"display_name": string,"lat"?: number | null,"lon"?: number | null,"notify_prefs"?: NonNullable<Json>,"quiet_hours"?: NonNullable<Json>,"sleep_end"?: string | null,"sleep_start"?: string | null,"temp_unit"?: string,"theme"?: NonNullable<Json>,"timezone": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "avatar_id"?: string | null,"birthday"?: string | null,"city_label"?: string | null,"created_at"?: string,"display_name"?: string,"lat"?: number | null,"lon"?: number | null,"notify_prefs"?: NonNullable<Json>,"quiet_hours"?: NonNullable<Json>,"sleep_end"?: string | null,"sleep_start"?: string | null,"temp_unit"?: string,"theme"?: NonNullable<Json>,"timezone"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_avatar_id_fkey"
      columns: ["avatar_id"]
isOneToOne: false
      referencedRelation: "avatars"
      referencedColumns: ["id"]
    }
                  ]
                },"prompt_answers": {
                  Row: {
                    "body": string,"client_id": string | null,"created_at": string,"created_by": string,"day": string,"id": string,"space_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"client_id"?: string | null,"created_at"?: string,"created_by"?: string,"day": string,"id"?: string,"space_id": string
                  }
                  Update: {
                    "body"?: string,"client_id"?: string | null,"created_at"?: string,"created_by"?: string,"day"?: string,"id"?: string,"space_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "prompt_answers_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"prompts": {
                  Row: {
                    "active": boolean,"category": string,"id": number,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"category": string,"id"?: never,"text": string
                  }
                  Update: {
                    "active"?: boolean,"category"?: string,"id"?: never,"text"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"last_ok_at": string | null,"p256dh": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"last_ok_at"?: string | null,"p256dh": string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"last_ok_at"?: string | null,"p256dh"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"scrapbook_entries": {
                  Row: {
                    "client_id": string | null,"created_at": string,"created_by": string,"happened_on": string,"id": string,"note": string | null,"space_id": string,"tags": (string)[],"title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string,"happened_on": string,"id"?: string,"note"?: string | null,"space_id": string,"tags"?: (string)[],"title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string,"happened_on"?: string,"id"?: string,"note"?: string | null,"space_id"?: string,"tags"?: (string)[],"title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "scrapbook_entries_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"scrapbook_photos": {
                  Row: {
                    "created_at": string,"created_by": string,"entry_id": string,"height": number,"id": string,"sort": number,"space_id": string,"storage_path": string,"thumb_path": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"entry_id": string,"height": number,"id"?: string,"sort"?: number,"space_id": string,"storage_path": string,"thumb_path": string,"width": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"entry_id"?: string,"height"?: number,"id"?: string,"sort"?: number,"space_id"?: string,"storage_path"?: string,"thumb_path"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "scrapbook_photos_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "scrapbook_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scrapbook_photos_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"snapshots": {
                  Row: {
                    "client_id": string | null,"created_at": string,"created_by": string,"day": string,"height": number,"id": string,"space_id": string,"storage_path": string,"thumb_path": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string,"day": string,"height": number,"id"?: string,"space_id": string,"storage_path": string,"thumb_path": string,"width": number
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string,"day"?: string,"height"?: number,"id"?: string,"space_id"?: string,"storage_path"?: string,"thumb_path"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "snapshots_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"space_members": {
                  Row: {
                    "joined_at": string,"space_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "joined_at"?: string,"space_id": string,"user_id": string
                  }
                  Update: {
                    "joined_at"?: string,"space_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "space_members_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"spaces": {
                  Row: {
                    "created_at": string,"home_timezone": string,"id": string,"invite_code": string | null,"invite_expires_at": string | null,"max_members": number,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"home_timezone"?: string,"id"?: string,"invite_code"?: string | null,"invite_expires_at"?: string | null,"max_members"?: number,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"home_timezone"?: string,"id"?: string,"invite_code"?: string | null,"invite_expires_at"?: string | null,"max_members"?: number,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "create_space":
{ Args: { "tz"?: string }; Returns: {
              "invite_code": string,"invite_expires_at": string,"space_id": string
            }[]
                           },
"get_or_create_today":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_storage_usage":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"join_space":
{ Args: { "code": string }; Returns: string
                           },
"leave_space":
{ Args: { "keep_shared"?: boolean }; Returns: undefined
                           },
"rotate_invite":
{ Args: Record<PropertyKey, never>; Returns: {
              "invite_code": string,"invite_expires_at": string
            }[]
                           },
"save_push_subscription":
{ Args: { "sub_auth": string,"sub_endpoint": string,"sub_p256dh": string,"sub_user_agent"?: string }; Returns: undefined
                           },
"set_home_timezone":
{ Args: { "tz": string }; Returns: undefined
                           },
"take_storage_deletions":
{ Args: { "max_rows"?: number }; Returns: {
              "bucket_id": string,"name": string
            }[]
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
