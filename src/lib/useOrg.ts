import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export type OrgInfo = { org_id: string; role: string; organizations: { name: string } | null };

export function useOrg() {
  const [orgs, setOrgs] = useState<OrgInfo[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from("memberships").select("org_id, role, organizations(name)");
    setOrgs((data as unknown as OrgInfo[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  return { orgs, reload: load };
}
