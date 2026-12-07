CREATE OR REPLACE FUNCTION bod_guard_rooms_history() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE data jsonb; locked_at timestamptz;
BEGIN
    PERFORM pg_advisory_xact_lock_shared(7463812041);
    PERFORM pg_advisory_xact_lock(7463812042);
    IF TG_OP <> 'INSERT' AND TG_TABLE_NAME='room_distance_models'
       AND to_jsonb(OLD)->>'frozen_at' IS NOT NULL THEN
        RAISE EXCEPTION 'Published dependency is frozen' USING ERRCODE='23514';
    END IF;
    IF TG_TABLE_NAME='room_connections' THEN
        FOR data IN SELECT value FROM jsonb_array_elements(
            CASE WHEN TG_OP='INSERT' THEN jsonb_build_array(to_jsonb(NEW))
                 WHEN TG_OP='DELETE' THEN jsonb_build_array(to_jsonb(OLD))
                 ELSE jsonb_build_array(to_jsonb(OLD),to_jsonb(NEW)) END)
        LOOP
            SELECT frozen_at INTO locked_at FROM room_distance_models
            WHERE id=(data->>'distance_model_id')::uuid;
            IF locked_at IS NOT NULL THEN
                RAISE EXCEPTION 'Distance model is frozen' USING ERRCODE='23514';
            END IF;
        END LOOP;
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
