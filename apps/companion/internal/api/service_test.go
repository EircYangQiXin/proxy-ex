package api_test

import (
	"context"
	"encoding/json"
	"testing"

	"proxy-ex/apps/companion/internal/api"
	"proxy-ex/apps/companion/internal/nativehost"
)

func TestHandlePing(t *testing.T) {
	service := api.NewService("0.1.0-dev")

	response := service.Handle(context.Background(), nativehost.Request{
		ID:   "req-1",
		Type: "ping",
	})

	if !response.OK {
		t.Fatalf("expected success response")
	}
	if response.Error != nil {
		t.Fatalf("expected nil error, got %#v", response.Error)
	}

	var payload map[string]string
	if err := json.Unmarshal(response.Data, &payload); err != nil {
		t.Fatalf("unmarshal payload: %v", err)
	}
	if payload["message"] != "pong" {
		t.Fatalf("expected pong payload, got %#v", payload)
	}
}

func TestHandleRuntimeStatus(t *testing.T) {
	service := api.NewService("0.1.0-dev")

	response := service.Handle(context.Background(), nativehost.Request{
		ID:   "req-2",
		Type: "runtime.status",
	})

	if !response.OK {
		t.Fatalf("expected success response")
	}
	if response.Error != nil {
		t.Fatalf("expected nil error, got %#v", response.Error)
	}

	var status api.RuntimeStatus
	if err := json.Unmarshal(response.Data, &status); err != nil {
		t.Fatalf("unmarshal payload: %v", err)
	}
	if status.CompanionVersion != "0.1.0-dev" {
		t.Fatalf("unexpected companion version: %q", status.CompanionVersion)
	}
	if !status.NativeMessagingReady {
		t.Fatalf("expected native messaging ready")
	}
	if status.Mihomo.Running {
		t.Fatalf("mihomo should be mock offline")
	}
}

func TestHandleProfilesSyncUpdatesRuntimeStatus(t *testing.T) {
	service := api.NewService("0.1.0-dev")

	syncPayload, err := json.Marshal(map[string]any{
		"profiles": []map[string]any{
			{
				"id":         "profile-1",
				"name":       "HK Feed",
				"sourceType": "subscription",
				"format":     "v2ray-links",
				"updatedAt":  "2026-04-13T22:30:00.000Z",
				"rawContent": "vmess://abc",
				"runtimeConfig": "mixed-port: 7892\nproxies:\n  - name: HK Feed",
			},
		},
		"activeProfileId": "profile-1",
	})
	if err != nil {
		t.Fatalf("marshal sync payload: %v", err)
	}

	syncResponse := service.Handle(context.Background(), nativehost.Request{
		ID:      "req-3",
		Type:    "profiles.sync",
		Payload: syncPayload,
	})

	if !syncResponse.OK {
		t.Fatalf("expected profiles.sync success, got %#v", syncResponse.Error)
	}

	var syncSummary struct {
		ProfileCount    int    `json:"profileCount"`
		ActiveProfileID string `json:"activeProfileId,omitempty"`
	}
	if err := json.Unmarshal(syncResponse.Data, &syncSummary); err != nil {
		t.Fatalf("unmarshal sync summary: %v", err)
	}
	if syncSummary.ProfileCount != 1 {
		t.Fatalf("expected profile count 1, got %d", syncSummary.ProfileCount)
	}
	if syncSummary.ActiveProfileID != "profile-1" {
		t.Fatalf("expected active profile profile-1, got %q", syncSummary.ActiveProfileID)
	}

	statusResponse := service.Handle(context.Background(), nativehost.Request{
		ID:   "req-4",
		Type: "runtime.status",
	})

	if !statusResponse.OK {
		t.Fatalf("expected runtime.status success after sync")
	}

	var status api.RuntimeStatus
	if err := json.Unmarshal(statusResponse.Data, &status); err != nil {
		t.Fatalf("unmarshal runtime status: %v", err)
	}
	if status.ProfileCount != 1 {
		t.Fatalf("expected runtime status profile count 1, got %d", status.ProfileCount)
	}
	if status.ActiveProfileID != "profile-1" {
		t.Fatalf("expected runtime status active profile profile-1, got %q", status.ActiveProfileID)
	}
	if status.Mihomo.Mode != "staged" {
		t.Fatalf("expected mihomo mode staged, got %q", status.Mihomo.Mode)
	}
}
