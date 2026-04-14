package api

import (
	"context"
	"encoding/json"

	"proxy-ex/apps/companion/internal/mihomo"
	"proxy-ex/apps/companion/internal/nativehost"
	"proxy-ex/apps/companion/internal/profile"
	"proxy-ex/apps/companion/internal/sitepolicy"
)

type Service struct {
	version    string
	profiles   *profile.Service
	sitePolicy *sitepolicy.Service
	mihomo     mihomoRuntime
}

type mihomoRuntime interface {
	ApplyConfig(profileID string, runtimeConfig string) error
	ClearStagedConfig() error
	Start() error
	Stop() error
	Status() mihomo.Status
}

type RuntimeStatus struct {
	CompanionVersion     string        `json:"companionVersion"`
	NativeMessagingReady bool          `json:"nativeMessagingReady"`
	ProfileCount         int           `json:"profileCount"`
	ActiveProfileID      string        `json:"activeProfileId,omitempty"`
	SitePolicyCount      int           `json:"sitePolicyCount"`
	Mihomo               mihomo.Status `json:"mihomo"`
}

func NewService(version string) *Service {
	return &Service{
		version:    version,
		profiles:   profile.NewService(),
		sitePolicy: sitepolicy.NewService(),
		mihomo:     mihomo.NewService(),
	}
}

func (s *Service) Handle(ctx context.Context, request nativehost.Request) nativehost.Response {
	switch request.Type {
	case "ping":
		return s.newResponse(request.ID, map[string]string{
			"message": "pong",
			"version": s.version,
		})
	case "profiles.sync":
		var payload profile.SyncPayload
		if err := json.Unmarshal(request.Payload, &payload); err != nil {
			return nativehost.Response{
				ID:   request.ID,
				OK:   false,
				Data: nil,
				Error: &nativehost.ErrorPayload{
					Code:    "invalid_profiles_sync_payload",
					Message: err.Error(),
				},
			}
		}

		summary := s.profiles.ReplaceState(payload)
		if summary.ActiveProfileID == "" {
			if err := s.mihomo.ClearStagedConfig(); err != nil {
				return nativehost.Response{
					ID:   request.ID,
					OK:   false,
					Data: nil,
					Error: &nativehost.ErrorPayload{
						Code:    "mihomo_stage_clear_failed",
						Message: err.Error(),
					},
				}
			}

			return s.newResponse(request.ID, summary)
		}

		activeProfile, ok := s.profiles.ActiveProfile()
		if !ok {
			return nativehost.Response{
				ID:   request.ID,
				OK:   false,
				Data: nil,
				Error: &nativehost.ErrorPayload{
					Code:    "active_profile_not_found",
					Message: "active profile was not found in synced state",
				},
			}
		}
		if err := s.mihomo.ApplyConfig(summary.ActiveProfileID, activeProfile.RuntimeConfig); err != nil {
			return nativehost.Response{
				ID:   request.ID,
				OK:   false,
				Data: nil,
				Error: &nativehost.ErrorPayload{
					Code:    "mihomo_stage_config_failed",
					Message: err.Error(),
				},
			}
		}

		return s.newResponse(request.ID, summary)
	case "runtime.start":
		if err := s.mihomo.Start(); err != nil {
			return nativehost.Response{
				ID:   request.ID,
				OK:   false,
				Data: nil,
				Error: &nativehost.ErrorPayload{
					Code:    "mihomo_start_failed",
					Message: err.Error(),
				},
			}
		}

		return s.newResponse(request.ID, s.RuntimeStatus(ctx))
	case "runtime.stop":
		if err := s.mihomo.Stop(); err != nil {
			return nativehost.Response{
				ID:   request.ID,
				OK:   false,
				Data: nil,
				Error: &nativehost.ErrorPayload{
					Code:    "mihomo_stop_failed",
					Message: err.Error(),
				},
			}
		}

		return s.newResponse(request.ID, s.RuntimeStatus(ctx))
	case "runtime.status":
		return s.newResponse(request.ID, s.RuntimeStatus(ctx))
	default:
		return nativehost.Response{
			ID:   request.ID,
			OK:   false,
			Data: nil,
			Error: &nativehost.ErrorPayload{
				Code:    "unsupported_message_type",
				Message: "unsupported message type",
			},
		}
	}
}

func (s *Service) RuntimeStatus(_ context.Context) RuntimeStatus {
	summary := s.profiles.Summary()

	return RuntimeStatus{
		CompanionVersion:     s.version,
		NativeMessagingReady: true,
		ProfileCount:         summary.ProfileCount,
		ActiveProfileID:      summary.ActiveProfileID,
		SitePolicyCount:      s.sitePolicy.Count(),
		Mihomo:               s.mihomo.Status(),
	}
}

func (s *Service) newResponse(id string, payload any) nativehost.Response {
	body, err := json.Marshal(payload)
	if err != nil {
		return nativehost.Response{
			ID:   id,
			OK:   false,
			Data: nil,
			Error: &nativehost.ErrorPayload{
				Code:    "marshal_failed",
				Message: err.Error(),
			},
		}
	}

	return nativehost.Response{
		ID:    id,
		OK:    true,
		Data:  body,
		Error: nil,
	}
}
