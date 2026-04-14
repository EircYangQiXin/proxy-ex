import type { SitePolicyMode, SitePolicyRule } from "@proxy-ex/contracts";

export const INTERNAL_LIST_SITE_POLICIES = "proxyex.site-policy.list";
export const INTERNAL_UPSERT_SITE_POLICY = "proxyex.site-policy.upsert";
export const INTERNAL_REMOVE_SITE_POLICY = "proxyex.site-policy.remove";

export interface UpsertSitePolicyPayload {
  host: string;
  mode: SitePolicyMode;
}

export interface RemoveSitePolicyPayload {
  host: string;
}

export type SitePoliciesState = SitePolicyRule[];
