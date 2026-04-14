package api

import (
	"context"
	"encoding/json"
	"testing"

	"proxy-ex/apps/companion/internal/mihomo"
	"proxy-ex/apps/companion/internal/nativehost"
	"proxy-ex/apps/companion/internal/profile"
	"proxy-ex/apps/companion/internal/sitepolicy"
)

type mihomoStub struct {
	applyCalls []applyCall
	status     mihomo.Status
}

type applyCall struct {
	profileID     string
	runtimeConfig string
}

func (s *mihomoStub) ApplyConfig(profileID string, runtimeConfig string) error {
	s.applyCalls = append(s.applyCalls, applyCall{
		profileID:     profileID,
		runtimeConfig: runtimeConfig,
	})

	return nil
}

func (s *mihomoStub) ClearStagedConfig() error {
	return nil
}

func (s *mihomoStub) Start() error {
	return nil
}

func (s *mihomoStub) Stop() error {
	return nil
}

func (s *mihomoStub) Status() mihomo.Status {
	return s.status
}

func TestHandleProfilesSyncAppliesConfigThroughMihomo(t *testing.T) {
	stub := &mihomoStub{
		status: mihomo.Status{
			Running:             true,
			ControllerReachable: true,
			Mode:                "running",
		},
	}
	service := &Service{
		version:    "0.1.0-dev",
		profiles:   profile.NewService(),
		sitePolicy: sitepolicy.NewService(),
		mihomo:     stub,
	}

	payload, err := json.Marshal(map[string]any{
		"profiles": []map[string]any{
			{
				"id":            "profile-1",
				"name":          "HK Feed",
				"runtimeConfig": "mixed-port: 7892",
			},
		},
		"activeProfileId": "profile-1",
	})
	if err != nil {
		t.Fatalf("marshal payload: %v", err)
	}

	response := service.Handle(context.Background(), nativehost.Request{
		ID:      "req-sync",
		Type:    "profiles.sync",
		Payload: payload,
	})

	if !response.OK {
		t.Fatalf("expected sync success, got %#v", response.Error)
	}
	if len(stub.applyCalls) != 1 {
		t.Fatalf("expected 1 apply call, got %d", len(stub.applyCalls))
	}
	if stub.applyCalls[0].profileID != "profile-1" {
		t.Fatalf("unexpected profile id: %q", stub.applyCalls[0].profileID)
	}
	if stub.applyCalls[0].runtimeConfig != "mixed-port: 7892" {
		t.Fatalf("unexpected runtime config: %q", stub.applyCalls[0].runtimeConfig)
	}
}
