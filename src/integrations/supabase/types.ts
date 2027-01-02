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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      artist_assets: {
        Row: {
          artist_id: string
          asset_type: Database["public"]["Enums"]["artist_asset_type"]
          created_at: string
          description: string | null
          file_url: string
          id: string
          is_primary_reference: boolean
          metadata_json: NonNullable<Json>
          tags: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          asset_type: Database["public"]["Enums"]["artist_asset_type"]
          created_at?: string
          description?: string | null
          file_url: string
          id?: string
          is_primary_reference?: boolean
          metadata_json?: NonNullable<Json>
          tags?: string[]
          user_id: string
        }
        Update: {
          artist_id?: string
          asset_type?: Database["public"]["Enums"]["artist_asset_type"]
          created_at?: string
          description?: string | null
          file_url?: string
          id?: string
          is_primary_reference?: boolean
          metadata_json?: NonNullable<Json>
          tags?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "artist_assets_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
        ]
      }
      artist_looks: {
        Row: {
          artist_id: string
          composition_recipe_json: NonNullable<Json>
          cost_cents: number
          created_at: string
          description: string | null
          error_message: string | null
          generated_image_url: string | null
          generated_storage_path: string | null
          id: string
          iterations: number
          name: string
          notes: string | null
          parent_look_id: string | null
          pipeline_used: string | null
          status: string
          thumbnail_url: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          composition_recipe_json?: NonNullable<Json>
          cost_cents?: number
          created_at?: string
          description?: string | null
          error_message?: string | null
          generated_image_url?: string | null
          generated_storage_path?: string | null
          id?: string
          iterations?: number
          name: string
          notes?: string | null
          parent_look_id?: string | null
          pipeline_used?: string | null
          status?: string
          thumbnail_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          artist_id?: string
          composition_recipe_json?: NonNullable<Json>
          cost_cents?: number
          created_at?: string
          description?: string | null
          error_message?: string | null
          generated_image_url?: string | null
          generated_storage_path?: string | null
          id?: string
          iterations?: number
          name?: string
          notes?: string | null
          parent_look_id?: string | null
          pipeline_used?: string | null
          status?: string
          thumbnail_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "artist_looks_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artist_looks_parent_look_id_fkey"
            columns: ["parent_look_id"]
            isOneToOne: false
            referencedRelation: "artist_looks"
            referencedColumns: ["id"]
          },
        ]
      }
      artists: {
        Row: {
          bio: string | null
          camera_rules: string | null
          continuity_rules: string | null
          created_at: string
          forbidden_inaccuracies: string | null
          id: string
          identity_profile_json: NonNullable<Json>
          name: string
          notes: string | null
          preferred_lighting: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          camera_rules?: string | null
          continuity_rules?: string | null
          created_at?: string
          forbidden_inaccuracies?: string | null
          id?: string
          identity_profile_json?: NonNullable<Json>
          name: string
          notes?: string | null
          preferred_lighting?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bio?: string | null
          camera_rules?: string | null
          continuity_rules?: string | null
          created_at?: string
          forbidden_inaccuracies?: string | null
          id?: string
          identity_profile_json?: NonNullable<Json>
          name?: string
          notes?: string | null
          preferred_lighting?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      asset_licenses: {
        Row: {
          created_at: string
          granted_at: string | null
          id: string
          license_type: string
          metadata_json: NonNullable<Json>
          name: string
          source: string
          terms: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_at?: string | null
          id?: string
          license_type: string
          metadata_json?: NonNullable<Json>
          name: string
          source: string
          terms?: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_at?: string | null
          id?: string
          license_type?: string
          metadata_json?: NonNullable<Json>
          name?: string
          source?: string
          terms?: string
          user_id?: string
        }
        Relationships: []
      }
      avt_brand_runs: {
        Row: {
          archive_id: string | null
          brief: NonNullable<Json>
          expected_files: NonNullable<Json>
          id: string
          project_id: string
          recorded_at: string
          run_key: string
        }
        ComputedFields: never
        Insert: {
          archive_id?: string | null
          brief: NonNullable<Json>
          expected_files: NonNullable<Json>
          id?: string
          project_id: string
          recorded_at?: string
          run_key: string
        }
        Update: {
          archive_id?: string | null
          brief?: NonNullable<Json>
          expected_files?: NonNullable<Json>
          id?: string
          project_id?: string
          recorded_at?: string
          run_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "avt_brand_runs_archive_id_fkey"
            columns: ["archive_id"]
            isOneToOne: false
            referencedRelation: "avt_production_archives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avt_brand_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      avt_production_archives: {
        Row: {
          archive_bytes: string
          filename: string
          id: string
          manifest: NonNullable<Json>
          project_id: string
          provider_credits: number | null
          provider_job_id: string | null
          sha256: string
          size_bytes: number
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          archive_bytes: string
          filename: string
          id?: string
          manifest: NonNullable<Json>
          project_id: string
          provider_credits?: number | null
          provider_job_id?: string | null
          sha256: string
          size_bytes: number
          verified_at?: string
        }
        Update: {
          archive_bytes?: string
          filename?: string
          id?: string
          manifest?: NonNullable<Json>
          project_id?: string
          provider_credits?: number | null
          provider_job_id?: string | null
          sha256?: string
          size_bytes?: number
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "avt_production_archives_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_credential_mints: {
        Row: {
          at: string
          credential_id: string | null
          id: string
          ip_hash: string | null
          outcome: string
          owner_user_id: string | null
          reason: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          credential_id?: string | null
          id?: string
          ip_hash?: string | null
          outcome: string
          owner_user_id?: string | null
          reason?: string | null
          user_agent?: string | null
        }
        Update: {
          at?: string
          credential_id?: string | null
          id?: string
          ip_hash?: string | null
          outcome?: string
          owner_user_id?: string | null
          reason?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "batch_credential_mints_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "batch_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_credential_sessions: {
        Row: {
          access_token: string
          credential_id: string
          expires_at: string
          minted_at: string
          owner_user_id: string
          refresh_count: number
          refresh_token: string
          refreshed_at: string | null
          reuse_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          credential_id: string
          expires_at: string
          minted_at?: string
          owner_user_id: string
          refresh_count?: number
          refresh_token: string
          refreshed_at?: string | null
          reuse_count?: number
          updated_at?: string
        }
        Update: {
          access_token?: string
          credential_id?: string
          expires_at?: string
          minted_at?: string
          owner_user_id?: string
          refresh_count?: number
          refresh_token?: string
          refreshed_at?: string | null
          reuse_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_credential_sessions_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: true
            referencedRelation: "batch_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_credentials: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          label: string
          last_used_at: string | null
          note: string | null
          owner_user_id: string
          revoked_at: string | null
          scope: string | null
          secret_sha256: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          label: string
          last_used_at?: string | null
          note?: string | null
          owner_user_id: string
          revoked_at?: string | null
          scope?: string | null
          secret_sha256: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          label?: string
          last_used_at?: string | null
          note?: string | null
          owner_user_id?: string
          revoked_at?: string | null
          scope?: string | null
          secret_sha256?: string
        }
        Relationships: []
      }
      built_sets: {
        Row: {
          blend_path: string | null
          built_revision: number | null
          created_at: string
          default_blender_worker: string | null
          error: string | null
          id: string
          last_job_id: string | null
          light_match: Json | null
          name: string
          plan: NonNullable<Json>
          plan_revision: number
          project_id: string
          report: Json | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blend_path?: string | null
          built_revision?: number | null
          created_at?: string
          default_blender_worker?: string | null
          error?: string | null
          id?: string
          last_job_id?: string | null
          light_match?: Json | null
          name: string
          plan: NonNullable<Json>
          plan_revision?: number
          project_id: string
          report?: Json | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          blend_path?: string | null
          built_revision?: number | null
          created_at?: string
          default_blender_worker?: string | null
          error?: string | null
          id?: string
          last_job_id?: string | null
          light_match?: Json | null
          name?: string
          plan?: NonNullable<Json>
          plan_revision?: number
          project_id?: string
          report?: Json | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "built_sets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      character_features: {
        Row: {
          artist_id: string
          dimensions_description: string | null
          feature_type: string
          file_url: string | null
          id: string
          is_locked: boolean
          is_primary: boolean
          label: string
          metadata_json: NonNullable<Json>
          reference_images: Json | null
          reinforce_on_drift: boolean
          source_url: string | null
          storage_path: string | null
          tags: string[]
          uploaded_at: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          dimensions_description?: string | null
          feature_type: string
          file_url?: string | null
          id?: string
          is_locked?: boolean
          is_primary?: boolean
          label: string
          metadata_json?: NonNullable<Json>
          reference_images?: Json | null
          reinforce_on_drift?: boolean
          source_url?: string | null
          storage_path?: string | null
          tags?: string[]
          uploaded_at?: string
        }
        Update: {
          artist_id?: string
          dimensions_description?: string | null
          feature_type?: string
          file_url?: string | null
          id?: string
          is_locked?: boolean
          is_primary?: boolean
          label?: string
          metadata_json?: NonNullable<Json>
          reference_images?: Json | null
          reinforce_on_drift?: boolean
          source_url?: string | null
          storage_path?: string | null
          tags?: string[]
          uploaded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "character_features_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
        ]
      }
      clip_reviews: {
        Row: {
          asset_id: string
          camera_score: number | null
          created_at: string
          drift_flags: NonNullable<Json>
          face_consistency_score: number | null
          final_usefulness: boolean | null
          id: string
          lighting_score: number | null
          lipsync_score: number | null
          notes: string | null
          realism_score: number | null
          user_id: string
          wardrobe_score: number | null
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          camera_score?: number | null
          created_at?: string
          drift_flags?: NonNullable<Json>
          face_consistency_score?: number | null
          final_usefulness?: boolean | null
          id?: string
          lighting_score?: number | null
          lipsync_score?: number | null
          notes?: string | null
          realism_score?: number | null
          user_id: string
          wardrobe_score?: number | null
        }
        Update: {
          asset_id?: string
          camera_score?: number | null
          created_at?: string
          drift_flags?: NonNullable<Json>
          face_consistency_score?: number | null
          final_usefulness?: boolean | null
          id?: string
          lighting_score?: number | null
          lipsync_score?: number | null
          notes?: string | null
          realism_score?: number | null
          user_id?: string
          wardrobe_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "clip_reviews_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "clip_reviews_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_products: {
        Row: {
          collection_id: string
          created_at: string
          id: string
          product_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          collection_id: string
          created_at?: string
          id?: string
          product_id: string
          sort_order?: number
        }
        Update: {
          collection_id?: string
          created_at?: string
          id?: string
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "collection_products_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      collections: {
        Row: {
          created_at: string
          id: string
          metadata_json: NonNullable<Json>
          name: string
          season: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          metadata_json?: NonNullable<Json>
          name: string
          season?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          metadata_json?: NonNullable<Json>
          name?: string
          season?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      continuity_entities: {
        Row: {
          approved_asset_id: string | null
          archived: boolean
          artist_id: string | null
          cast_role: string | null
          constraints: string
          created_at: string
          description: string
          garment_feature_ids: string[] | null
          id: string
          identity_mode: string | null
          key: string
          kind: string
          name: string
          project_id: string
          reference_asset_ids: string[]
          updated_at: string
          user_id: string
          variation_id: string | null
          version: number | null
        }
        ComputedFields: never
        Insert: {
          approved_asset_id?: string | null
          archived?: boolean
          artist_id?: string | null
          cast_role?: string | null
          constraints?: string
          created_at?: string
          description?: string
          garment_feature_ids?: string[] | null
          id?: string
          identity_mode?: string | null
          key: string
          kind: string
          name: string
          project_id: string
          reference_asset_ids?: string[]
          updated_at?: string
          user_id?: string
          variation_id?: string | null
          version?: number | null
        }
        Update: {
          approved_asset_id?: string | null
          archived?: boolean
          artist_id?: string | null
          cast_role?: string | null
          constraints?: string
          created_at?: string
          description?: string
          garment_feature_ids?: string[] | null
          id?: string
          identity_mode?: string | null
          key?: string
          kind?: string
          name?: string
          project_id?: string
          reference_asset_ids?: string[]
          updated_at?: string
          user_id?: string
          variation_id?: string | null
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "continuity_entities_approved_asset_id_fkey"
            columns: ["approved_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "continuity_entities_approved_asset_id_fkey"
            columns: ["approved_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "continuity_entities_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "continuity_entities_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "continuity_entities_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      edit_clips: {
        Row: {
          asset_id: string | null
          asset_version: number | null
          comment: string
          created_at: string
          enabled: boolean
          file_name: string | null
          grade: NonNullable<Json>
          id: string
          item_order: number
          label_color: string | null
          layer_stack: NonNullable<Json>
          locked: boolean
          media_duration_seconds: number | null
          mouth: string | null
          name: string
          placeholder: boolean
          preflight_id: string | null
          sequence_id: string
          shot_id: string | null
          shot_key: string | null
          shot_spec_hash: string | null
          shot_spec_id: string | null
          song_zero_offset_seconds: number | null
          source_in_seconds: number
          source_out_seconds: number
          spec_preflight_missing: boolean
          speed: number
          time_remap_allowed: boolean
          timeline_in_frame: number | null
          timeline_in_seconds: number
          timeline_out_frame: number | null
          timeline_out_seconds: number
          track: string
          transition: string
          transition_seconds: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          asset_version?: number | null
          comment?: string
          created_at?: string
          enabled?: boolean
          file_name?: string | null
          grade?: NonNullable<Json>
          id?: string
          item_order?: number
          label_color?: string | null
          layer_stack?: NonNullable<Json>
          locked?: boolean
          media_duration_seconds?: number | null
          mouth?: string | null
          name: string
          placeholder?: boolean
          preflight_id?: string | null
          sequence_id: string
          shot_id?: string | null
          shot_key?: string | null
          shot_spec_hash?: string | null
          shot_spec_id?: string | null
          song_zero_offset_seconds?: number | null
          source_in_seconds: number
          source_out_seconds: number
          spec_preflight_missing?: boolean
          speed?: number
          time_remap_allowed?: boolean
          timeline_in_frame?: number | null
          timeline_in_seconds: number
          timeline_out_frame?: number | null
          timeline_out_seconds: number
          track: string
          transition?: string
          transition_seconds?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          asset_id?: string | null
          asset_version?: number | null
          comment?: string
          created_at?: string
          enabled?: boolean
          file_name?: string | null
          grade?: NonNullable<Json>
          id?: string
          item_order?: number
          label_color?: string | null
          layer_stack?: NonNullable<Json>
          locked?: boolean
          media_duration_seconds?: number | null
          mouth?: string | null
          name?: string
          placeholder?: boolean
          preflight_id?: string | null
          sequence_id?: string
          shot_id?: string | null
          shot_key?: string | null
          shot_spec_hash?: string | null
          shot_spec_id?: string | null
          song_zero_offset_seconds?: number | null
          source_in_seconds?: number
          source_out_seconds?: number
          spec_preflight_missing?: boolean
          speed?: number
          time_remap_allowed?: boolean
          timeline_in_frame?: number | null
          timeline_in_seconds?: number
          timeline_out_frame?: number | null
          timeline_out_seconds?: number
          track?: string
          transition?: string
          transition_seconds?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "edit_clips_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "edit_clips_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_clips_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "edit_sequences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_clips_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
        ]
      }
      edit_markers: {
        Row: {
          clip_id: string | null
          comment: string
          created_at: string
          id: string
          kind: string
          name: string
          sequence_id: string
          time_in_seconds: number
          time_out_seconds: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          clip_id?: string | null
          comment?: string
          created_at?: string
          id?: string
          kind: string
          name?: string
          sequence_id: string
          time_in_seconds: number
          time_out_seconds?: number | null
          user_id?: string
        }
        Update: {
          clip_id?: string | null
          comment?: string
          created_at?: string
          id?: string
          kind?: string
          name?: string
          sequence_id?: string
          time_in_seconds?: number
          time_out_seconds?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "edit_markers_clip_id_fkey"
            columns: ["clip_id"]
            isOneToOne: false
            referencedRelation: "edit_clips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_markers_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "edit_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      edit_render_workers: {
        Row: {
          cache_bytes: number
          cache_cap_bytes: number
          cache_report: NonNullable<Json>
          cache_reported_at: string | null
          capability_manifest: NonNullable<Json>
          created_at: string
          id: string
          label: string
          last_seen_at: string | null
          os_name: string | null
          owner_user_id: string | null
          revoked_at: string | null
          secret_hash: string
          tool_versions: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_bytes?: number
          cache_cap_bytes?: number
          cache_report?: NonNullable<Json>
          cache_reported_at?: string | null
          capability_manifest?: NonNullable<Json>
          created_at?: string
          id?: string
          label: string
          last_seen_at?: string | null
          os_name?: string | null
          owner_user_id?: string | null
          revoked_at?: string | null
          secret_hash: string
          tool_versions?: NonNullable<Json>
        }
        Update: {
          cache_bytes?: number
          cache_cap_bytes?: number
          cache_report?: NonNullable<Json>
          cache_reported_at?: string | null
          capability_manifest?: NonNullable<Json>
          created_at?: string
          id?: string
          label?: string
          last_seen_at?: string | null
          os_name?: string | null
          owner_user_id?: string | null
          revoked_at?: string | null
          secret_hash?: string
          tool_versions?: NonNullable<Json>
        }
        Relationships: []
      }
      edit_renders: {
        Row: {
          assigned_worker: string | null
          attempts: number
          claimed_at: string | null
          cost_usd: number
          created_at: string
          duration_seconds: number | null
          effect_preset_id: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          input_asset_ids: string[]
          job_kind: string
          kind: string
          last_worker_id: string | null
          log_asset_id: string | null
          log_text: string
          output_asset_id: string | null
          output_asset_ids: string[]
          output_bucket: string | null
          output_path: string | null
          plan: NonNullable<Json>
          progress: number
          project_id: string | null
          sequence_id: string | null
          settings: NonNullable<Json>
          skill_version_id: string | null
          started_at: string | null
          status: string
          target_worker_id: string | null
          updated_at: string
          user_id: string
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_worker?: string | null
          attempts?: number
          claimed_at?: string | null
          cost_usd?: number
          created_at?: string
          duration_seconds?: number | null
          effect_preset_id?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          input_asset_ids?: string[]
          job_kind?: string
          kind: string
          last_worker_id?: string | null
          log_asset_id?: string | null
          log_text?: string
          output_asset_id?: string | null
          output_asset_ids?: string[]
          output_bucket?: string | null
          output_path?: string | null
          plan: NonNullable<Json>
          progress?: number
          project_id?: string | null
          sequence_id?: string | null
          settings?: NonNullable<Json>
          skill_version_id?: string | null
          started_at?: string | null
          status?: string
          target_worker_id?: string | null
          updated_at?: string
          user_id: string
          worker_id?: string | null
        }
        Update: {
          assigned_worker?: string | null
          attempts?: number
          claimed_at?: string | null
          cost_usd?: number
          created_at?: string
          duration_seconds?: number | null
          effect_preset_id?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          input_asset_ids?: string[]
          job_kind?: string
          kind?: string
          last_worker_id?: string | null
          log_asset_id?: string | null
          log_text?: string
          output_asset_id?: string | null
          output_asset_ids?: string[]
          output_bucket?: string | null
          output_path?: string | null
          plan?: NonNullable<Json>
          progress?: number
          project_id?: string | null
          sequence_id?: string | null
          settings?: NonNullable<Json>
          skill_version_id?: string | null
          started_at?: string | null
          status?: string
          target_worker_id?: string | null
          updated_at?: string
          user_id?: string
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "edit_renders_effect_preset_id_fkey"
            columns: ["effect_preset_id"]
            isOneToOne: false
            referencedRelation: "effect_presets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_renders_log_asset_id_fkey"
            columns: ["log_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "edit_renders_log_asset_id_fkey"
            columns: ["log_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_renders_output_asset_id_fkey"
            columns: ["output_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "edit_renders_output_asset_id_fkey"
            columns: ["output_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_renders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_renders_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "edit_sequences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_renders_skill_version_id_fkey"
            columns: ["skill_version_id"]
            isOneToOne: false
            referencedRelation: "production_skill_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      edit_sequence_versions: {
        Row: {
          created_at: string
          id: string
          sequence_id: string
          snapshot: NonNullable<Json>
          summary: string
          user_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          sequence_id: string
          snapshot: NonNullable<Json>
          summary?: string
          user_id: string
          version_number: number
        }
        Update: {
          created_at?: string
          id?: string
          sequence_id?: string
          snapshot?: NonNullable<Json>
          summary?: string
          user_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "edit_sequence_versions_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "edit_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      edit_sequences: {
        Row: {
          created_at: string
          fps: number
          height: number
          id: string
          locked: boolean
          name: string
          notes: string
          parent_sequence_id: string | null
          project_id: string
          song_asset_id: string | null
          song_duration_seconds: number
          song_file: string
          song_name: string
          song_offset_seconds: number
          updated_at: string
          user_id: string
          variation_id: string | null
          version_number: number
          width: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fps?: number
          height?: number
          id?: string
          locked?: boolean
          name: string
          notes?: string
          parent_sequence_id?: string | null
          project_id: string
          song_asset_id?: string | null
          song_duration_seconds?: number
          song_file?: string
          song_name?: string
          song_offset_seconds?: number
          updated_at?: string
          user_id: string
          variation_id?: string | null
          version_number?: number
          width?: number
        }
        Update: {
          created_at?: string
          fps?: number
          height?: number
          id?: string
          locked?: boolean
          name?: string
          notes?: string
          parent_sequence_id?: string | null
          project_id?: string
          song_asset_id?: string | null
          song_duration_seconds?: number
          song_file?: string
          song_name?: string
          song_offset_seconds?: number
          updated_at?: string
          user_id?: string
          variation_id?: string | null
          version_number?: number
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "edit_sequences_parent_sequence_id_fkey"
            columns: ["parent_sequence_id"]
            isOneToOne: false
            referencedRelation: "edit_sequences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_sequences_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_sequences_song_asset_id_fkey"
            columns: ["song_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "edit_sequences_song_asset_id_fkey"
            columns: ["song_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edit_sequences_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      effect_catalog: {
        Row: {
          code_ref: string
          created_at: string
          family: string
          name: string
          params_schema: NonNullable<Json>
          slug: string
        }
        ComputedFields: never
        Insert: {
          code_ref: string
          created_at?: string
          family: string
          name: string
          params_schema: NonNullable<Json>
          slug: string
        }
        Update: {
          code_ref?: string
          created_at?: string
          family?: string
          name?: string
          params_schema?: NonNullable<Json>
          slug?: string
        }
        Relationships: []
      }
      effect_presets: {
        Row: {
          changelog: string
          code_ref: string
          created_at: string
          id: string
          is_current: boolean
          name: string
          params_defaults: NonNullable<Json>
          params_schema: NonNullable<Json>
          parent_id: string | null
          preview_asset_id: string | null
          skill_version_id: string
          slug: string
          status: string
          updated_at: string
          user_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          changelog?: string
          code_ref: string
          created_at?: string
          id?: string
          is_current?: boolean
          name: string
          params_defaults?: NonNullable<Json>
          params_schema: NonNullable<Json>
          parent_id?: string | null
          preview_asset_id?: string | null
          skill_version_id: string
          slug: string
          status?: string
          updated_at?: string
          user_id: string
          version_number: number
        }
        Update: {
          changelog?: string
          code_ref?: string
          created_at?: string
          id?: string
          is_current?: boolean
          name?: string
          params_defaults?: NonNullable<Json>
          params_schema?: NonNullable<Json>
          parent_id?: string | null
          preview_asset_id?: string | null
          skill_version_id?: string
          slug?: string
          status?: string
          updated_at?: string
          user_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "effect_presets_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "effect_presets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effect_presets_preview_asset_id_fkey"
            columns: ["preview_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "effect_presets_preview_asset_id_fkey"
            columns: ["preview_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effect_presets_skill_version_id_fkey"
            columns: ["skill_version_id"]
            isOneToOne: false
            referencedRelation: "production_skill_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      export_packages: {
        Row: {
          created_at: string
          error_text: string | null
          export_type: Database["public"]["Enums"]["export_type"]
          file_url: string | null
          id: string
          manifest_id: string | null
          manifest_json: NonNullable<Json>
          project_id: string
          status: Database["public"]["Enums"]["export_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_text?: string | null
          export_type: Database["public"]["Enums"]["export_type"]
          file_url?: string | null
          id?: string
          manifest_id?: string | null
          manifest_json?: NonNullable<Json>
          project_id: string
          status?: Database["public"]["Enums"]["export_status"]
          user_id: string
        }
        Update: {
          created_at?: string
          error_text?: string | null
          export_type?: Database["public"]["Enums"]["export_type"]
          file_url?: string | null
          id?: string
          manifest_id?: string | null
          manifest_json?: NonNullable<Json>
          project_id?: string
          status?: Database["public"]["Enums"]["export_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "export_packages_manifest_id_fkey"
            columns: ["manifest_id"]
            isOneToOne: false
            referencedRelation: "timeline_manifests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "export_packages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_feasibility: {
        Row: {
          alternative_suggestion: string | null
          computed_at: string
          continuity_probability: number | null
          drift_probability: number | null
          estimated_retry_count: number | null
          id: string
          lipsync_probability: number | null
          realism_probability: number | null
          recommended_workflow: string | null
          storyboard_node_id: string
        }
        ComputedFields: never
        Insert: {
          alternative_suggestion?: string | null
          computed_at?: string
          continuity_probability?: number | null
          drift_probability?: number | null
          estimated_retry_count?: number | null
          id?: string
          lipsync_probability?: number | null
          realism_probability?: number | null
          recommended_workflow?: string | null
          storyboard_node_id: string
        }
        Update: {
          alternative_suggestion?: string | null
          computed_at?: string
          continuity_probability?: number | null
          drift_probability?: number | null
          estimated_retry_count?: number | null
          id?: string
          lipsync_probability?: number | null
          realism_probability?: number | null
          recommended_workflow?: string | null
          storyboard_node_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "generation_feasibility_storyboard_node_id_fkey"
            columns: ["storyboard_node_id"]
            isOneToOne: false
            referencedRelation: "storyboard_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_model_choices: {
        Row: {
          backup_model: string | null
          confirmed_by: string
          created_at: string
          cut_key: string | null
          cut_version: string | null
          fendi_words: string | null
          id: string
          instructed_at: string | null
          job_kind: string | null
          model: string | null
          project_id: string
          section: string | null
          shot_id: string | null
          status: string
          superseded_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          backup_model?: string | null
          confirmed_by: string
          created_at?: string
          cut_key?: string | null
          cut_version?: string | null
          fendi_words?: string | null
          id?: string
          instructed_at?: string | null
          job_kind?: string | null
          model?: string | null
          project_id: string
          section?: string | null
          shot_id?: string | null
          status?: string
          superseded_at?: string | null
          user_id: string
        }
        Update: {
          backup_model?: string | null
          confirmed_by?: string
          created_at?: string
          cut_key?: string | null
          cut_version?: string | null
          fendi_words?: string | null
          id?: string
          instructed_at?: string | null
          job_kind?: string | null
          model?: string | null
          project_id?: string
          section?: string | null
          shot_id?: string | null
          status?: string
          superseded_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      identity_consolidation_backup_20260806: {
        Row: {
          moved_at: string | null
          new_user_id: string | null
          old_user_id: string | null
          row_id: string | null
          tbl: string | null
        }
        ComputedFields: never
        Insert: {
          moved_at?: string | null
          new_user_id?: string | null
          old_user_id?: string | null
          row_id?: string | null
          tbl?: string | null
        }
        Update: {
          moved_at?: string | null
          new_user_id?: string | null
          old_user_id?: string | null
          row_id?: string | null
          tbl?: string | null
        }
        Relationships: []
      }
      job_runner_config: {
        Row: {
          created_at: string
          cron_key: string
          function_url: string
          id: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cron_key: string
          function_url: string
          id?: boolean
        }
        Update: {
          created_at?: string
          cron_key?: string
          function_url?: string
          id?: boolean
        }
        Relationships: []
      }
      location_library: {
        Row: {
          category: string | null
          file_url: string
          id: string
          name: string
          notes: string | null
          reference_images: Json | null
          source_url: string | null
          storage_path: string | null
          tags: string[]
          uploaded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          file_url: string
          id?: string
          name: string
          notes?: string | null
          reference_images?: Json | null
          source_url?: string | null
          storage_path?: string | null
          tags?: string[]
          uploaded_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          file_url?: string
          id?: string
          name?: string
          notes?: string | null
          reference_images?: Json | null
          source_url?: string | null
          storage_path?: string | null
          tags?: string[]
          uploaded_at?: string
          user_id?: string
        }
        Relationships: []
      }
      lyric_lines: {
        Row: {
          block: number | null
          confidence: number
          created_at: string
          end_seconds: number
          id: string
          line_index: number
          project_id: string
          section: string
          source: string
          start_seconds: number
          text: string
          updated_at: string
          user_id: string
          words_json: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          block?: number | null
          confidence?: number
          created_at?: string
          end_seconds: number
          id?: string
          line_index: number
          project_id: string
          section?: string
          source?: string
          start_seconds: number
          text: string
          updated_at?: string
          user_id: string
          words_json?: NonNullable<Json>
        }
        Update: {
          block?: number | null
          confidence?: number
          created_at?: string
          end_seconds?: number
          id?: string
          line_index?: number
          project_id?: string
          section?: string
          source?: string
          start_seconds?: number
          text?: string
          updated_at?: string
          user_id?: string
          words_json?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "lyric_lines_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_pairing_codes: {
        Row: {
          code_sha256: string
          created_at: string
          created_by_credential_id: string | null
          credential_id: string | null
          expires_at: string
          id: string
          owner_user_id: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          code_sha256: string
          created_at?: string
          created_by_credential_id?: string | null
          credential_id?: string | null
          expires_at: string
          id?: string
          owner_user_id: string
          used_at?: string | null
        }
        Update: {
          code_sha256?: string
          created_at?: string
          created_by_credential_id?: string | null
          credential_id?: string | null
          expires_at?: string
          id?: string
          owner_user_id?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "machine_pairing_codes_created_by_credential_id_fkey"
            columns: ["created_by_credential_id"]
            isOneToOne: false
            referencedRelation: "batch_credentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_pairing_codes_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "batch_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      manufacturing_packages: {
        Row: {
          created_at: string
          id: string
          package_json: NonNullable<Json>
          product_id: string
          storage_path: string | null
          tech_pack_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          package_json?: NonNullable<Json>
          product_id: string
          storage_path?: string | null
          tech_pack_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          package_json?: NonNullable<Json>
          product_id?: string
          storage_path?: string | null
          tech_pack_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manufacturing_packages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manufacturing_packages_tech_pack_id_fkey"
            columns: ["tech_pack_id"]
            isOneToOne: false
            referencedRelation: "tech_packs"
            referencedColumns: ["id"]
          },
        ]
      }
      mask_ins: {
        Row: {
          clip_path: string | null
          created_at: string
          error: string | null
          guide_id: string
          id: string
          job_id: string | null
          options: NonNullable<Json>
          plate_asset_id: string | null
          project_id: string
          report: Json | null
          shot_id: string
          spec_revision: number
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          clip_path?: string | null
          created_at?: string
          error?: string | null
          guide_id: string
          id?: string
          job_id?: string | null
          options?: NonNullable<Json>
          plate_asset_id?: string | null
          project_id: string
          report?: Json | null
          shot_id: string
          spec_revision: number
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          clip_path?: string | null
          created_at?: string
          error?: string | null
          guide_id?: string
          id?: string
          job_id?: string | null
          options?: NonNullable<Json>
          plate_asset_id?: string | null
          project_id?: string
          report?: Json | null
          shot_id?: string
          spec_revision?: number
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mask_ins_guide_id_fkey"
            columns: ["guide_id"]
            isOneToOne: false
            referencedRelation: "shot_guides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mask_ins_plate_asset_id_fkey"
            columns: ["plate_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "mask_ins_plate_asset_id_fkey"
            columns: ["plate_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mask_ins_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mask_ins_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_upload_events: {
        Row: {
          bucket: string
          bytes: number | null
          created_at: string
          credential_id: string
          id: string
          mode: string
          owner_user_id: string
          path: string
          sha256: string | null
          tool: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          bytes?: number | null
          created_at?: string
          credential_id: string
          id?: string
          mode: string
          owner_user_id: string
          path: string
          sha256?: string | null
          tool?: string
        }
        Update: {
          bucket?: string
          bytes?: number | null
          created_at?: string
          credential_id?: string
          id?: string
          mode?: string
          owner_user_id?: string
          path?: string
          sha256?: string | null
          tool?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_upload_events_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "batch_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_write_events: {
        Row: {
          action: string
          created_at: string
          credential_id: string
          id: string
          owner_user_id: string
          subject_id: string | null
          subject_table: string
          summary: NonNullable<Json>
          tool: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          credential_id: string
          id?: string
          owner_user_id: string
          subject_id?: string | null
          subject_table: string
          summary?: NonNullable<Json>
          tool: string
        }
        Update: {
          action?: string
          created_at?: string
          credential_id?: string
          id?: string
          owner_user_id?: string
          subject_id?: string | null
          subject_table?: string
          summary?: NonNullable<Json>
          tool?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_write_events_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "batch_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_syncs: {
        Row: {
          confidence_json: NonNullable<Json>
          created_at: string
          drift_ppm: number
          id: string
          method: string
          notes: string | null
          offset_seconds: number
          performance_asset_id: string | null
          project_id: string
          song_asset_id: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confidence_json?: NonNullable<Json>
          created_at?: string
          drift_ppm?: number
          id?: string
          method?: string
          notes?: string | null
          offset_seconds: number
          performance_asset_id?: string | null
          project_id: string
          song_asset_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          confidence_json?: NonNullable<Json>
          created_at?: string
          drift_ppm?: number
          id?: string
          method?: string
          notes?: string | null
          offset_seconds?: number
          performance_asset_id?: string | null
          project_id?: string
          song_asset_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_syncs_performance_asset_id_fkey"
            columns: ["performance_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "performance_syncs_performance_asset_id_fkey"
            columns: ["performance_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_syncs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_syncs_song_asset_id_fkey"
            columns: ["song_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "performance_syncs_song_asset_id_fkey"
            columns: ["song_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      product_assets: {
        Row: {
          asset_role: Database["public"]["Enums"]["product_asset_role"]
          file_url: string
          id: string
          product_id: string
          reference_images: NonNullable<Json>
          sort_order: number
          storage_path: string | null
          uploaded_at: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          asset_role: Database["public"]["Enums"]["product_asset_role"]
          file_url: string
          id?: string
          product_id: string
          reference_images?: NonNullable<Json>
          sort_order?: number
          storage_path?: string | null
          uploaded_at?: string
          variant_id?: string | null
        }
        Update: {
          asset_role?: Database["public"]["Enums"]["product_asset_role"]
          file_url?: string
          id?: string
          product_id?: string
          reference_images?: NonNullable<Json>
          sort_order?: number
          storage_path?: string | null
          uploaded_at?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_assets_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_assets_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          colorway_json: NonNullable<Json>
          created_at: string
          id: string
          is_default: boolean
          name: string
          product_id: string
          sku_suffix: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          colorway_json?: NonNullable<Json>
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          product_id: string
          sku_suffix?: string | null
          updated_at?: string
        }
        Update: {
          colorway_json?: NonNullable<Json>
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          product_id?: string
          sku_suffix?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_wardrobe_links: {
        Row: {
          character_feature_id: string
          created_at: string
          id: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          character_feature_id: string
          created_at?: string
          id?: string
          product_id: string
        }
        Update: {
          character_feature_id?: string
          created_at?: string
          id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_wardrobe_links_character_feature_id_fkey"
            columns: ["character_feature_id"]
            isOneToOne: true
            referencedRelation: "character_features"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_wardrobe_links_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      production_skill_versions: {
        Row: {
          author_id: string | null
          author_label: string | null
          body_sha: string | null
          changelog: string
          created_at: string
          dependencies: NonNullable<Json>
          evidence: NonNullable<Json>
          examples: NonNullable<Json>
          free_settings: NonNullable<Json>
          id: string
          instructions: string
          is_current: boolean
          method_settings: NonNullable<Json>
          parameter_schema: NonNullable<Json>
          preview_asset_id: string | null
          published_at: string | null
          published_before_audit: boolean
          skill_id: string
          status: string
          supported_tools: NonNullable<Json>
          test_result_asset_id: string | null
          updated_at: string
          user_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_label?: string | null
          body_sha?: string | null
          changelog?: string
          created_at?: string
          dependencies?: NonNullable<Json>
          evidence?: NonNullable<Json>
          examples?: NonNullable<Json>
          free_settings?: NonNullable<Json>
          id?: string
          instructions: string
          is_current?: boolean
          method_settings?: NonNullable<Json>
          parameter_schema?: NonNullable<Json>
          preview_asset_id?: string | null
          published_at?: string | null
          published_before_audit?: boolean
          skill_id: string
          status?: string
          supported_tools?: NonNullable<Json>
          test_result_asset_id?: string | null
          updated_at?: string
          user_id: string
          version_number: number
        }
        Update: {
          author_id?: string | null
          author_label?: string | null
          body_sha?: string | null
          changelog?: string
          created_at?: string
          dependencies?: NonNullable<Json>
          evidence?: NonNullable<Json>
          examples?: NonNullable<Json>
          free_settings?: NonNullable<Json>
          id?: string
          instructions?: string
          is_current?: boolean
          method_settings?: NonNullable<Json>
          parameter_schema?: NonNullable<Json>
          preview_asset_id?: string | null
          published_at?: string | null
          published_before_audit?: boolean
          skill_id?: string
          status?: string
          supported_tools?: NonNullable<Json>
          test_result_asset_id?: string | null
          updated_at?: string
          user_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "production_skill_versions_preview_asset_id_fkey"
            columns: ["preview_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "production_skill_versions_preview_asset_id_fkey"
            columns: ["preview_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_skill_versions_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "production_skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_skill_versions_test_result_asset_id_fkey"
            columns: ["test_result_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "production_skill_versions_test_result_asset_id_fkey"
            columns: ["test_result_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      production_skills: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
          summary: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
          summary?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
          summary?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          created_at: string
          description: string | null
          design_prompt: string | null
          fit_profile_json: NonNullable<Json>
          id: string
          materials_json: NonNullable<Json>
          metadata_json: NonNullable<Json>
          name: string
          season: string | null
          sku: string
          slot: Database["public"]["Enums"]["product_slot"]
          status: Database["public"]["Enums"]["product_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          design_prompt?: string | null
          fit_profile_json?: NonNullable<Json>
          id?: string
          materials_json?: NonNullable<Json>
          metadata_json?: NonNullable<Json>
          name: string
          season?: string | null
          sku: string
          slot: Database["public"]["Enums"]["product_slot"]
          status?: Database["public"]["Enums"]["product_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          design_prompt?: string | null
          fit_profile_json?: NonNullable<Json>
          id?: string
          materials_json?: NonNullable<Json>
          metadata_json?: NonNullable<Json>
          name?: string
          season?: string | null
          sku?: string
          slot?: Database["public"]["Enums"]["product_slot"]
          status?: Database["public"]["Enums"]["product_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      project_assets: {
        Row: {
          approval_status: Database["public"]["Enums"]["approval_status"]
          asset_type: Database["public"]["Enums"]["project_asset_type"]
          codec: string | null
          created_at: string
          duration_seconds: number | null
          file_url: string
          footage_role: string | null
          fps: number | null
          frame_count: number | null
          height: number | null
          id: string
          license_id: string | null
          metadata_json: NonNullable<Json>
          notes: string | null
          origin: string
          parent_asset_id: string | null
          project_id: string
          prompt_id: string | null
          provenance: NonNullable<Json>
          sar: string
          sha256: string | null
          shot_id: string | null
          size_bytes: number | null
          song_zero_offset_seconds: number | null
          source_take_asset_id: string | null
          source_tool: Database["public"]["Enums"]["provider_name"] | null
          tags: string[]
          user_id: string
          version_number: number
          width: number | null
        }
        ComputedFields: never
        Insert: {
          approval_status?: Database["public"]["Enums"]["approval_status"]
          asset_type: Database["public"]["Enums"]["project_asset_type"]
          codec?: string | null
          created_at?: string
          duration_seconds?: number | null
          file_url: string
          footage_role?: string | null
          fps?: number | null
          frame_count?: number | null
          height?: number | null
          id?: string
          license_id?: string | null
          metadata_json?: NonNullable<Json>
          notes?: string | null
          origin?: string
          parent_asset_id?: string | null
          project_id: string
          prompt_id?: string | null
          provenance?: NonNullable<Json>
          sar?: string
          sha256?: string | null
          shot_id?: string | null
          size_bytes?: number | null
          song_zero_offset_seconds?: number | null
          source_take_asset_id?: string | null
          source_tool?: Database["public"]["Enums"]["provider_name"] | null
          tags?: string[]
          user_id: string
          version_number?: number
          width?: number | null
        }
        Update: {
          approval_status?: Database["public"]["Enums"]["approval_status"]
          asset_type?: Database["public"]["Enums"]["project_asset_type"]
          codec?: string | null
          created_at?: string
          duration_seconds?: number | null
          file_url?: string
          footage_role?: string | null
          fps?: number | null
          frame_count?: number | null
          height?: number | null
          id?: string
          license_id?: string | null
          metadata_json?: NonNullable<Json>
          notes?: string | null
          origin?: string
          parent_asset_id?: string | null
          project_id?: string
          prompt_id?: string | null
          provenance?: NonNullable<Json>
          sar?: string
          sha256?: string | null
          shot_id?: string | null
          size_bytes?: number | null
          song_zero_offset_seconds?: number | null
          source_take_asset_id?: string | null
          source_tool?: Database["public"]["Enums"]["provider_name"] | null
          tags?: string[]
          user_id?: string
          version_number?: number
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "project_assets_license_id_fkey"
            columns: ["license_id"]
            isOneToOne: false
            referencedRelation: "asset_licenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assets_parent_asset_id_fkey"
            columns: ["parent_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "project_assets_parent_asset_id_fkey"
            columns: ["parent_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assets_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assets_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assets_source_take_asset_id_fkey"
            columns: ["source_take_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "project_assets_source_take_asset_id_fkey"
            columns: ["source_take_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      project_location_picks: {
        Row: {
          location_id: string
          pinned_at: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          location_id: string
          pinned_at?: string
          project_id: string
        }
        Update: {
          location_id?: string
          pinned_at?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_location_picks_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "location_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_location_picks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_look_picks: {
        Row: {
          id: string
          look_id: string
          picked_at: string
          project_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          look_id: string
          picked_at?: string
          project_id: string
          user_id: string
        }
        Update: {
          id?: string
          look_id?: string
          picked_at?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_look_picks_look_id_fkey"
            columns: ["look_id"]
            isOneToOne: false
            referencedRelation: "artist_looks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_look_picks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_prop_picks: {
        Row: {
          pinned_at: string
          project_id: string
          prop_id: string
        }
        ComputedFields: never
        Insert: {
          pinned_at?: string
          project_id: string
          prop_id: string
        }
        Update: {
          pinned_at?: string
          project_id?: string
          prop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_prop_picks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_prop_picks_prop_id_fkey"
            columns: ["prop_id"]
            isOneToOne: false
            referencedRelation: "prop_library"
            referencedColumns: ["id"]
          },
        ]
      }
      project_skill_pins: {
        Row: {
          pinned_at: string
          project_id: string
          skill_id: string
          skill_version_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          pinned_at?: string
          project_id: string
          skill_id: string
          skill_version_id: string
          user_id: string
        }
        Update: {
          pinned_at?: string
          project_id?: string
          skill_id?: string
          skill_version_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_skill_pins_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_skill_pins_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "production_skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_skill_pins_skill_version_id_fkey"
            columns: ["skill_version_id"]
            isOneToOne: false
            referencedRelation: "production_skill_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_templates: {
        Row: {
          category: Database["public"]["Enums"]["prompt_template_category"]
          created_at: string
          default_negative_prompt: string | null
          default_settings_json: NonNullable<Json>
          description: string | null
          id: string
          is_seed: boolean
          name: string
          provider: Database["public"]["Enums"]["provider_name"] | null
          template_body: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["prompt_template_category"]
          created_at?: string
          default_negative_prompt?: string | null
          default_settings_json?: NonNullable<Json>
          description?: string | null
          id?: string
          is_seed?: boolean
          name: string
          provider?: Database["public"]["Enums"]["provider_name"] | null
          template_body: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          category?: Database["public"]["Enums"]["prompt_template_category"]
          created_at?: string
          default_negative_prompt?: string | null
          default_settings_json?: NonNullable<Json>
          description?: string | null
          id?: string
          is_seed?: boolean
          name?: string
          provider?: Database["public"]["Enums"]["provider_name"] | null
          template_body?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      prompts: {
        Row: {
          created_at: string
          id: string
          negative_prompt: string | null
          notes: string | null
          parent_prompt_id: string | null
          project_id: string
          prompt_text: string
          provider: Database["public"]["Enums"]["provider_name"]
          result_asset_id: string | null
          settings_json: NonNullable<Json>
          shot_id: string | null
          template_id: string | null
          user_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          negative_prompt?: string | null
          notes?: string | null
          parent_prompt_id?: string | null
          project_id: string
          prompt_text: string
          provider: Database["public"]["Enums"]["provider_name"]
          result_asset_id?: string | null
          settings_json?: NonNullable<Json>
          shot_id?: string | null
          template_id?: string | null
          user_id: string
          version_number?: number
        }
        Update: {
          created_at?: string
          id?: string
          negative_prompt?: string | null
          notes?: string | null
          parent_prompt_id?: string | null
          project_id?: string
          prompt_text?: string
          provider?: Database["public"]["Enums"]["provider_name"]
          result_asset_id?: string | null
          settings_json?: NonNullable<Json>
          shot_id?: string | null
          template_id?: string | null
          user_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "prompts_parent_prompt_id_fkey"
            columns: ["parent_prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompts_result_asset_fk"
            columns: ["result_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "prompts_result_asset_fk"
            columns: ["result_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompts_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompts_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "prompt_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      prop_library: {
        Row: {
          category: string | null
          file_url: string
          id: string
          name: string
          notes: string | null
          reference_images: Json | null
          source_url: string | null
          storage_path: string | null
          tags: string[]
          uploaded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          file_url: string
          id?: string
          name: string
          notes?: string | null
          reference_images?: Json | null
          source_url?: string | null
          storage_path?: string | null
          tags?: string[]
          uploaded_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          file_url?: string
          id?: string
          name?: string
          notes?: string | null
          reference_images?: Json | null
          source_url?: string | null
          storage_path?: string | null
          tags?: string[]
          uploaded_at?: string
          user_id?: string
        }
        Relationships: []
      }
      provider_capabilities: {
        Row: {
          api_status: string
          last_verified_at: string
          max_duration_seconds: number | null
          notes: string | null
          optimal_prompt_style: string | null
          prompt_length_max_words: number | null
          provider: string
          recommended_shot_types: string[]
          strengths: string[]
          supported_aspect_ratios: string[]
          supports_negative_prompt: boolean
          supports_reference_image: boolean
          weaknesses: string[]
        }
        ComputedFields: never
        Insert: {
          api_status: string
          last_verified_at?: string
          max_duration_seconds?: number | null
          notes?: string | null
          optimal_prompt_style?: string | null
          prompt_length_max_words?: number | null
          provider: string
          recommended_shot_types?: string[]
          strengths?: string[]
          supported_aspect_ratios?: string[]
          supports_negative_prompt?: boolean
          supports_reference_image?: boolean
          weaknesses?: string[]
        }
        Update: {
          api_status?: string
          last_verified_at?: string
          max_duration_seconds?: number | null
          notes?: string | null
          optimal_prompt_style?: string | null
          prompt_length_max_words?: number | null
          provider?: string
          recommended_shot_types?: string[]
          strengths?: string[]
          supported_aspect_ratios?: string[]
          supports_negative_prompt?: boolean
          supports_reference_image?: boolean
          weaknesses?: string[]
        }
        Relationships: []
      }
      provider_jobs: {
        Row: {
          created_at: string
          error_text: string | null
          external_job_id: string | null
          finalized_at: string | null
          id: string
          progress_claimed_at: string | null
          progress_failures: number
          progress_note: string | null
          project_id: string
          prompt_id: string | null
          provider: Database["public"]["Enums"]["provider_name"]
          request_payload_json: NonNullable<Json>
          response_payload_json: NonNullable<Json>
          result_asset_id: string | null
          status: Database["public"]["Enums"]["provider_job_status"]
          updated_at: string
          user_id: string
          variation_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_text?: string | null
          external_job_id?: string | null
          finalized_at?: string | null
          id?: string
          progress_claimed_at?: string | null
          progress_failures?: number
          progress_note?: string | null
          project_id: string
          prompt_id?: string | null
          provider: Database["public"]["Enums"]["provider_name"]
          request_payload_json?: NonNullable<Json>
          response_payload_json?: NonNullable<Json>
          result_asset_id?: string | null
          status?: Database["public"]["Enums"]["provider_job_status"]
          updated_at?: string
          user_id: string
          variation_id?: string | null
        }
        Update: {
          created_at?: string
          error_text?: string | null
          external_job_id?: string | null
          finalized_at?: string | null
          id?: string
          progress_claimed_at?: string | null
          progress_failures?: number
          progress_note?: string | null
          project_id?: string
          prompt_id?: string | null
          provider?: Database["public"]["Enums"]["provider_name"]
          request_payload_json?: NonNullable<Json>
          response_payload_json?: NonNullable<Json>
          result_asset_id?: string | null
          status?: Database["public"]["Enums"]["provider_job_status"]
          updated_at?: string
          user_id?: string
          variation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_jobs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_jobs_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_jobs_result_asset_id_fkey"
            columns: ["result_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "provider_jobs_result_asset_id_fkey"
            columns: ["result_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_jobs_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      shot_asset_assignments: {
        Row: {
          asset_id: string
          created_at: string
          excluded: boolean
          id: string
          is_primary: boolean
          notes: string | null
          preflight_id: string | null
          project_id: string
          role: string
          shot_id: string
          shot_spec_hash: string | null
          shot_spec_id: string | null
          slip_seconds: number
          sort_order: number
          source_in_seconds: number | null
          source_out_seconds: number | null
          spec_preflight_missing: boolean
          trim_head_seconds: number
          trim_tail_seconds: number
          updated_at: string
          user_id: string
          variation_id: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          created_at?: string
          excluded?: boolean
          id?: string
          is_primary?: boolean
          notes?: string | null
          preflight_id?: string | null
          project_id: string
          role: string
          shot_id: string
          shot_spec_hash?: string | null
          shot_spec_id?: string | null
          slip_seconds?: number
          sort_order?: number
          source_in_seconds?: number | null
          source_out_seconds?: number | null
          spec_preflight_missing?: boolean
          trim_head_seconds?: number
          trim_tail_seconds?: number
          updated_at?: string
          user_id?: string
          variation_id?: string | null
        }
        Update: {
          asset_id?: string
          created_at?: string
          excluded?: boolean
          id?: string
          is_primary?: boolean
          notes?: string | null
          preflight_id?: string | null
          project_id?: string
          role?: string
          shot_id?: string
          shot_spec_hash?: string | null
          shot_spec_id?: string | null
          slip_seconds?: number
          sort_order?: number
          source_in_seconds?: number | null
          source_out_seconds?: number | null
          spec_preflight_missing?: boolean
          trim_head_seconds?: number
          trim_tail_seconds?: number
          updated_at?: string
          user_id?: string
          variation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shot_asset_assignments_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "shot_asset_assignments_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shot_asset_assignments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shot_asset_assignments_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shot_asset_assignments_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      shot_guides: {
        Row: {
          clip_path: string | null
          created_at: string
          error: string | null
          id: string
          last_job_id: string | null
          name: string
          project_id: string
          rendered_revision: number | null
          report: Json | null
          set_id: string
          shot_id: string
          spec: NonNullable<Json>
          spec_revision: number
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          clip_path?: string | null
          created_at?: string
          error?: string | null
          id?: string
          last_job_id?: string | null
          name: string
          project_id: string
          rendered_revision?: number | null
          report?: Json | null
          set_id: string
          shot_id: string
          spec: NonNullable<Json>
          spec_revision?: number
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          clip_path?: string | null
          created_at?: string
          error?: string | null
          id?: string
          last_job_id?: string | null
          name?: string
          project_id?: string
          rendered_revision?: number | null
          report?: Json | null
          set_id?: string
          shot_id?: string
          spec?: NonNullable<Json>
          spec_revision?: number
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shot_guides_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shot_guides_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "built_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shot_guides_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
        ]
      }
      shot_overrides: {
        Row: {
          camera_motion: Json | null
          direction: string | null
          frame: string | null
          framing: string | null
          id: string
          notes: string | null
          project_id: string
          required_elements: string[] | null
          spec_id: string
          transition_in: Json | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          camera_motion?: Json | null
          direction?: string | null
          frame?: string | null
          framing?: string | null
          id?: string
          notes?: string | null
          project_id: string
          required_elements?: string[] | null
          spec_id: string
          transition_in?: Json | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          camera_motion?: Json | null
          direction?: string | null
          frame?: string | null
          framing?: string | null
          id?: string
          notes?: string | null
          project_id?: string
          required_elements?: string[] | null
          spec_id?: string
          transition_in?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shot_overrides_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      shot_skill_runs: {
        Row: {
          created_at: string
          id: string
          project_id: string
          requester_id: string
          shot_id: string
          skill_version_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          requester_id: string
          shot_id: string
          skill_version_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          requester_id?: string
          shot_id?: string
          skill_version_id?: string
          user_id?: string
        }
        Relationships: []
      }
      shot_spec_corrections: {
        Row: {
          created_at: string
          cut_number: number
          field: string
          id: string
          project_id: string
          scope_project: boolean
          section: string | null
          shot_id: string | null
          shot_list_asset_id: string | null
          slot: string | null
          user_id: string
          value: NonNullable<Json>
          when: string
          who: string
          why: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cut_number?: number
          field: string
          id?: string
          project_id: string
          scope_project?: boolean
          section?: string | null
          shot_id?: string | null
          shot_list_asset_id?: string | null
          slot?: string | null
          user_id: string
          value: NonNullable<Json>
          when: string
          who: string
          why: string
        }
        Update: {
          created_at?: string
          cut_number?: number
          field?: string
          id?: string
          project_id?: string
          scope_project?: boolean
          section?: string | null
          shot_id?: string | null
          shot_list_asset_id?: string | null
          slot?: string | null
          user_id?: string
          value?: NonNullable<Json>
          when?: string
          who?: string
          why?: string
        }
        Relationships: [
          {
            foreignKeyName: "shot_spec_corrections_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      shot_spec_preflights: {
        Row: {
          caller: string
          created_at: string
          id: string
          model: string
          project_id: string
          prompt: string
          provider: string
          shot_spec_id: string
          spec_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          caller: string
          created_at?: string
          id?: string
          model: string
          project_id: string
          prompt: string
          provider: string
          shot_spec_id: string
          spec_hash: string
          user_id: string
        }
        Update: {
          caller?: string
          created_at?: string
          id?: string
          model?: string
          project_id?: string
          prompt?: string
          provider?: string
          shot_spec_id?: string
          spec_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shot_spec_preflights_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shot_spec_preflights_shot_spec_id_fkey"
            columns: ["shot_spec_id"]
            isOneToOne: false
            referencedRelation: "shot_specs"
            referencedColumns: ["id"]
          },
        ]
      }
      shot_spec_reviews: {
        Row: {
          clip_asset_id: string
          created_at: string
          id: string
          items: NonNullable<Json>
          notes: string | null
          overall: string
          project_id: string
          reviewed_at: string
          reviewed_by: string
          shot_spec_id: string
          spec_hash: string
          user_id: string
          why: string
        }
        ComputedFields: never
        Insert: {
          clip_asset_id: string
          created_at?: string
          id?: string
          items: NonNullable<Json>
          notes?: string | null
          overall: string
          project_id: string
          reviewed_at: string
          reviewed_by: string
          shot_spec_id: string
          spec_hash: string
          user_id: string
          why: string
        }
        Update: {
          clip_asset_id?: string
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          notes?: string | null
          overall?: string
          project_id?: string
          reviewed_at?: string
          reviewed_by?: string
          shot_spec_id?: string
          spec_hash?: string
          user_id?: string
          why?: string
        }
        Relationships: [
          {
            foreignKeyName: "shot_spec_reviews_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shot_spec_reviews_shot_spec_id_fkey"
            columns: ["shot_spec_id"]
            isOneToOne: false
            referencedRelation: "shot_specs"
            referencedColumns: ["id"]
          },
        ]
      }
      shot_specs: {
        Row: {
          change_log: NonNullable<Json>
          created_at: string
          cut_number: number
          id: string
          project_id: string
          section: string | null
          shot_id: string | null
          shot_list_asset_id: string
          slot: string | null
          source_hash: string
          spec: NonNullable<Json>
          spec_hash: string
          spec_revision: number
          stale: boolean
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          change_log?: NonNullable<Json>
          created_at?: string
          cut_number: number
          id?: string
          project_id: string
          section?: string | null
          shot_id?: string | null
          shot_list_asset_id: string
          slot?: string | null
          source_hash: string
          spec: NonNullable<Json>
          spec_hash: string
          spec_revision?: number
          stale?: boolean
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          change_log?: NonNullable<Json>
          created_at?: string
          cut_number?: number
          id?: string
          project_id?: string
          section?: string | null
          shot_id?: string | null
          shot_list_asset_id?: string
          slot?: string | null
          source_hash?: string
          spec?: NonNullable<Json>
          spec_hash?: string
          spec_revision?: number
          stale?: boolean
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shot_specs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      shots: {
        Row: {
          box_origin: string | null
          camera_direction: string | null
          crane_json: Json | null
          created_at: string
          duration_seconds: number | null
          environment: string | null
          generated_json: Json | null
          history_json: NonNullable<Json>
          id: string
          lighting: string | null
          locked: boolean
          locked_look_id: string | null
          notes: string | null
          override_json: Json | null
          priority: Database["public"]["Enums"]["shot_priority"]
          project_id: string
          recommended_tool: Database["public"]["Enums"]["provider_name"] | null
          scene_description: string | null
          shot_number: number
          shot_type: Database["public"]["Enums"]["shot_type"] | null
          song_section: string | null
          spec_json: Json | null
          spec_key: string | null
          status: Database["public"]["Enums"]["shot_status"]
          timestamp_end: number | null
          timestamp_start: number | null
          transition_duration: number | null
          transition_in_type:
            | Database["public"]["Enums"]["shot_transition_type"]
            | null
          transition_out_type:
            | Database["public"]["Enums"]["shot_transition_type"]
            | null
          trim_in_seconds: number | null
          trim_out_seconds: number | null
          updated_at: string
          user_id: string
          variation_id: string | null
          wardrobe: string | null
        }
        ComputedFields: never
        Insert: {
          box_origin?: string | null
          camera_direction?: string | null
          crane_json?: Json | null
          created_at?: string
          duration_seconds?: never
          environment?: string | null
          generated_json?: Json | null
          history_json?: NonNullable<Json>
          id?: string
          lighting?: string | null
          locked?: boolean
          locked_look_id?: string | null
          notes?: string | null
          override_json?: Json | null
          priority?: Database["public"]["Enums"]["shot_priority"]
          project_id: string
          recommended_tool?: Database["public"]["Enums"]["provider_name"] | null
          scene_description?: string | null
          shot_number: number
          shot_type?: Database["public"]["Enums"]["shot_type"] | null
          song_section?: string | null
          spec_json?: Json | null
          spec_key?: string | null
          status?: Database["public"]["Enums"]["shot_status"]
          timestamp_end?: number | null
          timestamp_start?: number | null
          transition_duration?: number | null
          transition_in_type?:
            | Database["public"]["Enums"]["shot_transition_type"]
            | null
          transition_out_type?:
            | Database["public"]["Enums"]["shot_transition_type"]
            | null
          trim_in_seconds?: number | null
          trim_out_seconds?: number | null
          updated_at?: string
          user_id: string
          variation_id?: string | null
          wardrobe?: string | null
        }
        Update: {
          box_origin?: string | null
          camera_direction?: string | null
          crane_json?: Json | null
          created_at?: string
          duration_seconds?: never
          environment?: string | null
          generated_json?: Json | null
          history_json?: NonNullable<Json>
          id?: string
          lighting?: string | null
          locked?: boolean
          locked_look_id?: string | null
          notes?: string | null
          override_json?: Json | null
          priority?: Database["public"]["Enums"]["shot_priority"]
          project_id?: string
          recommended_tool?: Database["public"]["Enums"]["provider_name"] | null
          scene_description?: string | null
          shot_number?: number
          shot_type?: Database["public"]["Enums"]["shot_type"] | null
          song_section?: string | null
          spec_json?: Json | null
          spec_key?: string | null
          status?: Database["public"]["Enums"]["shot_status"]
          timestamp_end?: number | null
          timestamp_start?: number | null
          transition_duration?: number | null
          transition_in_type?:
            | Database["public"]["Enums"]["shot_transition_type"]
            | null
          transition_out_type?:
            | Database["public"]["Enums"]["shot_transition_type"]
            | null
          trim_in_seconds?: number | null
          trim_out_seconds?: number | null
          updated_at?: string
          user_id?: string
          variation_id?: string | null
          wardrobe?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shots_locked_look_id_fkey"
            columns: ["locked_look_id"]
            isOneToOne: false
            referencedRelation: "artist_looks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shots_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shots_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_approvers: {
        Row: {
          created_at: string
          credential_id: string
          owner_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credential_id: string
          owner_user_id: string
        }
        Update: {
          created_at?: string
          credential_id?: string
          owner_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_approvers_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "batch_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_check_passes: {
        Row: {
          check_key: string
          created_at: string
          id: string
          notes: string
          passed: boolean
          recorded_by: string
          shot_id: string
          skill_version_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          check_key: string
          created_at?: string
          id?: string
          notes?: string
          passed: boolean
          recorded_by: string
          shot_id: string
          skill_version_id: string
          user_id: string
        }
        Update: {
          check_key?: string
          created_at?: string
          id?: string
          notes?: string
          passed?: boolean
          recorded_by?: string
          shot_id?: string
          skill_version_id?: string
          user_id?: string
        }
        Relationships: []
      }
      skill_method_approvals: {
        Row: {
          approver_id: string
          approver_label: string
          audit_id: string
          body_sha: string
          created_at: string
          display: string
          fendi_words: string | null
          id: string
          instructed_at: string | null
          skill_version_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approver_id: string
          approver_label: string
          audit_id: string
          body_sha: string
          created_at?: string
          display: string
          fendi_words?: string | null
          id?: string
          instructed_at?: string | null
          skill_version_id: string
          user_id: string
        }
        Update: {
          approver_id?: string
          approver_label?: string
          audit_id?: string
          body_sha?: string
          created_at?: string
          display?: string
          fendi_words?: string | null
          id?: string
          instructed_at?: string | null
          skill_version_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_method_approvals_audit_id_fkey"
            columns: ["audit_id"]
            isOneToOne: false
            referencedRelation: "skill_method_audits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skill_method_approvals_skill_version_id_fkey"
            columns: ["skill_version_id"]
            isOneToOne: false
            referencedRelation: "production_skill_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_method_audits: {
        Row: {
          auditor_id: string
          auditor_label: string
          body_sha: string
          computed: NonNullable<Json>
          created_at: string
          differed: NonNullable<Json>
          id: string
          matched: NonNullable<Json>
          missing: NonNullable<Json>
          result: string
          skill_version_id: string
          summary: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auditor_id: string
          auditor_label: string
          body_sha: string
          computed?: NonNullable<Json>
          created_at?: string
          differed?: NonNullable<Json>
          id?: string
          matched?: NonNullable<Json>
          missing?: NonNullable<Json>
          result: string
          skill_version_id: string
          summary: string
          user_id: string
        }
        Update: {
          auditor_id?: string
          auditor_label?: string
          body_sha?: string
          computed?: NonNullable<Json>
          created_at?: string
          differed?: NonNullable<Json>
          id?: string
          matched?: NonNullable<Json>
          missing?: NonNullable<Json>
          result?: string
          skill_version_id?: string
          summary?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_method_audits_skill_version_id_fkey"
            columns: ["skill_version_id"]
            isOneToOne: false
            referencedRelation: "production_skill_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_override_requests: {
        Row: {
          approved_at: string | null
          approver_id: string | null
          approver_label: string | null
          created_at: string
          display: string | null
          fendi_words: string | null
          id: string
          instructed_at: string | null
          project_id: string
          reason: string
          requester_id: string
          requester_label: string
          shot_id: string
          skill_version_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approver_id?: string | null
          approver_label?: string | null
          created_at?: string
          display?: string | null
          fendi_words?: string | null
          id?: string
          instructed_at?: string | null
          project_id: string
          reason: string
          requester_id: string
          requester_label: string
          shot_id: string
          skill_version_id: string
          status?: string
          user_id: string
        }
        Update: {
          approved_at?: string | null
          approver_id?: string | null
          approver_label?: string | null
          created_at?: string
          display?: string | null
          fendi_words?: string | null
          id?: string
          instructed_at?: string | null
          project_id?: string
          reason?: string
          requester_id?: string
          requester_label?: string
          shot_id?: string
          skill_version_id?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      skill_validations: {
        Row: {
          created_at: string
          effect_preset_id: string | null
          id: string
          input_asset_ids: string[]
          notes: string
          os_name: string
          qc_asset_id: string | null
          result: string
          skill_version_id: string
          tool_versions: NonNullable<Json>
          user_id: string
          worker_label: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effect_preset_id?: string | null
          id?: string
          input_asset_ids?: string[]
          notes?: string
          os_name: string
          qc_asset_id?: string | null
          result: string
          skill_version_id: string
          tool_versions?: NonNullable<Json>
          user_id: string
          worker_label: string
        }
        Update: {
          created_at?: string
          effect_preset_id?: string | null
          id?: string
          input_asset_ids?: string[]
          notes?: string
          os_name?: string
          qc_asset_id?: string | null
          result?: string
          skill_version_id?: string
          tool_versions?: NonNullable<Json>
          user_id?: string
          worker_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_validations_effect_preset_id_fkey"
            columns: ["effect_preset_id"]
            isOneToOne: false
            referencedRelation: "effect_presets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skill_validations_qc_asset_id_fkey"
            columns: ["qc_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "skill_validations_qc_asset_id_fkey"
            columns: ["qc_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skill_validations_skill_version_id_fkey"
            columns: ["skill_version_id"]
            isOneToOne: false
            referencedRelation: "production_skill_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      song_analyses: {
        Row: {
          analysis_provider: string | null
          analyzed_at: string
          beat_map_json: NonNullable<Json>
          bpm: number | null
          drops_json: NonNullable<Json>
          duration_seconds: number | null
          energy_curve_json: NonNullable<Json>
          hooks_json: NonNullable<Json>
          id: string
          project_id: string
          sections_json: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          analysis_provider?: string | null
          analyzed_at?: string
          beat_map_json?: NonNullable<Json>
          bpm?: number | null
          drops_json?: NonNullable<Json>
          duration_seconds?: number | null
          energy_curve_json?: NonNullable<Json>
          hooks_json?: NonNullable<Json>
          id?: string
          project_id: string
          sections_json?: NonNullable<Json>
        }
        Update: {
          analysis_provider?: string | null
          analyzed_at?: string
          beat_map_json?: NonNullable<Json>
          bpm?: number | null
          drops_json?: NonNullable<Json>
          duration_seconds?: number | null
          energy_curve_json?: NonNullable<Json>
          hooks_json?: NonNullable<Json>
          id?: string
          project_id?: string
          sections_json?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "song_analyses_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      storage_legacy_folder_grants: {
        Row: {
          bucket_id: string
          created_at: string
          folder_uid: string
          project_id: string
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bucket_id: string
          created_at?: string
          folder_uid: string
          project_id: string
          reason: string
          user_id: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          folder_uid?: string
          project_id?: string
          reason?: string
          user_id?: string
        }
        Relationships: []
      }
      storyboard_nodes: {
        Row: {
          camera_motion: string | null
          camera_type: string | null
          continuity_dependencies_json: NonNullable<Json>
          created_at: string
          duration_seconds: number | null
          emotional_purpose: string | null
          environment: string | null
          estimated_cost_cents: number | null
          estimated_drift_risk: number | null
          generation_difficulty: string | null
          generation_strategy: string | null
          id: string
          lighting_style: string | null
          node_order: number
          notes: string | null
          realism_target: string | null
          recommended_model: string | null
          scene_purpose: string | null
          shot_id: string | null
          shot_type: string | null
          status: string
          storyboard_id: string
          timestamp_end_seconds: number
          timestamp_start_seconds: number
          updated_at: string
          wardrobe: string | null
        }
        ComputedFields: never
        Insert: {
          camera_motion?: string | null
          camera_type?: string | null
          continuity_dependencies_json?: NonNullable<Json>
          created_at?: string
          duration_seconds?: never
          emotional_purpose?: string | null
          environment?: string | null
          estimated_cost_cents?: number | null
          estimated_drift_risk?: number | null
          generation_difficulty?: string | null
          generation_strategy?: string | null
          id?: string
          lighting_style?: string | null
          node_order: number
          notes?: string | null
          realism_target?: string | null
          recommended_model?: string | null
          scene_purpose?: string | null
          shot_id?: string | null
          shot_type?: string | null
          status?: string
          storyboard_id: string
          timestamp_end_seconds: number
          timestamp_start_seconds: number
          updated_at?: string
          wardrobe?: string | null
        }
        Update: {
          camera_motion?: string | null
          camera_type?: string | null
          continuity_dependencies_json?: NonNullable<Json>
          created_at?: string
          duration_seconds?: never
          emotional_purpose?: string | null
          environment?: string | null
          estimated_cost_cents?: number | null
          estimated_drift_risk?: number | null
          generation_difficulty?: string | null
          generation_strategy?: string | null
          id?: string
          lighting_style?: string | null
          node_order?: number
          notes?: string | null
          realism_target?: string | null
          recommended_model?: string | null
          scene_purpose?: string | null
          shot_id?: string | null
          shot_type?: string | null
          status?: string
          storyboard_id?: string
          timestamp_end_seconds?: number
          timestamp_start_seconds?: number
          updated_at?: string
          wardrobe?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "storyboard_nodes_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storyboard_nodes_storyboard_id_fkey"
            columns: ["storyboard_id"]
            isOneToOne: false
            referencedRelation: "storyboards"
            referencedColumns: ["id"]
          },
        ]
      }
      storyboards: {
        Row: {
          created_at: string
          id: string
          mood_profile_json: NonNullable<Json>
          notes: string | null
          project_id: string
          title: string | null
          total_duration_seconds: number | null
          updated_at: string
          waveform_json: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mood_profile_json?: NonNullable<Json>
          notes?: string | null
          project_id: string
          title?: string | null
          total_duration_seconds?: number | null
          updated_at?: string
          waveform_json?: Json | null
        }
        Update: {
          created_at?: string
          id?: string
          mood_profile_json?: NonNullable<Json>
          notes?: string | null
          project_id?: string
          title?: string | null
          total_duration_seconds?: number | null
          updated_at?: string
          waveform_json?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "storyboards_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      style_learn_effects: {
        Row: {
          created_at: string
          document: NonNullable<Json>
          effect_key: string
          id: string
          plain: string
          profile_id: string | null
          project_id: string
          taxonomy_id: string
          user_id: string
          variant_of: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document: NonNullable<Json>
          effect_key: string
          id?: string
          plain: string
          profile_id?: string | null
          project_id: string
          taxonomy_id: string
          user_id: string
          variant_of?: string | null
        }
        Update: {
          created_at?: string
          document?: NonNullable<Json>
          effect_key?: string
          id?: string
          plain?: string
          profile_id?: string | null
          project_id?: string
          taxonomy_id?: string
          user_id?: string
          variant_of?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "style_learn_effects_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "style_learn_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "style_learn_effects_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "style_learn_effects_variant_of_fkey"
            columns: ["variant_of"]
            isOneToOne: false
            referencedRelation: "style_learn_effects"
            referencedColumns: ["id"]
          },
        ]
      }
      style_learn_profiles: {
        Row: {
          created_at: string
          document: NonNullable<Json>
          id: string
          label: string
          project_id: string
          summary: string
          superseded: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document: NonNullable<Json>
          id?: string
          label?: string
          project_id: string
          summary?: string
          superseded?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          document?: NonNullable<Json>
          id?: string
          label?: string
          project_id?: string
          summary?: string
          superseded?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "style_learn_profiles_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      style_profiles: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          params_json: NonNullable<Json>
          project_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          name: string
          params_json?: NonNullable<Json>
          project_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          params_json?: NonNullable<Json>
          project_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "style_profiles_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      subjects_3d: {
        Row: {
          build_render_id: string | null
          created_at: string
          error: string | null
          front_asset_id: string
          id: string
          name: string
          profile: Json | null
          project_id: string
          report: Json | null
          report_asset_id: string | null
          status: string
          updated_at: string
          user_id: string
          view_asset_ids: string[]
        }
        ComputedFields: never
        Insert: {
          build_render_id?: string | null
          created_at?: string
          error?: string | null
          front_asset_id: string
          id?: string
          name: string
          profile?: Json | null
          project_id: string
          report?: Json | null
          report_asset_id?: string | null
          status?: string
          updated_at?: string
          user_id: string
          view_asset_ids?: string[]
        }
        Update: {
          build_render_id?: string | null
          created_at?: string
          error?: string | null
          front_asset_id?: string
          id?: string
          name?: string
          profile?: Json | null
          project_id?: string
          report?: Json | null
          report_asset_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          view_asset_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "subjects_3d_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      tech_packs: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          product_id: string
          spec_json: NonNullable<Json>
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          product_id: string
          spec_json?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          product_id?: string
          spec_json?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tech_packs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      timeline_events: {
        Row: {
          actor_name: string | null
          actor_type: string
          change_summary: string | null
          created_at: string
          event_type: string
          id: string
          manifest_id: string
          payload_json: NonNullable<Json>
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_name?: string | null
          actor_type: string
          change_summary?: string | null
          created_at?: string
          event_type: string
          id?: string
          manifest_id: string
          payload_json?: NonNullable<Json>
          version_id?: string | null
        }
        Update: {
          actor_name?: string | null
          actor_type?: string
          change_summary?: string | null
          created_at?: string
          event_type?: string
          id?: string
          manifest_id?: string
          payload_json?: NonNullable<Json>
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "timeline_events_manifest_id_fkey"
            columns: ["manifest_id"]
            isOneToOne: false
            referencedRelation: "timeline_manifests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_events_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "timeline_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      timeline_items: {
        Row: {
          approved: boolean
          asset_id: string | null
          color_profile_id: string | null
          created_at: string
          cut_type: string | null
          end_frame: number
          id: string
          item_order: number
          look_id: string | null
          manifest_id: string
          notes: string | null
          output_asset_id: string | null
          production_status: string
          provenance_json: NonNullable<Json>
          shot_id: string | null
          song_section: string | null
          source_asset_id: string | null
          source_in_seconds: number | null
          source_out_seconds: number | null
          speed: number
          start_frame: number
          storyboard_node_id: string | null
          sync_id: string | null
          text_overlays_json: NonNullable<Json>
          track: string
          transition_in_json: NonNullable<Json>
          transition_out_json: NonNullable<Json>
          treatment_shot_id: string | null
          trim_in_frame: number
          trim_out_frame: number | null
          updated_at: string
          vfx_profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          asset_id?: string | null
          color_profile_id?: string | null
          created_at?: string
          cut_type?: string | null
          end_frame?: number
          id?: string
          item_order: number
          look_id?: string | null
          manifest_id: string
          notes?: string | null
          output_asset_id?: string | null
          production_status?: string
          provenance_json?: NonNullable<Json>
          shot_id?: string | null
          song_section?: string | null
          source_asset_id?: string | null
          source_in_seconds?: number | null
          source_out_seconds?: number | null
          speed?: number
          start_frame?: number
          storyboard_node_id?: string | null
          sync_id?: string | null
          text_overlays_json?: NonNullable<Json>
          track?: string
          transition_in_json?: NonNullable<Json>
          transition_out_json?: NonNullable<Json>
          treatment_shot_id?: string | null
          trim_in_frame?: number
          trim_out_frame?: number | null
          updated_at?: string
          vfx_profile_id?: string | null
        }
        Update: {
          approved?: boolean
          asset_id?: string | null
          color_profile_id?: string | null
          created_at?: string
          cut_type?: string | null
          end_frame?: number
          id?: string
          item_order?: number
          look_id?: string | null
          manifest_id?: string
          notes?: string | null
          output_asset_id?: string | null
          production_status?: string
          provenance_json?: NonNullable<Json>
          shot_id?: string | null
          song_section?: string | null
          source_asset_id?: string | null
          source_in_seconds?: number | null
          source_out_seconds?: number | null
          speed?: number
          start_frame?: number
          storyboard_node_id?: string | null
          sync_id?: string | null
          text_overlays_json?: NonNullable<Json>
          track?: string
          transition_in_json?: NonNullable<Json>
          transition_out_json?: NonNullable<Json>
          treatment_shot_id?: string | null
          trim_in_frame?: number
          trim_out_frame?: number | null
          updated_at?: string
          vfx_profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "timeline_items_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "timeline_items_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_items_color_profile_id_fkey"
            columns: ["color_profile_id"]
            isOneToOne: false
            referencedRelation: "style_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_items_manifest_id_fkey"
            columns: ["manifest_id"]
            isOneToOne: false
            referencedRelation: "timeline_manifests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_items_output_asset_id_fkey"
            columns: ["output_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "timeline_items_output_asset_id_fkey"
            columns: ["output_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_items_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_items_source_asset_id_fkey"
            columns: ["source_asset_id"]
            isOneToOne: false
            referencedRelation: "avt_brand_file_status"
            referencedColumns: ["asset_id"]
          },
          {
            foreignKeyName: "timeline_items_source_asset_id_fkey"
            columns: ["source_asset_id"]
            isOneToOne: false
            referencedRelation: "project_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_items_storyboard_node_id_fkey"
            columns: ["storyboard_node_id"]
            isOneToOne: false
            referencedRelation: "storyboard_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_items_sync_id_fkey"
            columns: ["sync_id"]
            isOneToOne: false
            referencedRelation: "performance_syncs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_items_vfx_profile_id_fkey"
            columns: ["vfx_profile_id"]
            isOneToOne: false
            referencedRelation: "style_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      timeline_manifests: {
        Row: {
          aspect_ratio: string | null
          created_at: string
          duration_frames: number | null
          export_status: Database["public"]["Enums"]["export_status"]
          frame_rate: number
          id: string
          manifest_json: NonNullable<Json>
          project_id: string
          resolution: string | null
          song_analysis_id: string | null
          title: string | null
          updated_at: string
          variation_id: string | null
          version_number: number
        }
        ComputedFields: never
        Insert: {
          aspect_ratio?: string | null
          created_at?: string
          duration_frames?: number | null
          export_status?: Database["public"]["Enums"]["export_status"]
          frame_rate?: number
          id?: string
          manifest_json?: NonNullable<Json>
          project_id: string
          resolution?: string | null
          song_analysis_id?: string | null
          title?: string | null
          updated_at?: string
          variation_id?: string | null
          version_number?: number
        }
        Update: {
          aspect_ratio?: string | null
          created_at?: string
          duration_frames?: number | null
          export_status?: Database["public"]["Enums"]["export_status"]
          frame_rate?: number
          id?: string
          manifest_json?: NonNullable<Json>
          project_id?: string
          resolution?: string | null
          song_analysis_id?: string | null
          title?: string | null
          updated_at?: string
          variation_id?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "timeline_manifests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_manifests_song_analysis_id_fkey"
            columns: ["song_analysis_id"]
            isOneToOne: false
            referencedRelation: "song_analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timeline_manifests_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      timeline_versions: {
        Row: {
          actor_name: string | null
          actor_type: string
          change_summary: string
          created_at: string
          id: string
          manifest_id: string
          manifest_json: NonNullable<Json>
          version_number: number
        }
        ComputedFields: never
        Insert: {
          actor_name?: string | null
          actor_type: string
          change_summary: string
          created_at?: string
          id?: string
          manifest_id: string
          manifest_json?: NonNullable<Json>
          version_number: number
        }
        Update: {
          actor_name?: string | null
          actor_type?: string
          change_summary?: string
          created_at?: string
          id?: string
          manifest_id?: string
          manifest_json?: NonNullable<Json>
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "timeline_versions_manifest_id_fkey"
            columns: ["manifest_id"]
            isOneToOne: false
            referencedRelation: "timeline_manifests"
            referencedColumns: ["id"]
          },
        ]
      }
      treatment_versions: {
        Row: {
          created_at: string
          id: string
          mood: string | null
          notes: string | null
          project_id: string
          replaced_by: string
          treatment_json: Json | null
          treatment_mode: string | null
          treatment_model: string | null
          treatment_text: string
          treatment_updated_at: string | null
          user_id: string
          variation_id: string | null
          visual_style: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mood?: string | null
          notes?: string | null
          project_id: string
          replaced_by?: string
          treatment_json?: Json | null
          treatment_mode?: string | null
          treatment_model?: string | null
          treatment_text?: string
          treatment_updated_at?: string | null
          user_id: string
          variation_id?: string | null
          visual_style?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          mood?: string | null
          notes?: string | null
          project_id?: string
          replaced_by?: string
          treatment_json?: Json | null
          treatment_mode?: string | null
          treatment_model?: string | null
          treatment_text?: string
          treatment_updated_at?: string | null
          user_id?: string
          variation_id?: string | null
          visual_style?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "treatment_versions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_versions_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      variation_scenes: {
        Row: {
          created_at: string
          end_seconds: number
          id: string
          name: string
          notes: string
          outfit_key: string | null
          project_id: string
          start_seconds: number
          updated_at: string
          user_id: string
          variation_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_seconds: number
          id?: string
          name: string
          notes?: string
          outfit_key?: string | null
          project_id: string
          start_seconds: number
          updated_at?: string
          user_id?: string
          variation_id: string
        }
        Update: {
          created_at?: string
          end_seconds?: number
          id?: string
          name?: string
          notes?: string
          outfit_key?: string | null
          project_id?: string
          start_seconds?: number
          updated_at?: string
          user_id?: string
          variation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "variation_scenes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variation_scenes_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
      video_projects: {
        Row: {
          active_variation_id: string | null
          artist_id: string | null
          aspect_ratio: string
          bpm: number | null
          color_palette: string[]
          created_at: string
          creative_exemplars: string[]
          default_blender_worker: string | null
          genre: string | null
          id: string
          lyrics: string | null
          mood: string | null
          notes: string | null
          song_structure_json: NonNullable<Json>
          song_title: string | null
          status: Database["public"]["Enums"]["project_status"]
          title: string
          treatment_json: NonNullable<Json>
          updated_at: string
          user_id: string
          visual_style: string | null
          wardrobe_notes: string | null
        }
        ComputedFields: never
        Insert: {
          active_variation_id?: string | null
          artist_id?: string | null
          aspect_ratio?: string
          bpm?: number | null
          color_palette?: string[]
          created_at?: string
          creative_exemplars?: string[]
          default_blender_worker?: string | null
          genre?: string | null
          id?: string
          lyrics?: string | null
          mood?: string | null
          notes?: string | null
          song_structure_json?: NonNullable<Json>
          song_title?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          title: string
          treatment_json?: NonNullable<Json>
          updated_at?: string
          user_id: string
          visual_style?: string | null
          wardrobe_notes?: string | null
        }
        Update: {
          active_variation_id?: string | null
          artist_id?: string | null
          aspect_ratio?: string
          bpm?: number | null
          color_palette?: string[]
          created_at?: string
          creative_exemplars?: string[]
          default_blender_worker?: string | null
          genre?: string | null
          id?: string
          lyrics?: string | null
          mood?: string | null
          notes?: string | null
          song_structure_json?: NonNullable<Json>
          song_title?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          title?: string
          treatment_json?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          visual_style?: string | null
          wardrobe_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "video_projects_active_variation_id_fkey"
            columns: ["active_variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_projects_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
        ]
      }
      video_variations: {
        Row: {
          archived: boolean
          created_at: string
          duplicated_from: string | null
          id: string
          mood: string | null
          name: string
          notes: string | null
          project_id: string
          shot_match_json: Json | null
          treatment_json: NonNullable<Json>
          updated_at: string
          user_id: string
          visual_style: string | null
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          created_at?: string
          duplicated_from?: string | null
          id?: string
          mood?: string | null
          name: string
          notes?: string | null
          project_id: string
          shot_match_json?: Json | null
          treatment_json?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          visual_style?: string | null
        }
        Update: {
          archived?: boolean
          created_at?: string
          duplicated_from?: string | null
          id?: string
          mood?: string | null
          name?: string
          notes?: string | null
          project_id?: string
          shot_match_json?: Json | null
          treatment_json?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          visual_style?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "video_variations_duplicated_from_fkey"
            columns: ["duplicated_from"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_variations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      writer_runs: {
        Row: {
          actual_cost_usd: number | null
          allocation_json: Json | null
          beats_json: Json | null
          clips_json: Json | null
          coverage_json: Json | null
          created_at: string
          error_text: string | null
          estimated_cost_usd: number | null
          finished_at: string | null
          id: string
          missing_json: Json | null
          mode: string
          model: string | null
          project_id: string
          shots_asked: number | null
          shots_written: number | null
          status: string
          treatment_chars: number | null
          treatment_fingerprint: string | null
          usage_json: Json | null
          user_id: string
          variation_id: string | null
        }
        ComputedFields: never
        Insert: {
          actual_cost_usd?: number | null
          allocation_json?: Json | null
          beats_json?: Json | null
          clips_json?: Json | null
          coverage_json?: Json | null
          created_at?: string
          error_text?: string | null
          estimated_cost_usd?: number | null
          finished_at?: string | null
          id?: string
          missing_json?: Json | null
          mode?: string
          model?: string | null
          project_id: string
          shots_asked?: number | null
          shots_written?: number | null
          status?: string
          treatment_chars?: number | null
          treatment_fingerprint?: string | null
          usage_json?: Json | null
          user_id: string
          variation_id?: string | null
        }
        Update: {
          actual_cost_usd?: number | null
          allocation_json?: Json | null
          beats_json?: Json | null
          clips_json?: Json | null
          coverage_json?: Json | null
          created_at?: string
          error_text?: string | null
          estimated_cost_usd?: number | null
          finished_at?: string | null
          id?: string
          missing_json?: Json | null
          mode?: string
          model?: string | null
          project_id?: string
          shots_asked?: number | null
          shots_written?: number | null
          status?: string
          treatment_chars?: number | null
          treatment_fingerprint?: string | null
          usage_json?: Json | null
          user_id?: string
          variation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "writer_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "writer_runs_variation_id_fkey"
            columns: ["variation_id"]
            isOneToOne: false
            referencedRelation: "video_variations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      avt_brand_file_status: {
        Row: {
          approval_status: Database["public"]["Enums"]["approval_status"] | null
          asset_id: string | null
          bytes: number | null
          file_role: string | null
          file_state: string | null
          filename: string | null
          project_id: string | null
          run_id: string | null
          run_key: string | null
          sha256: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "avt_brand_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      avt_brand_run_status: {
        Row: {
          archive_id: string | null
          archived_only_count: number | null
          expected_count: number | null
          matched_count: number | null
          media_to_file: Json | null
          missing_count: number | null
          missing_files: Json | null
          project_id: string | null
          recorded_at: string | null
          run_id: string | null
          run_key: string | null
          state: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "avt_brand_runs_archive_id_fkey"
            columns: ["archive_id"]
            isOneToOne: false
            referencedRelation: "avt_production_archives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avt_brand_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      approve_skill_method: {
        Args: {
          p_fendi_words: string
          p_instructed_at: string
          p_version_id: string
        }
        Returns: Json
      }
      approve_skill_override: {
        Args: {
          p_fendi_words: string
          p_instructed_at: string
          p_request_id: string
        }
        Returns: Json
      }
      avt_apply_skill_gate: {
        Args: {
          p_project_id: string
          p_settings: Json
          p_shot_id: string
          p_skill_version_id: string
          p_user_id: string
        }
        Returns: string
      }
      avt_brand_plan_v1: { Args: { p_spec: Json }; Returns: Json }
      avt_file_archived_media_v1: {
        Args: { p_name: string; p_project: string; p_run: string }
        Returns: string
      }
      avt_lookup_setting: {
        Args: { p_key: string; p_settings: Json }
        Returns: string
      }
      avt_method_diff: {
        Args: { p_method: Json; p_records: Json }
        Returns: Json
      }
      avt_read_production_archive: {
        Args: {
          p_archive_id: string
          p_length?: number
          p_offset: number
          p_project_id: string
        }
        Returns: Json
      }
      avt_record_generation_model: {
        Args: {
          p_backup_model?: string
          p_cut_key?: string
          p_cut_version?: string
          p_fendi_words?: string
          p_instructed_at?: string
          p_job_kind?: string
          p_model: string
          p_project_id: string
          p_section?: string
          p_shot_id?: string
          p_status?: string
          p_supersede?: boolean
        }
        Returns: Json
      }
      avt_record_shot_spec_correction: {
        Args: {
          p_cut_number: number
          p_field: string
          p_project_id: string
          p_scope_project?: boolean
          p_section?: string
          p_shot_id?: string
          p_shot_list_asset_id?: string
          p_slot?: string
          p_value: Json
          p_when: string
          p_who: string
          p_why: string
        }
        Returns: Json
      }
      avt_record_shot_spec_preflight: {
        Args: {
          p_caller: string
          p_model: string
          p_project_id: string
          p_prompt: string
          p_provider: string
          p_shot_spec_id: string
          p_spec_hash: string
        }
        Returns: Json
      }
      avt_record_shot_spec_review: {
        Args: {
          p_change: Json
          p_clip_asset_id: string
          p_items: Json
          p_notes: string
          p_project_id: string
          p_shot_spec_id: string
          p_spec_hash: string
        }
        Returns: Json
      }
      avt_register_brand_run: {
        Args: {
          p_archive_id?: string
          p_brief: Json
          p_files: Json
          p_project_id: string
          p_run_key: string
        }
        Returns: string
      }
      avt_request_credential: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      avt_save_brand_run_v1: {
        Args: {
          p_archive_id?: string
          p_files: Json
          p_project_id: string
          p_run_key: string
          p_spec: Json
        }
        Returns: Json
      }
      avt_skill_body_sha: {
        Args: {
          p_dependencies: Json
          p_evidence: Json
          p_examples: Json
          p_free_settings: Json
          p_instructions: string
          p_method_settings: Json
          p_supported_tools: Json
        }
        Returns: string
      }
      avt_skill_task: { Args: { p_settings: Json }; Returns: string }
      avt_upsert_shot_spec: {
        Args: {
          p_change: Json
          p_cut_number: number
          p_project_id: string
          p_shot_id: string
          p_shot_list_asset_id: string
          p_source_hash: string
          p_spec: Json
          p_spec_hash: string
        }
        Returns: Json
      }
      claim_edit_render: {
        Args: { p_worker: string }
        Returns: {
          assigned_worker: string | null
          attempts: number
          claimed_at: string | null
          cost_usd: number
          created_at: string
          duration_seconds: number | null
          effect_preset_id: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          input_asset_ids: string[]
          job_kind: string
          kind: string
          last_worker_id: string | null
          log_asset_id: string | null
          log_text: string
          output_asset_id: string | null
          output_asset_ids: string[]
          output_bucket: string | null
          output_path: string | null
          plan: NonNullable<Json>
          progress: number
          project_id: string | null
          sequence_id: string | null
          settings: NonNullable<Json>
          skill_version_id: string | null
          started_at: string | null
          status: string
          target_worker_id: string | null
          updated_at: string
          user_id: string
          worker_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "edit_renders"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_edit_render_kinds: {
        Args: {
          p_claim_id?: string
          p_kinds: string[]
          p_owner: string
          p_worker: string
        }
        Returns: {
          assigned_worker: string | null
          attempts: number
          claimed_at: string | null
          cost_usd: number
          created_at: string
          duration_seconds: number | null
          effect_preset_id: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          input_asset_ids: string[]
          job_kind: string
          kind: string
          last_worker_id: string | null
          log_asset_id: string | null
          log_text: string
          output_asset_id: string | null
          output_asset_ids: string[]
          output_bucket: string | null
          output_path: string | null
          plan: NonNullable<Json>
          progress: number
          project_id: string | null
          sequence_id: string | null
          settings: NonNullable<Json>
          skill_version_id: string | null
          started_at: string | null
          status: string
          target_worker_id: string | null
          updated_at: string
          user_id: string
          worker_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "edit_renders"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_provider_jobs: {
        Args: { p_limit?: number; p_user?: string }
        Returns: {
          created_at: string
          error_text: string | null
          external_job_id: string | null
          finalized_at: string | null
          id: string
          progress_claimed_at: string | null
          progress_failures: number
          progress_note: string | null
          project_id: string
          prompt_id: string | null
          provider: Database["public"]["Enums"]["provider_name"]
          request_payload_json: NonNullable<Json>
          response_payload_json: NonNullable<Json>
          result_asset_id: string | null
          status: Database["public"]["Enums"]["provider_job_status"]
          updated_at: string
          user_id: string
          variation_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "provider_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_machine_pairing_code: {
        Args: { p_code_sha256: string; p_credential_id?: string }
        Returns: Json
      }
      duplicate_variation: {
        Args: { p_name: string; p_source: string }
        Returns: string
      }
      file_mcp_asset: {
        Args: {
          p_approval_status: string
          p_asset_type: string
          p_assignment_notes: string
          p_file_url: string
          p_footage_role: string
          p_metadata_json: Json
          p_notes: string
          p_parent_asset_id: string
          p_project_id: string
          p_role: string
          p_shot_id: string
          p_slip_seconds: number
          p_sort_order: number
          p_source_in_seconds: number
          p_source_out_seconds: number
          p_source_tool: string
          p_variation_id: string
          p_version_number: number
        }
        Returns: Json
      }
      kick_provider_jobs: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      list_edit_workers: {
        Args: Record<PropertyKey, never>
        Returns: {
          cache_bytes: number
          cache_cap_bytes: number
          cache_reported_at: string
          capability_manifest: Json
          id: string
          label: string
          last_seen_at: string
          os_name: string
          tool_versions: Json
        }[]
      }
      lyric_lines_in_window: {
        Args: { p_end: number; p_project: string; p_start: number }
        Returns: {
          block: number | null
          confidence: number
          created_at: string
          end_seconds: number
          id: string
          line_index: number
          project_id: string
          section: string
          source: string
          start_seconds: number
          text: string
          updated_at: string
          user_id: string
          words_json: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "lyric_lines"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      normalize_blender_worker_id: { Args: { p_id: string }; Returns: string }
      publish_effect_preset: { Args: { p_preset_id: string }; Returns: Json }
      publish_skill_version: { Args: { p_version_id: string }; Returns: Json }
      putback_job: { Args: { p_id: string }; Returns: Json }
      queue_blender_job: {
        Args: {
          p_inputs: Json
          p_method_id: string
          p_preflight: Json
          p_project_id: string
          p_shot_id: string
          p_target_worker_id?: string
        }
        Returns: string
      }
      queue_clip_retime: {
        Args: {
          p_options?: Json
          p_project_id: string
          p_source_asset_id: string
        }
        Returns: string
      }
      queue_headless_render: {
        Args: { p_job: Json; p_project_id: string; p_target_worker_id?: string }
        Returns: string
      }
      queue_mask_in: {
        Args: {
          p_guide_id: string
          p_options?: Json
          p_plate_asset_id: string
          p_target_worker_id?: string
        }
        Returns: string
      }
      queue_putback_job: {
        Args: {
          p_original_asset_id: string
          p_preset: string
          p_project_id: string
          p_swap_asset_id: string
        }
        Returns: string
      }
      queue_set_build: {
        Args: {
          p_preview?: boolean
          p_set_id: string
          p_target_worker_id?: string
        }
        Returns: string
      }
      queue_shot_guide: {
        Args: { p_guide_id: string; p_target_worker_id?: string }
        Returns: string
      }
      queue_subject_3d_build: {
        Args: {
          p_front_asset_id: string
          p_name: string
          p_project_id: string
          p_view_asset_ids: string[]
        }
        Returns: string
      }
      queue_take_matte: {
        Args: {
          p_options?: Json
          p_project_id: string
          p_take_asset_id: string
        }
        Returns: string
      }
      queue_take_sync: {
        Args: {
          p_project_id: string
          p_song_asset_id: string
          p_take_asset_id: string
        }
        Returns: string
      }
      reap_stale_edit_renders: { Args: { p_minutes?: number }; Returns: number }
      reap_stale_jacket_inpaints: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      record_mcp_upload: {
        Args: {
          p_bucket: string
          p_bytes: number
          p_credential_id: string
          p_mode: string
          p_path: string
          p_sha256: string
        }
        Returns: string
      }
      record_mcp_write: {
        Args: {
          p_action: string
          p_credential_id: string
          p_subject_id: string
          p_subject_table: string
          p_summary: Json
          p_tool: string
        }
        Returns: string
      }
      record_skill_check: {
        Args: {
          p_check_key: string
          p_notes: string
          p_passed: boolean
          p_shot_id: string
          p_skill_version_id: string
        }
        Returns: string
      }
      record_skill_method_audit: {
        Args: {
          p_differed: Json
          p_matched: Json
          p_missing: Json
          p_result: string
          p_summary: string
          p_version_id: string
        }
        Returns: Json
      }
      register_edit_worker: {
        Args: {
          p_cache_cap: number
          p_label: string
          p_manifest: Json
          p_os: string
          p_secret: string
          p_tool_versions: Json
        }
        Returns: Json
      }
      report_worker_cache: {
        Args: {
          p_cache_bytes: number
          p_cache_cap: number
          p_report: Json
          p_worker_id: string
        }
        Returns: Json
      }
      request_skill_override: {
        Args: {
          p_reason: string
          p_shot_id: string
          p_skill_version_id: string
        }
        Returns: string
      }
      resolve_blender_target: {
        Args: {
          p_explicit: string
          p_guide_id?: string
          p_project_id: string
          p_set_id: string
        }
        Returns: string
      }
      save_built_set_plan: {
        Args: {
          p_name: string
          p_plan: Json
          p_project_id: string
          p_set_id: string
        }
        Returns: string
      }
      save_shot_guide: {
        Args: {
          p_guide_id: string
          p_name: string
          p_project_id: string
          p_spec: Json
        }
        Returns: string
      }
      set_default_blender_worker: {
        Args: { p_project_id: string; p_set_id?: string; p_worker_id: string }
        Returns: string
      }
      set_light_save: {
        Args: { p_light: Json; p_set_id: string }
        Returns: Json
      }
      storage_legacy_folder_access: {
        Args: { bucket: string; object_name: string }
        Returns: boolean
      }
      sync_effect_presets: {
        Args: { p_skill_version_id: string }
        Returns: Json
      }
      treatment_text_of: { Args: { j: Json }; Returns: string }
    }
    Enums: {
      approval_status: "pending" | "approved" | "rejected" | "archived"
      artist_asset_type:
        | "face_front"
        | "face_left"
        | "face_right"
        | "face_3q_left"
        | "face_3q_right"
        | "face_top"
        | "face_bottom"
        | "mouth_open"
        | "mouth_closed"
        | "expression"
        | "body"
        | "wardrobe"
        | "jewelry"
        | "tattoo"
        | "hair"
        | "other"
      export_status: "pending" | "building" | "complete" | "failed"
      export_type:
        | "premiere_ready"
        | "after_effects"
        | "full_package"
        | "approved_clips_only"
        | "review_pack"
        | "premiere"
        | "resolve"
        | "remotion"
      product_asset_role:
        | "design_concept"
        | "inspiration"
        | "mood_board"
        | "logo_placement_experiment"
        | "front"
        | "back"
        | "side"
        | "detail"
        | "on_model_reference"
        | "tech_flat_front"
        | "tech_flat_back"
        | "tech_flat_side"
        | "material_swatch"
        | "manufacturer_spec"
      product_slot:
        | "top"
        | "bottom"
        | "outerwear"
        | "footwear"
        | "accessory"
        | "dress"
      product_status: "concept" | "approved" | "in_production" | "archived"
      project_asset_type:
        | "reference_image"
        | "reference_video"
        | "audio"
        | "lyrics_doc"
        | "generated_still"
        | "generated_clip"
        | "edited_clip"
        | "premiere_export"
        | "ae_asset"
        | "lut"
        | "overlay"
        | "sfx"
        | "thumbnail"
        | "social_cutdown"
        | "other"
      project_status:
        | "draft"
        | "in_production"
        | "editing"
        | "complete"
        | "archived"
      prompt_template_category:
        | "text_to_video"
        | "image_to_video"
        | "lipsync"
        | "greenscreen"
        | "vfx"
        | "b_roll"
        | "transition"
        | "performance"
        | "universal"
      provider_job_status:
        | "queued"
        | "running"
        | "succeeded"
        | "failed"
        | "cancelled"
      provider_name:
        | "runway"
        | "veo"
        | "gemini"
        | "grok"
        | "higgsfield"
        | "pika"
        | "fal"
        | "openai"
        | "firefly"
        | "frame_io"
        | "manual"
        | "other"
      shot_priority: "low" | "normal" | "high" | "hero"
      shot_status:
        | "planned"
        | "generated"
        | "approved"
        | "rejected"
        | "needs_regen"
      shot_transition_type:
        | "cut"
        | "crossfade"
        | "fade_black"
        | "fade_white"
        | "whip_pan"
        | "glitch"
        | "flash"
      shot_type:
        | "performance"
        | "b_roll"
        | "narrative"
        | "vfx"
        | "transition"
        | "lyric_visual"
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
      approval_status: ["pending", "approved", "rejected", "archived"],
      artist_asset_type: [
        "face_front",
        "face_left",
        "face_right",
        "face_3q_left",
        "face_3q_right",
        "face_top",
        "face_bottom",
        "mouth_open",
        "mouth_closed",
        "expression",
        "body",
        "wardrobe",
        "jewelry",
        "tattoo",
        "hair",
        "other",
      ],
      export_status: ["pending", "building", "complete", "failed"],
      export_type: [
        "premiere_ready",
        "after_effects",
        "full_package",
        "approved_clips_only",
        "review_pack",
        "premiere",
        "resolve",
        "remotion",
      ],
      product_asset_role: [
        "design_concept",
        "inspiration",
        "mood_board",
        "logo_placement_experiment",
        "front",
        "back",
        "side",
        "detail",
        "on_model_reference",
        "tech_flat_front",
        "tech_flat_back",
        "tech_flat_side",
        "material_swatch",
        "manufacturer_spec",
      ],
      product_slot: [
        "top",
        "bottom",
        "outerwear",
        "footwear",
        "accessory",
        "dress",
      ],
      product_status: ["concept", "approved", "in_production", "archived"],
      project_asset_type: [
        "reference_image",
        "reference_video",
        "audio",
        "lyrics_doc",
        "generated_still",
        "generated_clip",
        "edited_clip",
        "premiere_export",
        "ae_asset",
        "lut",
        "overlay",
        "sfx",
        "thumbnail",
        "social_cutdown",
        "other",
      ],
      project_status: [
        "draft",
        "in_production",
        "editing",
        "complete",
        "archived",
      ],
      prompt_template_category: [
        "text_to_video",
        "image_to_video",
        "lipsync",
        "greenscreen",
        "vfx",
        "b_roll",
        "transition",
        "performance",
        "universal",
      ],
      provider_job_status: [
        "queued",
        "running",
        "succeeded",
        "failed",
        "cancelled",
      ],
      provider_name: [
        "runway",
        "veo",
        "gemini",
        "grok",
        "higgsfield",
        "pika",
        "fal",
        "openai",
        "firefly",
        "frame_io",
        "manual",
        "other",
      ],
      shot_priority: ["low", "normal", "high", "hero"],
      shot_status: [
        "planned",
        "generated",
        "approved",
        "rejected",
        "needs_regen",
      ],
      shot_transition_type: [
        "cut",
        "crossfade",
        "fade_black",
        "fade_white",
        "whip_pan",
        "glitch",
        "flash",
      ],
      shot_type: [
        "performance",
        "b_roll",
        "narrative",
        "vfx",
        "transition",
        "lyric_visual",
      ],
    },
  },
} as const
