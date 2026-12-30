-- Signing up as an organization created the organization but never its owner's
-- membership, so owners were told they had no organization. Do it in one place
-- for every path that creates one.
--
-- Apply this BEFORE deploying the code that uses it: createOrg no longer adds the
-- owner itself, so without the trigger new owners land outside their organization.

CREATE OR REPLACE FUNCTION public.add_org_owner_member() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.org_members (org_id, user_id, role)
  VALUES (new.id, new.owner_id, 'owner') ON CONFLICT (org_id, user_id) DO NOTHING;
  RETURN new;
END $$;
REVOKE ALL ON FUNCTION public.add_org_owner_member() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS organizations_add_owner ON public.organizations;
CREATE TRIGGER organizations_add_owner AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.add_org_owner_member();

-- Owners who are already outside their own organization.
INSERT INTO public.org_members (org_id, user_id, role)
SELECT o.id, o.owner_id, 'owner' FROM public.organizations o
WHERE NOT EXISTS (SELECT 1 FROM public.org_members m WHERE m.org_id = o.id AND m.user_id = o.owner_id)
ON CONFLICT (org_id, user_id) DO NOTHING;
