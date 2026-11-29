-- Une consultation signée est figée (correction uniquement par avenant).
CREATE OR REPLACE FUNCTION artis_lock_signed_consultation() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'SIGNEE' THEN
    RAISE EXCEPTION 'Consultation % signée : modification interdite (créer un avenant)', OLD.id;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER consultation_signed_lock BEFORE UPDATE OR DELETE ON "Consultation"
  FOR EACH ROW EXECUTE FUNCTION artis_lock_signed_consultation();
