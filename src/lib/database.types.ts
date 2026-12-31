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
      admins: {
        Row: {
          cree_le: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          user_id: string
        }
        Update: {
          cree_le?: string
          user_id?: string
        }
        Relationships: []
      }
      articles: {
        Row: {
          corps_md: string
          couverture_path: string | null
          cree_le: string
          id: string
          modifie_le: string
          pole: Database["public"]["Enums"]["pole"]
          publie_le: string | null
          resume: string
          rubrique: string | null
          slug: string
          statut: Database["public"]["Enums"]["statut_article"]
          titre: string
        }
        ComputedFields: never
        Insert: {
          corps_md?: string
          couverture_path?: string | null
          cree_le?: string
          id?: string
          modifie_le?: string
          pole: Database["public"]["Enums"]["pole"]
          publie_le?: string | null
          resume: string
          rubrique?: string | null
          slug: string
          statut?: Database["public"]["Enums"]["statut_article"]
          titre: string
        }
        Update: {
          corps_md?: string
          couverture_path?: string | null
          cree_le?: string
          id?: string
          modifie_le?: string
          pole?: Database["public"]["Enums"]["pole"]
          publie_le?: string | null
          resume?: string
          rubrique?: string | null
          slug?: string
          statut?: Database["public"]["Enums"]["statut_article"]
          titre?: string
        }
        Relationships: []
      }
      avis: {
        Row: {
          commande_id: string
          commentaire: string | null
          commune: string | null
          id: string
          jeton_hash: string
          note: number | null
          ouvert_le: string
          recu_le: string | null
          statut: Database["public"]["Enums"]["statut_avis"]
          transmis_le: string | null
        }
        ComputedFields: never
        Insert: {
          commande_id: string
          commentaire?: string | null
          commune?: string | null
          id?: string
          jeton_hash: string
          note?: number | null
          ouvert_le?: string
          recu_le?: string | null
          statut?: Database["public"]["Enums"]["statut_avis"]
          transmis_le?: string | null
        }
        Update: {
          commande_id?: string
          commentaire?: string | null
          commune?: string | null
          id?: string
          jeton_hash?: string
          note?: number | null
          ouvert_le?: string
          recu_le?: string | null
          statut?: Database["public"]["Enums"]["statut_avis"]
          transmis_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "avis_commande_id_fkey"
            columns: ["commande_id"]
            isOneToOne: true
            referencedRelation: "commandes"
            referencedColumns: ["id"]
          },
        ]
      }
      commande_lignes: {
        Row: {
          code_erp: string | null
          commande_id: string
          forme: string
          forme_id: string | null
          id: string
          prix_unitaire_fcfa: number | null
          produit: string
          quantite: number
          unite: string
        }
        ComputedFields: never
        Insert: {
          code_erp?: string | null
          commande_id: string
          forme: string
          forme_id?: string | null
          id?: string
          prix_unitaire_fcfa?: number | null
          produit: string
          quantite: number
          unite: string
        }
        Update: {
          code_erp?: string | null
          commande_id?: string
          forme?: string
          forme_id?: string | null
          id?: string
          prix_unitaire_fcfa?: number | null
          produit?: string
          quantite?: number
          unite?: string
        }
        Relationships: [
          {
            foreignKeyName: "commande_lignes_commande_id_fkey"
            columns: ["commande_id"]
            isOneToOne: false
            referencedRelation: "commandes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commande_lignes_forme_id_fkey"
            columns: ["forme_id"]
            isOneToOne: false
            referencedRelation: "produit_formes"
            referencedColumns: ["id"]
          },
        ]
      }
      commandes: {
        Row: {
          cle_envoi: string | null
          client_hash: string | null
          commentaire: string | null
          consentement: boolean
          cree_le: string
          date_souhaitee: string | null
          id: string
          ip_hash: string | null
          mode: Database["public"]["Enums"]["mode_remise"]
          modifie_le: string
          nom: string
          note_interne: string | null
          numero: string
          prix_a_confirmer: boolean
          provenance: string | null
          quartier: string | null
          ref_erp: string | null
          statut: Database["public"]["Enums"]["statut_commande"]
          telephone: string
          total_estime_fcfa: number
          transmise_le: string | null
        }
        ComputedFields: never
        Insert: {
          cle_envoi?: string | null
          client_hash?: string | null
          commentaire?: string | null
          consentement: boolean
          cree_le?: string
          date_souhaitee?: string | null
          id?: string
          ip_hash?: string | null
          mode: Database["public"]["Enums"]["mode_remise"]
          modifie_le?: string
          nom: string
          note_interne?: string | null
          numero: string
          prix_a_confirmer?: boolean
          provenance?: string | null
          quartier?: string | null
          ref_erp?: string | null
          statut?: Database["public"]["Enums"]["statut_commande"]
          telephone: string
          total_estime_fcfa?: number
          transmise_le?: string | null
        }
        Update: {
          cle_envoi?: string | null
          client_hash?: string | null
          commentaire?: string | null
          consentement?: boolean
          cree_le?: string
          date_souhaitee?: string | null
          id?: string
          ip_hash?: string | null
          mode?: Database["public"]["Enums"]["mode_remise"]
          modifie_le?: string
          nom?: string
          note_interne?: string | null
          numero?: string
          prix_a_confirmer?: boolean
          provenance?: string | null
          quartier?: string | null
          ref_erp?: string | null
          statut?: Database["public"]["Enums"]["statut_commande"]
          telephone?: string
          total_estime_fcfa?: number
          transmise_le?: string | null
        }
        Relationships: []
      }
      demandes: {
        Row: {
          consentement: boolean
          cree_le: string
          description: string
          email: string | null
          id: string
          ip_hash: string | null
          nom: string
          note_interne: string | null
          objet: string
          page_origine: string | null
          piece_jointe_path: string | null
          pole: Database["public"]["Enums"]["pole"]
          statut: Database["public"]["Enums"]["statut_demande"]
          telephone: string
        }
        ComputedFields: never
        Insert: {
          consentement: boolean
          cree_le?: string
          description: string
          email?: string | null
          id?: string
          ip_hash?: string | null
          nom: string
          note_interne?: string | null
          objet: string
          page_origine?: string | null
          piece_jointe_path?: string | null
          pole: Database["public"]["Enums"]["pole"]
          statut?: Database["public"]["Enums"]["statut_demande"]
          telephone: string
        }
        Update: {
          consentement?: boolean
          cree_le?: string
          description?: string
          email?: string | null
          id?: string
          ip_hash?: string | null
          nom?: string
          note_interne?: string | null
          objet?: string
          page_origine?: string | null
          piece_jointe_path?: string | null
          pole?: Database["public"]["Enums"]["pole"]
          statut?: Database["public"]["Enums"]["statut_demande"]
          telephone?: string
        }
        Relationships: []
      }
      erp_echanges: {
        Row: {
          a_publier_le: string | null
          fiches_le: string | null
          id: boolean
        }
        ComputedFields: never
        Insert: {
          a_publier_le?: string | null
          fiches_le?: string | null
          id?: boolean
        }
        Update: {
          a_publier_le?: string | null
          fiches_le?: string | null
          id?: boolean
        }
        Relationships: []
      }
      erp_formes: {
        Row: {
          creee: boolean
          forme_id: string
          recu: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          creee: boolean
          forme_id: string
          recu?: NonNullable<Json>
        }
        Update: {
          creee?: boolean
          forme_id?: string
          recu?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "erp_formes_forme_id_fkey"
            columns: ["forme_id"]
            isOneToOne: true
            referencedRelation: "produit_formes"
            referencedColumns: ["id"]
          },
        ]
      }
      erp_produits: {
        Row: {
          cle: string
          produit_id: string
          recu: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cle: string
          produit_id: string
          recu?: NonNullable<Json>
        }
        Update: {
          cle?: string
          produit_id?: string
          recu?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "erp_produits_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: true
            referencedRelation: "produits"
            referencedColumns: ["id"]
          },
        ]
      }
      familles_produits: {
        Row: {
          id: string
          nom: string
          ordre: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          nom: string
          ordre?: number
          slug: string
        }
        Update: {
          id?: string
          nom?: string
          ordre?: number
          slug?: string
        }
        Relationships: []
      }
      offres_consulting: {
        Row: {
          cree_le: string
          description: string | null
          id: string
          mise_en_avant: boolean
          modifie_le: string
          nom: string
          ordre: number
          periodicite: string
          prestations: string[]
          tarif_fcfa: number | null
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          description?: string | null
          id?: string
          mise_en_avant?: boolean
          modifie_le?: string
          nom: string
          ordre?: number
          periodicite?: string
          prestations?: string[]
          tarif_fcfa?: number | null
          visible?: boolean
        }
        Update: {
          cree_le?: string
          description?: string | null
          id?: string
          mise_en_avant?: boolean
          modifie_le?: string
          nom?: string
          ordre?: number
          periodicite?: string
          prestations?: string[]
          tarif_fcfa?: number | null
          visible?: boolean
        }
        Relationships: []
      }
      produit_formes: {
        Row: {
          code_erp: string | null
          cree_le: string
          disponibilite: Database["public"]["Enums"]["disponibilite_produit"]
          id: string
          modifie_le: string
          nom: string
          ordre: number
          photo_path: string | null
          prix_fcfa: number | null
          produit_id: string
          synchronise_le: string | null
          unite: string
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          code_erp?: string | null
          cree_le?: string
          disponibilite?: Database["public"]["Enums"]["disponibilite_produit"]
          id?: string
          modifie_le?: string
          nom: string
          ordre?: number
          photo_path?: string | null
          prix_fcfa?: number | null
          produit_id: string
          synchronise_le?: string | null
          unite?: string
          visible?: boolean
        }
        Update: {
          code_erp?: string | null
          cree_le?: string
          disponibilite?: Database["public"]["Enums"]["disponibilite_produit"]
          id?: string
          modifie_le?: string
          nom?: string
          ordre?: number
          photo_path?: string | null
          prix_fcfa?: number | null
          produit_id?: string
          synchronise_le?: string | null
          unite?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "produit_formes_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "produits"
            referencedColumns: ["id"]
          },
        ]
      }
      produits: {
        Row: {
          conditionnement: string | null
          cree_le: string
          description: string | null
          famille_id: string
          id: string
          modifie_le: string
          nom: string
          ordre: number
          photo_path: string | null
          prix_fcfa: number | null
          slug: string
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          conditionnement?: string | null
          cree_le?: string
          description?: string | null
          famille_id: string
          id?: string
          modifie_le?: string
          nom: string
          ordre?: number
          photo_path?: string | null
          prix_fcfa?: number | null
          slug: string
          visible?: boolean
        }
        Update: {
          conditionnement?: string | null
          cree_le?: string
          description?: string | null
          famille_id?: string
          id?: string
          modifie_le?: string
          nom?: string
          ordre?: number
          photo_path?: string | null
          prix_fcfa?: number | null
          slug?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "produits_famille_id_fkey"
            columns: ["famille_id"]
            isOneToOne: false
            referencedRelation: "familles_produits"
            referencedColumns: ["id"]
          },
        ]
      }
      promotions: {
        Row: {
          cree_le: string
          date_debut: string
          date_fin: string
          description: string | null
          id: string
          modifie_le: string
          prix_promo_fcfa: number | null
          produit_id: string | null
          titre: string
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          date_debut: string
          date_fin: string
          description?: string | null
          id?: string
          modifie_le?: string
          prix_promo_fcfa?: number | null
          produit_id?: string | null
          titre: string
          visible?: boolean
        }
        Update: {
          cree_le?: string
          date_debut?: string
          date_fin?: string
          description?: string | null
          id?: string
          modifie_le?: string
          prix_promo_fcfa?: number | null
          produit_id?: string | null
          titre?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "promotions_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "produits"
            referencedColumns: ["id"]
          },
        ]
      }
      publications: {
        Row: {
          demandee_le: string
          demandee_par: string | null
          id: string
          message: string | null
          reussie: boolean
        }
        ComputedFields: never
        Insert: {
          demandee_le?: string
          demandee_par?: string | null
          id?: string
          message?: string | null
          reussie: boolean
        }
        Update: {
          demandee_le?: string
          demandee_par?: string | null
          id?: string
          message?: string | null
          reussie?: boolean
        }
        Relationships: []
      }
      solutions: {
        Row: {
          captures: string[]
          captures_legendes: string[]
          cree_le: string
          fonctionnalites: string[]
          id: string
          logo_path: string | null
          mise_en_avant: boolean
          modifie_le: string
          nom: string
          ordre: number
          pole: Database["public"]["Enums"]["pole"]
          probleme: string | null
          publie: boolean
          resume: string
          slug: string
          type: Database["public"]["Enums"]["type_solution"]
        }
        ComputedFields: never
        Insert: {
          captures?: string[]
          captures_legendes?: string[]
          cree_le?: string
          fonctionnalites?: string[]
          id?: string
          logo_path?: string | null
          mise_en_avant?: boolean
          modifie_le?: string
          nom: string
          ordre?: number
          pole?: Database["public"]["Enums"]["pole"]
          probleme?: string | null
          publie?: boolean
          resume: string
          slug: string
          type?: Database["public"]["Enums"]["type_solution"]
        }
        Update: {
          captures?: string[]
          captures_legendes?: string[]
          cree_le?: string
          fonctionnalites?: string[]
          id?: string
          logo_path?: string | null
          mise_en_avant?: boolean
          modifie_le?: string
          nom?: string
          ordre?: number
          pole?: Database["public"]["Enums"]["pole"]
          probleme?: string | null
          publie?: boolean
          resume?: string
          slug?: string
          type?: Database["public"]["Enums"]["type_solution"]
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      avis_enregistrer: {
        Args: { p_commentaire: string; p_jeton_hash: string; p_note: number }
        Returns: string
      }
      avis_lire: { Args: { p_jeton_hash: string }; Returns: Json }
      client_de_commande: { Args: { p_client_hash: string }; Returns: Json }
      commune_de: { Args: { p_quartier: string }; Returns: string }
      enregistrer_commande: {
        Args: {
          p_cle_envoi?: string
          p_client_hash?: string
          p_commentaire: string
          p_consentement: boolean
          p_date_souhaitee?: string
          p_ip_hash: string
          p_lignes: Json
          p_mode: Database["public"]["Enums"]["mode_remise"]
          p_nom: string
          p_provenance?: string
          p_quartier: string
          p_telephone: string
        }
        Returns: Json
      }
      erp_empreinte_catalogue: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      erp_mettre_en_vente: { Args: { p_forme_id: string }; Returns: string }
      erp_place_photo: {
        Args: { p_empreinte: string; p_forme_id: string }
        Returns: string
      }
      erp_suivre: {
        Args: { p_actuel: string; p_nouveau: string; p_recu: string }
        Returns: string
      }
      est_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      liaison_accuser_avis: { Args: { p_numero: string }; Returns: string }
      liaison_accuser_commande: {
        Args: { p_numero: string; p_ref_erp: string }
        Returns: string
      }
      liaison_changer_statut: {
        Args: {
          p_numero: string
          p_statut: Database["public"]["Enums"]["statut_commande"]
        }
        Returns: string
      }
      liaison_enregistrer_photo: {
        Args: { p_chemin: string; p_code: string; p_empreinte: string }
        Returns: string
      }
      liaison_lire_avis: { Args: Record<PropertyKey, never>; Returns: Json }
      liaison_lire_commandes: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      liaison_lire_rayons: { Args: Record<PropertyKey, never>; Returns: Json }
      liaison_ouvrir_avis: {
        Args: { p_jeton_hash: string; p_numero: string }
        Returns: string
      }
      liaison_publication_attendue: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      liaison_publier_fiches: {
        Args: { p_emis_le: string; p_fiches: Json }
        Returns: Json
      }
      liaison_publier_produits: {
        Args: { p_emis_le: string; p_produits: Json }
        Returns: Json
      }
      liaison_regler_avis: {
        Args: {
          p_numero: string
          p_statut: Database["public"]["Enums"]["statut_avis"]
        }
        Returns: string
      }
      resume_avis: { Args: Record<PropertyKey, never>; Returns: Json }
    }
    Enums: {
      disponibilite_produit: "disponible" | "stock_limite" | "sur_commande"
      mode_remise: "livraison" | "retrait"
      pole: "consulting" | "distribution" | "technologie" | "groupe"
      statut_article: "brouillon" | "publie"
      statut_avis: "attente" | "publie" | "refuse" | "essai"
      statut_commande:
        | "recue"
        | "confirmee"
        | "en_preparation"
        | "livree"
        | "annulee"
      statut_demande: "nouvelle" | "traitee" | "convertie"
      type_solution:
        | "logiciel"
        | "site_web"
        | "reseau"
        | "videosurveillance"
        | "mission"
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
      disponibilite_produit: ["disponible", "stock_limite", "sur_commande"],
      mode_remise: ["livraison", "retrait"],
      pole: ["consulting", "distribution", "technologie", "groupe"],
      statut_article: ["brouillon", "publie"],
      statut_avis: ["attente", "publie", "refuse", "essai"],
      statut_commande: [
        "recue",
        "confirmee",
        "en_preparation",
        "livree",
        "annulee",
      ],
      statut_demande: ["nouvelle", "traitee", "convertie"],
      type_solution: [
        "logiciel",
        "site_web",
        "reseau",
        "videosurveillance",
        "mission",
      ],
    },
  },
} as const
