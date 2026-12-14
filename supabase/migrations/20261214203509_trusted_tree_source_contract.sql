BEGIN;

-- One stable reference per tree and normalised web URL. The stored URL is never rewritten.
CREATE FUNCTION public.tree_source_web_key(value text)
RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = '' AS $$
DECLARE
  parts text[];
  host text;
  port_no integer;
  suffix text;
  parameter text;
  parameter_key text;
BEGIN
  IF length(value) > 2000 OR value ~ '[[:space:][:cntrl:]]' OR strpos(value, chr(92)) > 0 THEN
    RETURN NULL;
  END IF;
  parts := regexp_match(value, '^(https?)://([a-z0-9.-]+)(?::([0-9]{1,5}))?([/?#].*)?$', 'i');
  IF parts IS NULL THEN RETURN NULL; END IF;
  host := lower(parts[2]);
  IF length(host) > 253
    OR host !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$'
    OR host ~ '[.](localhost|local|internal|test|invalid|example|onion|home|lan|arpa)$'
  THEN RETURN NULL; END IF;

  port_no := parts[3]::integer;
  IF port_no IS NOT NULL AND port_no NOT BETWEEN 1 AND 65535 THEN RETURN NULL; END IF;
  IF (lower(parts[1]) = 'http' AND port_no = 80)
    OR (lower(parts[1]) = 'https' AND port_no = 443) THEN port_no := NULL; END IF;
  suffix := split_part(coalesce(parts[4], ''), '#', 1);
  IF strpos(suffix, '?') > 0 THEN
    FOREACH parameter IN ARRAY string_to_array(substring(suffix FROM strpos(suffix, '?') + 1), '&') LOOP
      parameter_key := lower(split_part(parameter, '=', 1));
      IF parameter_key ~ '%|[+;]' OR parameter_key ~ '^(access[_-]?token|auth|authorization|token|signature|sig|key|api[_-]?key|credential|password|secret|code|session[_-]?id|jwt|awsaccesskeyid|googleaccessid|x-amz-.*|x-goog-.*|x-ms-.*)$'
      THEN RETURN NULL; END IF;
    END LOOP;
  END IF;
  IF strpos(coalesce(parts[4], ''), '#') > 0 AND split_part(parts[4], '#', 2) ~* '(^|[?&])((access[_-]?token|token|signature|sig|password|secret|authorization|code|session[_-]?id|jwt)|[^=&?]*%[^=&?]*)='
  THEN RETURN NULL; END IF;
  IF suffix = '' OR left(suffix, 1) = '?' THEN suffix := '/' || suffix; END IF;
  RETURN lower(parts[1]) || '://' || host || coalesce(':' || port_no::text, '') || suffix;
END;
$$;

CREATE FUNCTION public.tree_source_web_digest(value text)
RETURNS bytea LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT sha256(convert_to(public.tree_source_web_key(value), 'UTF8'));
$$;

REVOKE ALL ON FUNCTION public.tree_source_web_key(text), public.tree_source_web_digest(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tree_source_web_key(text), public.tree_source_web_digest(text) TO authenticated, service_role;

-- Fail atomically if existing references collide. Never remove or rewrite historical rows.
CREATE UNIQUE INDEX tree_sources_one_web_reference
  ON public.tree_sources (tree_id, public.tree_source_web_digest(url))
  WHERE public.tree_source_web_key(url) IS NOT NULL;

-- Preserve existing grants and the invoker projection. Every direct read follows the
-- current parent; withdrawing a tree grant immediately removes access to its sources.
CREATE POLICY "Tree sources follow their parent audience"
  ON public.tree_sources AS RESTRICTIVE FOR SELECT
  USING (public.can_read_tree_record(tree_id));
CREATE POLICY "Tree source submissions require an authorised parent"
  ON public.tree_sources AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.can_read_tree_record(tree_id));
CREATE POLICY "Tree source changes require curator and authorised parent"
  ON public.tree_sources AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.has_role((select auth.uid()), 'curator'::public.app_role) AND public.can_read_tree_record(tree_id))
  WITH CHECK (public.has_role((select auth.uid()), 'curator'::public.app_role) AND public.can_read_tree_record(tree_id));
CREATE POLICY "Tree source removal follows parent access"
  ON public.tree_sources AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.can_read_tree_record(tree_id));

CREATE FUNCTION public.enforce_tree_source_contract()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF actor IS NULL OR NOT public.can_read_tree_record(NEW.tree_id) OR NEW.research_tree_id IS NOT NULL THEN
      RAISE EXCEPTION 'Source requires an authorised individual tree' USING ERRCODE = '42501';
    END IF;
    NEW.submitted_by := actor;
    NEW.submitted_at := now();
    NEW.verification_status := 'pending';
    NEW.verified_by := NULL;
    NEW.verified_at := NULL;
    NEW.verification_notes := NULL;
    IF NEW.url IS NOT NULL AND public.tree_source_web_key(NEW.url) IS NULL THEN
      RAISE EXCEPTION 'Enter a shareable HTTP(S) source URL' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF NEW.url IS DISTINCT FROM OLD.url THEN
      RAISE EXCEPTION 'Submit a new reference to preserve the original URL' USING ERRCODE = '22023';
    END IF;
    NEW.submitted_by := OLD.submitted_by;
    NEW.submitted_at := OLD.submitted_at;
    NEW.contributor_name := OLD.contributor_name;
    NEW.contributor_email := OLD.contributor_email;
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
      IF public.has_role(actor, 'curator'::public.app_role) IS DISTINCT FROM TRUE
        OR NOT public.can_read_tree_record(NEW.tree_id) THEN
        RAISE EXCEPTION 'Source review requires a curator' USING ERRCODE = '42501';
      END IF;
      IF OLD.verification_status NOT IN ('pending', 'clarification_needed')
        OR NEW.verification_status NOT IN ('verified', 'rejected', 'clarification_needed') THEN
        RAISE EXCEPTION 'Source review must transition from an open review' USING ERRCODE = '22023';
      END IF;
      IF NEW.verification_status = 'verified' AND NEW.url IS NOT NULL AND public.tree_source_web_key(NEW.url) IS NULL THEN
        RAISE EXCEPTION 'Review requires a shareable source URL' USING ERRCODE = '22023';
      END IF;
      NEW.verified_by := actor;
      NEW.verified_at := now();
    ELSE
      NEW.verified_by := OLD.verified_by;
      NEW.verified_at := OLD.verified_at;
      NEW.verification_notes := OLD.verification_notes;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_tree_source_contract
  BEFORE INSERT OR UPDATE ON public.tree_sources
  FOR EACH ROW EXECUTE FUNCTION public.enforce_tree_source_contract();

COMMIT;
