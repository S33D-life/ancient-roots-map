
-- Prevent duplicate creation check-ins
CREATE UNIQUE INDEX IF NOT EXISTS idx_tree_checkins_creation_unique
ON public.tree_checkins (tree_id, user_id)
WHERE checkin_method = 'creation';

-- Trigger function: auto-create check-in on tree insert
CREATE OR REPLACE FUNCTION public.auto_checkin_on_tree_create()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_month INTEGER;
  v_season TEXT;
BEGIN
  IF NEW.created_by IS NULL THEN
    RETURN NEW;
  END IF;

  v_month := EXTRACT(MONTH FROM now())::INTEGER;
  v_season := CASE
    WHEN v_month IN (1, 2, 11, 12) THEN 'bare'
    WHEN v_month IN (3, 4) THEN 'bud'
    WHEN v_month IN (5) THEN 'blossom'
    WHEN v_month IN (6, 7, 8) THEN 'leaf'
    WHEN v_month IN (9, 10) THEN 'fruit'
    ELSE 'other'
  END;

  INSERT INTO public.tree_checkins (
    tree_id, user_id, latitude, longitude,
    season_stage, checkin_method, privacy, canopy_proof,
    checked_in_at
  ) VALUES (
    NEW.id, NEW.created_by, NEW.latitude, NEW.longitude,
    v_season, 'creation', 'public', false,
    now()
  )
  ON CONFLICT (tree_id, user_id) WHERE checkin_method = 'creation'
  DO NOTHING;

  RETURN NEW;
END;
$$;

-- Attach trigger
DROP TRIGGER IF EXISTS trg_auto_checkin_on_tree_create ON public.trees;
CREATE TRIGGER trg_auto_checkin_on_tree_create
AFTER INSERT ON public.trees
FOR EACH ROW
EXECUTE FUNCTION public.auto_checkin_on_tree_create();


CREATE OR REPLACE FUNCTION public.award_species_badge()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id UUID;
  v_species TEXT;
  v_badge_name TEXT;
  v_existing INTEGER;
BEGIN
  v_user_id := NEW.created_by;
  v_species := NEW.species;
  IF v_user_id IS NULL OR v_species IS NULL OR v_species = '' THEN RETURN NEW; END IF;

  -- Build badge name from species
  v_badge_name := v_species || ' Friend';

  -- Upsert badge: increment tree count
  INSERT INTO species_badges (user_id, species_key, species_name, badge_name, trees_mapped, earned_at)
  VALUES (v_user_id, lower(replace(v_species, ' ', '_')), v_species, v_badge_name, 1, now())
  ON CONFLICT (user_id, species_key) DO UPDATE
  SET trees_mapped = species_badges.trees_mapped + 1,
      updated_at = now();

  -- Award 1 species heart for new badge (first tree of this species)
  SELECT trees_mapped INTO v_existing FROM species_badges
  WHERE user_id = v_user_id AND species_key = lower(replace(v_species, ' ', '_'));

  IF v_existing = 1 THEN
    -- First tree of this species — bonus species heart
    INSERT INTO species_heart_transactions (user_id, species_family, amount, action_type, tree_id)
    VALUES (v_user_id, v_species, 1, 'species_discovery', NEW.id);
  END IF;

  RETURN NEW;
END;
$$;

ALTER TABLE public.species_badges ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TRIGGER trg_award_species_badge
  AFTER INSERT ON public.trees
  FOR EACH ROW
  EXECUTE FUNCTION public.award_species_badge();

-- Update streak tier thresholds from 1/3/7/30 to 3/7/21/90
CREATE OR REPLACE FUNCTION public.update_mapping_streak()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id UUID;
  v_streak INTEGER;
  v_longest INTEGER;
  v_last_date DATE;
  v_today DATE := CURRENT_DATE;
  v_old_tier TEXT;
  v_new_tier TEXT := 'none';
  v_hearts_bonus INTEGER := 0;
BEGIN
  v_user_id := NEW.created_by;
  IF v_user_id IS NULL THEN RETURN NEW; END IF;

  SELECT current_streak, longest_streak, last_mapped_date, streak_tier
    INTO v_streak, v_longest, v_last_date, v_old_tier
    FROM wanderer_streaks WHERE user_id = v_user_id;

  IF NOT FOUND THEN
    v_streak := 1;
    v_longest := 1;
    v_last_date := v_today;
    INSERT INTO wanderer_streaks (user_id, current_streak, longest_streak, last_mapped_date, streak_tier)
    VALUES (v_user_id, 1, 1, v_today, 'none');
  ELSE
    IF v_last_date = v_today THEN
      RETURN NEW;
    ELSIF v_last_date = v_today - 1 THEN
      v_streak := v_streak + 1;
    ELSE
      v_streak := 1;
    END IF;

    IF v_streak > v_longest THEN v_longest := v_streak; END IF;

    -- Updated tier thresholds: 3/7/21/90
    IF v_streak >= 90 THEN v_new_tier := 'guardian';
    ELSIF v_streak >= 21 THEN v_new_tier := 'young_tree';
    ELSIF v_streak >= 7 THEN v_new_tier := 'sapling';
    ELSIF v_streak >= 3 THEN v_new_tier := 'seedling';
    ELSE v_new_tier := 'none';
    END IF;

    -- Award hearts on tier upgrade
    IF v_new_tier != COALESCE(v_old_tier, 'none') AND v_new_tier != 'none' THEN
      CASE v_new_tier
        WHEN 'seedling' THEN v_hearts_bonus := 5;
        WHEN 'sapling' THEN v_hearts_bonus := 15;
        WHEN 'young_tree' THEN v_hearts_bonus := 33;
        WHEN 'guardian' THEN v_hearts_bonus := 90;
        ELSE v_hearts_bonus := 0;
      END CASE;

      IF v_hearts_bonus > 0 THEN
        INSERT INTO heart_transactions (user_id, tree_id, heart_type, amount)
        VALUES (v_user_id, NEW.id, 'streak_bonus', v_hearts_bonus);
      END IF;
    END IF;

    UPDATE wanderer_streaks
    SET current_streak = v_streak,
        longest_streak = v_longest,
        last_mapped_date = v_today,
        streak_tier = v_new_tier,
        updated_at = now()
    WHERE user_id = v_user_id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_update_mapping_streak
  AFTER INSERT ON public.trees
  FOR EACH ROW
  EXECUTE FUNCTION public.update_mapping_streak();
CREATE OR REPLACE FUNCTION public.canopy_proof_bonus()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.canopy_proof = true AND (OLD.canopy_proof IS NULL OR OLD.canopy_proof = false) THEN
    INSERT INTO heart_transactions (user_id, tree_id, heart_type, amount)
    VALUES (NEW.user_id, NEW.tree_id, 'canopy_bonus', 1);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_canopy_proof_bonus
  AFTER INSERT OR UPDATE ON public.tree_checkins
  FOR EACH ROW
  EXECUTE FUNCTION public.canopy_proof_bonus();
