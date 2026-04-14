import type { NativeRequest, NativeResponse } from "@proxy-ex/contracts";

import type { BrowserProxyAdapter } from "../api/browser-proxy";
import type { SitePolicyStorageRepository } from "./site-policy-storage";
import { createSitePolicyRule } from "./site-policy";
import type {
  RemoveSitePolicyPayload,
  SitePoliciesState,
  UpsertSitePolicyPayload
} from "../types/site-policy-control";
import {
  INTERNAL_LIST_SITE_POLICIES,
  INTERNAL_REMOVE_SITE_POLICY,
  INTERNAL_UPSERT_SITE_POLICY
} from "../types/site-policy-control";

export {
  INTERNAL_LIST_SITE_POLICIES,
  INTERNAL_REMOVE_SITE_POLICY,
  INTERNAL_UPSERT_SITE_POLICY
} from "../types/site-policy-control";

export interface SitePolicyController {
  handleRequest(request: NativeRequest<unknown>): Promise<NativeResponse<SitePoliciesState> | null>;
}

export interface SitePolicyControllerDeps {
  repository: Pick<SitePolicyStorageRepository, "loadRules" | "saveRules">;
  proxyAdapter: Pick<BrowserProxyAdapter, "setSitePolicy" | "removeSitePolicy">;
}

export function createSitePolicyController(
  deps: SitePolicyControllerDeps,
): SitePolicyController {
  return {
    async handleRequest(
      request: NativeRequest<unknown>,
    ): Promise<NativeResponse<SitePoliciesState> | null> {
      if (request.type === INTERNAL_LIST_SITE_POLICIES) {
        return createSuccessResponse(request.id, await deps.repository.loadRules());
      }

      if (request.type === INTERNAL_UPSERT_SITE_POLICY) {
        const payload = request.payload as UpsertSitePolicyPayload;
        const currentRules = await deps.repository.loadRules();
        const nextRule = createSitePolicyRule(payload.host, payload.mode, "manual");
        const nextRules = [
          ...currentRules.filter((rule) => rule.pattern !== payload.host),
          nextRule
        ];

        await deps.proxyAdapter.setSitePolicy({
          host: payload.host,
          mode: payload.mode
        });
        await deps.repository.saveRules(nextRules);

        return createSuccessResponse(request.id, nextRules);
      }

      if (request.type === INTERNAL_REMOVE_SITE_POLICY) {
        const payload = request.payload as RemoveSitePolicyPayload;
        const currentRules = await deps.repository.loadRules();
        const nextRules = currentRules.filter((rule) => rule.pattern !== payload.host);

        await deps.proxyAdapter.removeSitePolicy(payload.host);
        await deps.repository.saveRules(nextRules);

        return createSuccessResponse(request.id, nextRules);
      }

      return null;
    }
  };
}

function createSuccessResponse<TData>(
  id: string,
  data: TData,
): NativeResponse<TData> {
  return {
    id,
    ok: true,
    data,
    error: null
  };
}
