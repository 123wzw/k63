CREATE TABLE IF NOT EXISTS public.users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(255) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE OR REPLACE FUNCTION public.create_tenant_schema(tenant_id VARCHAR)
RETURNS VOID AS $$
DECLARE
    schema_name VARCHAR := 'tenant_' || tenant_id;
BEGIN
    EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', schema_name);

    EXECUTE format('
        CREATE TABLE IF NOT EXISTS %I.items (
            id SERIAL PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            description TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ', schema_name);

    EXECUTE format('
        CREATE OR REPLACE FUNCTION %I.update_updated_at_column()
        RETURNS TRIGGER AS $$func$$
        BEGIN
            NEW.updated_at = CURRENT_TIMESTAMP;
            RETURN NEW;
        END;
        $$func$$ LANGUAGE plpgsql
    ', schema_name);

    EXECUTE format('
        DROP TRIGGER IF EXISTS update_items_updated_at ON %I.items;
        CREATE TRIGGER update_items_updated_at
        BEFORE UPDATE ON %I.items
        FOR EACH ROW EXECUTE FUNCTION %I.update_updated_at_column()
    ', schema_name, schema_name, schema_name);

    RAISE NOTICE 'Schema % created successfully', schema_name;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.drop_tenant_schema(tenant_id VARCHAR)
RETURNS VOID AS $$
DECLARE
    schema_name VARCHAR := 'tenant_' || tenant_id;
BEGIN
    EXECUTE format('DROP SCHEMA IF EXISTS %I CASCADE', schema_name);
    RAISE NOTICE 'Schema % dropped successfully', schema_name;
END;
$$ LANGUAGE plpgsql;

SELECT public.create_tenant_schema('acme');
SELECT public.create_tenant_schema('beta');
SELECT public.create_tenant_schema('gamma');
