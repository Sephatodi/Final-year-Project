-- Veterinary Knowledge Base Tables
-- ================================
-- Stores structured disease cards and vector embeddings for RAG retrieval

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Full disease cards table (structured JSON from parsing)
CREATE TABLE IF NOT EXISTS veterinary_cards (
    card_id UUID PRIMARY KEY,
    source_document VARCHAR(100) NOT NULL,
    source_section VARCHAR(200) NOT NULL,
    source_page_range VARCHAR(50),
    disease_name VARCHAR(200) NOT NULL,
    disease_name_setswana VARCHAR(200),
    synonyms TEXT[],
    species TEXT[] NOT NULL,
    causative_agent JSONB,
    clinical_signs JSONB,
    visual_lesions JSONB,
    differential_diagnoses JSONB,
    diagnostic_approach JSONB,
    treatment_control JSONB,
    biosecurity_alert JSONB,
    farmer_action_cards JSONB,
    seasonal_risk_factors JSONB,
    tags TEXT[],
    version INTEGER DEFAULT 1,
    last_reviewed DATE,
    reviewed_by VARCHAR(200),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Vector chunks table for hybrid search
CREATE TABLE IF NOT EXISTS veterinary_chunks (
    id UUID PRIMARY KEY,
    card_id UUID NOT NULL REFERENCES veterinary_cards(card_id) ON DELETE CASCADE,
    chunk_type VARCHAR(50) NOT NULL,
    text TEXT NOT NULL,
    metadata JSONB NOT NULL,
    embedding vector(768),
    created_at TIMESTAMP DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_veterinary_cards_species ON veterinary_cards USING GIN (species);
CREATE INDEX IF NOT EXISTS idx_veterinary_cards_tags ON veterinary_cards USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_veterinary_cards_disease_name ON veterinary_cards (disease_name);
CREATE INDEX IF NOT EXISTS idx_veterinary_cards_source ON veterinary_cards (source_document);
CREATE INDEX IF NOT EXISTS idx_veterinary_cards_notifiable ON veterinary_cards ((biosecurity_alert->>'isNotifiable')::boolean);

CREATE INDEX IF NOT EXISTS idx_veterinary_chunks_card_id ON veterinary_chunks (card_id);
CREATE INDEX IF NOT EXISTS idx_veterinary_chunks_type ON veterinary_chunks (chunk_type);
CREATE INDEX IF NOT EXISTS idx_veterinary_chunks_metadata_species ON veterinary_chunks USING GIN ((metadata->'species'));
CREATE INDEX IF NOT EXISTS idx_veterinary_chunks_metadata_source ON veterinary_chunks ((metadata->>'source'));

-- Vector similarity index (adjust lists based on data size)
CREATE INDEX IF NOT EXISTS idx_veterinary_chunks_embedding
    ON veterinary_chunks USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 100);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_veterinary_cards_updated_at ON veterinary_cards;
CREATE TRIGGER update_veterinary_cards_updated_at
    BEFORE UPDATE ON veterinary_cards
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Full-text search index on card content
ALTER TABLE veterinary_cards
    ADD COLUMN IF NOT EXISTS search_vector tsvector
    GENERATED ALWAYS AS (
        setweight(to_tsvector('english', coalesce(disease_name, '')), 'A') ||
        setweight(to_tsvector('english', coalesce(disease_name_setswana, '')), 'A') ||
        setweight(to_tsvector('english', array_to_string(synonyms, ' ')), 'B') ||
        setweight(to_tsvector('english', array_to_string(species, ' ')), 'B') ||
        setweight(to_tsvector('english', coalesce(causative_agent->>'name', '')), 'C') ||
        setweight(to_tsvector('english', clinical_signs::text), 'C') ||
        setweight(to_tsvector('english', visual_lesions::text), 'C') ||
        setweight(to_tsvector('english', treatment_control::text), 'C')
    ) STORED;

CREATE INDEX IF NOT EXISTS idx_veterinary_cards_fts ON veterinary_cards USING GIN (search_vector);

-- Function for hybrid search (vector + keyword)
CREATE OR REPLACE FUNCTION veterinary_hybrid_search(
    query_embedding vector(768),
    query_text TEXT DEFAULT '',
    species_filter TEXT[] DEFAULT NULL,
    chunk_types_filter TEXT[] DEFAULT NULL,
    match_threshold FLOAT DEFAULT 0.3,
    match_count INT DEFAULT 10
)
RETURNS TABLE (
    id UUID,
    card_id UUID,
    chunk_type VARCHAR(50),
    text TEXT,
    metadata JSONB,
    similarity FLOAT
) LANGUAGE sql STABLE AS $$
    SELECT
        vc.id,
        vc.card_id,
        vc.chunk_type,
        vc.text,
        vc.metadata,
        1 - (vc.embedding <=> query_embedding) AS similarity
    FROM veterinary_chunks vc
    WHERE
        (species_filter IS NULL OR vc.metadata->'species' @> species_filter::jsonb)
        AND (chunk_types_filter IS NULL OR vc.chunk_type = ANY(chunk_types_filter))
        AND 1 - (vc.embedding <=> query_embedding) >= match_threshold
    ORDER BY similarity DESC
    LIMIT match_count;
$$;

-- Function for keyword-only search (fallback)
CREATE OR REPLACE FUNCTION veterinary_keyword_search(
    query_text TEXT,
    species_filter TEXT[] DEFAULT NULL,
    chunk_types_filter TEXT[] DEFAULT NULL,
    match_count INT DEFAULT 10
)
RETURNS TABLE (
    id UUID,
    card_id UUID,
    chunk_type VARCHAR(50),
    text TEXT,
    metadata JSONB,
    rank FLOAT
) LANGUAGE sql STABLE AS $$
    SELECT
        vc.id,
        vc.card_id,
        vc.chunk_type,
        vc.text,
        vc.metadata,
        ts_rank_cd(
            to_tsvector('english', vc.text),
            plainto_tsquery('english', query_text)
        ) AS rank
    FROM veterinary_chunks vc
    WHERE
        (species_filter IS NULL OR vc.metadata->'species' @> species_filter::jsonb)
        AND (chunk_types_filter IS NULL OR vc.chunk_type = ANY(chunk_types_filter))
        AND to_tsvector('english', vc.text) @@ plainto_tsquery('english', query_text)
    ORDER BY rank DESC
    LIMIT match_count;
$$;