-- =============================================================================
-- Veterinary Knowledge Base — pgvector Schema
-- =============================================================================
-- Tables: veterinary_cards, veterinary_chunks
-- Supports hybrid vector + keyword search for the Farm-Aid diagnostic RAG engine
-- =============================================================================

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- =============================================================================
-- TABLE: veterinary_cards
-- Stores full disease and procedure cards
-- =============================================================================
CREATE TABLE IF NOT EXISTS veterinary_cards (
    id                  VARCHAR(100) PRIMARY KEY,       -- card.id (slug)
    card_type           VARCHAR(20)  NOT NULL,         -- 'disease' | 'procedure'
    name                TEXT         NOT NULL,         -- card.name or card.title
    species             TEXT[]       DEFAULT '{}',     -- affected species
    category            VARCHAR(40),                   -- disease category (disease only)
    clinical_signs      JSONB        DEFAULT '[]',     -- array of clinical sign strings
    visual_lesions      JSONB        DEFAULT '[]',     -- array of {bodySite, description, colour, pattern}
    physical_exam_checks JSONB       DEFAULT '[]',     -- array of {check, whyItMatters}
    differential_diagnoses JSONB    DEFAULT '[]',     -- array of {diseaseId, discriminatingFeature}
    treatment           JSONB        DEFAULT '{}',     -- {firstLine, supportive, vetOnly, withdrawalNote}
    prevention          JSONB        DEFAULT '[]',     -- array of prevention strings
    biosecurity_alert   JSONB        DEFAULT '{}',     -- {notifiable, zoonotic, isolateImmediately, instructions}
    red_flags           JSONB        DEFAULT '[]',     -- array of red flag strings
    farmer_action_card_ids JSONB     DEFAULT '[]',     -- array of procedure card IDs
    source_citations    JSONB        DEFAULT '[]',     -- array of {document, section, pageRange}
    -- Procedure-specific fields
    purpose             TEXT,                          -- procedure purpose
    equipment           JSONB        DEFAULT '[]',     -- procedure equipment list
    steps               JSONB        DEFAULT '[]',     -- procedure steps
    safety_warnings     JSONB        DEFAULT '[]',     -- procedure safety warnings
    complications       JSONB        DEFAULT '[]',     -- procedure complications
    vet_required_when   JSONB        DEFAULT '[]',     -- procedure vet-required conditions
    -- Metadata
    version             VARCHAR(20)  DEFAULT '1.0.0',
    created_at          TIMESTAMP    DEFAULT NOW(),
    updated_at          TIMESTAMP    DEFAULT NOW(),

    -- Constraints
    CONSTRAINT chk_card_type CHECK (card_type IN ('disease', 'procedure')),
    CONSTRAINT chk_card_name_not_empty CHECK (LENGTH(TRIM(name)) > 0)
);

-- Indexes on veterinary_cards
CREATE INDEX IF NOT EXISTS idx_cards_card_type      ON veterinary_cards (card_type);
CREATE INDEX IF NOT EXISTS idx_cards_category       ON veterinary_cards (category);
CREATE INDEX IF NOT EXISTS idx_cards_species        ON veterinary_cards USING GIN (species);
CREATE INDEX IF NOT EXISTS idx_cards_name_trgm      ON veterinary_cards USING GIN (name gin_trgm_ops);  -- requires pg_trgm
CREATE INDEX IF NOT EXISTS idx_cards_notifiable     ON veterinary_cards ((biosecurity_alert->>'notifiable')::boolean) WHERE card_type = 'disease';
CREATE INDEX IF NOT EXISTS idx_cards_zoonotic       ON veterinary_cards ((biosecurity_alert->>'zoonotic')::boolean) WHERE card_type = 'disease';
CREATE INDEX IF NOT EXISTS idx_cards_visual_lesions ON veterinary_cards USING GIN (visual_lesions);
CREATE INDEX IF NOT EXISTS idx_cards_source_docs    ON veterinary_cards USING GIN ((source_citations->'document'));

-- Full-text search index on card name and clinical signs
ALTER TABLE veterinary_cards
    ADD COLUMN IF NOT EXISTS search_vector tsvector
    GENERATED ALWAYS AS (
        setweight(to_tsvector('english', COALESCE(name, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(category, '')), 'B') ||
        setweight(to_tsvector('english', COALESCE(clinical_signs::text, '')), 'C') ||
        setweight(to_tsvector('english', COALESCE(visual_lesions::text, '')), 'C') ||
        setweight(to_tsvector('english', COALESCE(treatment::text, '')), 'C')
    ) STORED;

CREATE INDEX IF NOT EXISTS idx_cards_fts ON veterinary_cards USING GIN (search_vector);

-- =============================================================================
-- TABLE: veterinary_chunks
-- Stores text chunks with vector embeddings for RAG retrieval
-- =============================================================================
CREATE TABLE IF NOT EXISTS veterinary_chunks (
    id                  VARCHAR(150) PRIMARY KEY,       -- chunk.id (e.g. "cardId_summary")
    card_id             VARCHAR(100) NOT NULL,         -- FK to veterinary_cards.id
    card_type           VARCHAR(20)  NOT NULL,         -- 'disease' | 'procedure'
    chunk_type          VARCHAR(30)  NOT NULL,         -- 'summary', 'visual_lesions', 'clinical_signs', 'treatment', 'biosecurity_alert', 'steps'
    text                TEXT         NOT NULL,         -- chunk text content
    metadata            JSONB        DEFAULT '{}',     -- {species, category, diseaseName, source, ...}
    embedding           VECTOR(768),                   -- embedding vector (768 dims)
    created_at          TIMESTAMP    DEFAULT NOW(),

    -- Constraints
    CONSTRAINT fk_chunks_card FOREIGN KEY (card_id) REFERENCES veterinary_cards (id) ON DELETE CASCADE,
    CONSTRAINT chk_chunk_card_type CHECK (card_type IN ('disease', 'procedure')),
    CONSTRAINT chk_chunk_type CHECK (chunk_type IN (
        'summary', 'visual_lesions', 'clinical_signs', 'treatment',
        'biosecurity_alert', 'steps'
    ))
);

-- Indexes on veterinary_chunks
CREATE INDEX IF NOT EXISTS idx_chunks_card_id    ON veterinary_chunks (card_id);
CREATE INDEX IF NOT EXISTS idx_chunks_card_type  ON veterinary_chunks (card_type);
CREATE INDEX IF NOT EXISTS idx_chunks_chunk_type ON veterinary_chunks (chunk_type);
CREATE INDEX IF NOT EXISTS idx_chunks_metadata   ON veterinary_chunks USING GIN (metadata);

-- Vector similarity index (IVFFlat for cosine distance)
-- Adjust 'lists' based on data size: lists ≈ rows / 1000 for < 1M rows
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_ivfflat
    ON veterinary_chunks USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 100);

-- Full-text search index on chunk text
ALTER TABLE veterinary_chunks
    ADD COLUMN IF NOT EXISTS search_vector tsvector
    GENERATED ALWAYS AS (
        setweight(to_tsvector('english', COALESCE(text, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(metadata::text, '')), 'B')
    ) STORED;

CREATE INDEX IF NOT EXISTS idx_chunks_fts ON veterinary_chunks USING GIN (search_vector);

-- =============================================================================
-- HYBRID SEARCH FUNCTION
-- Combines vector similarity + keyword (BM25/tsvector) ranking
-- =============================================================================
CREATE OR REPLACE FUNCTION veterinary_hybrid_search(
    query_text        TEXT,
    query_embedding   VECTOR(768),
    species_filter    TEXT[]    DEFAULT NULL,
    chunk_types_filter TEXT[]   DEFAULT NULL,
    card_type_filter  VARCHAR   DEFAULT NULL,
    match_threshold   FLOAT     DEFAULT 0.2,
    match_count       INT       DEFAULT 10
)
RETURNS TABLE (
    id              VARCHAR,
    card_id         VARCHAR,
    card_type       VARCHAR,
    chunk_type      VARCHAR,
    text            TEXT,
    metadata        JSONB,
    vector_score    FLOAT,
    keyword_score   FLOAT,
    combined_score  FLOAT
)
LANGUAGE sql STABLE
AS $$
    WITH vector_hits AS (
        SELECT
            vc.id,
            vc.card_id,
            vc.card_type,
            vc.chunk_type,
            vc.text,
            vc.metadata,
            1 - (vc.embedding <=> query_embedding) AS vector_score
        FROM veterinary_chunks vc
        WHERE
            (species_filter IS NULL OR vc.metadata->'species' @> species_filter::jsonb)
            AND (chunk_types_filter IS NULL OR vc.chunk_type = ANY(chunk_types_filter))
            AND (card_type_filter IS NULL OR vc.card_type = card_type_filter)
            AND 1 - (vc.embedding <=> query_embedding) >= match_threshold
        ORDER BY vector_score DESC
        LIMIT match_count * 3
    ),
    keyword_hits AS (
        SELECT
            vc.id,
            ts_rank_cd(vc.search_vector, plainto_tsquery('english', query_text)) AS keyword_score
        FROM veterinary_chunks vc
        WHERE
            vc.search_vector @@ plainto_tsquery('english', query_text)
            AND (species_filter IS NULL OR vc.metadata->'species' @> species_filter::jsonb)
            AND (chunk_types_filter IS NULL OR vc.chunk_type = ANY(chunk_types_filter))
            AND (card_type_filter IS NULL OR vc.card_type = card_type_filter)
        ORDER BY keyword_score DESC
        LIMIT match_count * 3
    ),
    combined AS (
        SELECT
            COALESCE(v.id, k.id) AS id,
            v.card_id,
            v.card_type,
            v.chunk_type,
            v.text,
            v.metadata,
            COALESCE(v.vector_score, 0) AS vector_score,
            COALESCE(k.keyword_score, 0) AS keyword_score,
            -- Weighted combination: 60% vector + 40% keyword
            (COALESCE(v.vector_score, 0) * 0.6 + COALESCE(k.keyword_score, 0) * 0.4) AS combined_score
        FROM vector_hits v
        FULL OUTER JOIN keyword_hits k ON v.id = k.id
    )
    SELECT
        c.id,
        c.card_id,
        c.card_type,
        c.chunk_type,
        c.text,
        c.metadata,
        c.vector_score,
        c.keyword_score,
        c.combined_score
    FROM combined c
    ORDER BY c.combined_score DESC
    LIMIT match_count;
$$;

-- =============================================================================
-- KEYWORD-ONLY SEARCH FUNCTION (fallback when no embedding available)
-- =============================================================================
CREATE OR REPLACE FUNCTION veterinary_keyword_search(
    query_text         TEXT,
    species_filter     TEXT[]  DEFAULT NULL,
    chunk_types_filter TEXT[]  DEFAULT NULL,
    card_type_filter   VARCHAR DEFAULT NULL,
    match_count        INT     DEFAULT 10
)
RETURNS TABLE (
    id              VARCHAR,
    card_id         VARCHAR,
    card_type       VARCHAR,
    chunk_type      VARCHAR,
    text            TEXT,
    metadata        JSONB,
    rank            FLOAT
)
LANGUAGE sql STABLE
AS $$
    SELECT
        vc.id,
        vc.card_id,
        vc.card_type,
        vc.chunk_type,
        vc.text,
        vc.metadata,
        ts_rank_cd(vc.search_vector, plainto_tsquery('english', query_text)) AS rank
    FROM veterinary_chunks vc
    WHERE
        vc.search_vector @@ plainto_tsquery('english', query_text)
        AND (species_filter IS NULL OR vc.metadata->'species' @> species_filter::jsonb)
        AND (chunk_types_filter IS NULL OR vc.chunk_type = ANY(chunk_types_filter))
        AND (card_type_filter IS NULL OR vc.card_type = card_type_filter)
    ORDER BY rank DESC
    LIMIT match_count;
$$;

-- =============================================================================
-- CARD SEARCH FUNCTION (keyword search on full cards)
-- =============================================================================
CREATE OR REPLACE FUNCTION search_veterinary_cards(
    query_text       TEXT,
    species_filter   TEXT[]  DEFAULT NULL,
    category_filter  VARCHAR DEFAULT NULL,
    card_type_filter VARCHAR DEFAULT NULL,
    notifiable_only  BOOLEAN DEFAULT FALSE,
    zoonotic_only    BOOLEAN DEFAULT FALSE,
    match_count      INT     DEFAULT 20
)
RETURNS TABLE (
    id              VARCHAR,
    card_type       VARCHAR,
    name            TEXT,
    species         TEXT[],
    category        VARCHAR,
    rank            FLOAT
)
LANGUAGE sql STABLE
AS $$
    SELECT
        vc.id,
        vc.card_type,
        vc.name,
        vc.species,
        vc.category,
        ts_rank_cd(vc.search_vector, plainto_tsquery('english', query_text)) AS rank
    FROM veterinary_cards vc
    WHERE
        vc.search_vector @@ plainto_tsquery('english', query_text)
        AND (species_filter IS NULL OR vc.species @> species_filter)
        AND (category_filter IS NULL OR vc.category = category_filter)
        AND (card_type_filter IS NULL OR vc.card_type = card_type_filter)
        AND (NOT notifiable_only OR (vc.biosecurity_alert->>'notifiable')::boolean = TRUE)
        AND (NOT zoonotic_only OR (vc.biosecurity_alert->>'zoonotic')::boolean = TRUE)
    ORDER BY rank DESC
    LIMIT match_count;
$$;

-- =============================================================================
-- STATISTICS VIEW
-- =============================================================================
CREATE OR REPLACE VIEW veterinary_kb_stats AS
SELECT
    (SELECT COUNT(*) FROM veterinary_cards WHERE card_type = 'disease') AS disease_cards,
    (SELECT COUNT(*) FROM veterinary_cards WHERE card_type = 'procedure') AS procedure_cards,
    (SELECT COUNT(*) FROM veterinary_chunks) AS total_chunks,
    (SELECT COUNT(*) FROM veterinary_cards WHERE card_type = 'disease' AND (biosecurity_alert->>'notifiable')::boolean = TRUE) AS notifiable_diseases,
    (SELECT COUNT(*) FROM veterinary_cards WHERE card_type = 'disease' AND (biosecurity_alert->>'zoonotic')::boolean = TRUE) AS zoonotic_diseases,
    (SELECT COUNT(*) FROM veterinary_cards WHERE card_type = 'disease' AND jsonb_array_length(visual_lesions) > 0) AS diseases_with_visual_lesions,
    (SELECT COUNT(*) FROM veterinary_cards WHERE card_type = 'disease' AND jsonb_array_length(farmer_action_card_ids) > 0) AS diseases_linked_to_procedures;

-- =============================================================================
-- TRIGGER: auto-update updated_at
-- =============================================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cards_updated_at
    BEFORE UPDATE ON veterinary_cards
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =============================================================================
-- BULK INSERT TEMPLATE
-- Use this to load data from veterinaryKnowledgeBase.json:
--
--   INSERT INTO veterinary_cards (id, card_type, name, species, category,
--       clinical_signs, visual_lesions, physical_exam_checks,
--       differential_diagnoses, treatment, prevention, biosecurity_alert,
--       red_flags, farmer_action_card_ids, source_citations,
--       purpose, equipment, steps, safety_warnings, complications,
--       vet_required_when)
--   VALUES (...);
--
--   INSERT INTO veterinary_chunks (id, card_id, card_type, chunk_type,
--       text, metadata, embedding)
--   VALUES (...);
--
-- For embeddings, run the Node embedding generation:
--   node scripts/generateEmbeddings.js --input data/processed/veterinaryChunks.json
-- =============================================================================