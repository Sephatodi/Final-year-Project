-- Diagnostic Records Table
-- ========================
-- Stores AI diagnostic analysis results for farmer history and audit trail

CREATE TABLE IF NOT EXISTS diagnostic_records (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    species VARCHAR(50) NOT NULL,
    age_group VARCHAR(20),
    symptoms JSONB DEFAULT '[]',
    free_text TEXT,
    region VARCHAR(100),
    season VARCHAR(20),
    herd_size INTEGER,
    affected_count INTEGER,
    duration_days INTEGER,
    images JSONB DEFAULT '[]',
    result JSONB NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_diagnostic_records_user_id ON diagnostic_records(user_id);
CREATE INDEX IF NOT EXISTS idx_diagnostic_records_species ON diagnostic_records(species);
CREATE INDEX IF NOT EXISTS idx_diagnostic_records_created_at ON diagnostic_records(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnostic_records_user_created ON diagnostic_records(user_id, created_at DESC);

-- GIN index for JSONB queries on result
CREATE INDEX IF NOT EXISTS idx_diagnostic_records_result_gin ON diagnostic_records USING GIN (result);

-- Function to get user's diagnostic summary stats
CREATE OR REPLACE FUNCTION get_user_diagnostic_stats(user_uuid UUID)
RETURNS TABLE (
    total_cases BIGINT,
    by_species JSONB,
    by_confidence JSONB,
    notifiable_alerts BIGINT,
    recent_cases_7d BIGINT
) LANGUAGE sql STABLE AS $$
    SELECT
        COUNT(*) as total_cases,
        jsonb_object_agg(species, species_count) as by_species,
        jsonb_object_agg(confidence_level, confidence_count) as by_confidence,
        SUM(CASE WHEN result->'differentials' @> '[{"biosecurityAlert":{"isNotifiable":true}}]'::jsonb THEN 1 ELSE 0 END) as notifiable_alerts,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') as recent_cases_7d
    FROM (
        SELECT
            species,
            COUNT(*) as species_count
        FROM diagnostic_records
        WHERE user_id = user_uuid
        GROUP BY species
    ) s
    CROSS JOIN LATERAL (
        SELECT
            jsonb_object_agg(dr.confidence, cnt) as confidence_level,
            jsonb_object_agg(dr.confidence, cnt) as confidence_count
        FROM (
            SELECT
                jsonb_array_elements(result->'differentials')->>'confidence' as confidence,
                COUNT(*) as cnt
            FROM diagnostic_records
            WHERE user_id = user_uuid
            GROUP BY jsonb_array_elements(result->'differentials')->>'confidence'
        ) dr
    ) c;
$$;