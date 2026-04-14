package nativehost_test

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"testing"

	"proxy-ex/apps/companion/internal/api"
	"proxy-ex/apps/companion/internal/nativehost"
)

func TestHostServePing(t *testing.T) {
	input := new(bytes.Buffer)
	output := new(bytes.Buffer)
	host := nativehost.NewHost(
		api.NewService("0.1.0-dev"),
		input,
		output,
	)

	if err := writeRequest(input, nativehost.Request{
		ID:   "req-1",
		Type: "ping",
	}); err != nil {
		t.Fatalf("write request: %v", err)
	}

	if err := host.Serve(context.Background()); err != nil {
		t.Fatalf("serve: %v", err)
	}

	response := readResponse(t, output)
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

func TestHostServeRuntimeStatus(t *testing.T) {
	input := new(bytes.Buffer)
	output := new(bytes.Buffer)
	host := nativehost.NewHost(
		api.NewService("0.1.0-dev"),
		input,
		output,
	)

	if err := writeRequest(input, nativehost.Request{
		ID:   "req-2",
		Type: "runtime.status",
	}); err != nil {
		t.Fatalf("write request: %v", err)
	}

	if err := host.Serve(context.Background()); err != nil {
		t.Fatalf("serve: %v", err)
	}

	response := readResponse(t, output)
	if !response.OK {
		t.Fatalf("expected success response")
	}
	if response.Error != nil {
		t.Fatalf("expected nil error, got %#v", response.Error)
	}

	var payload api.RuntimeStatus
	if err := json.Unmarshal(response.Data, &payload); err != nil {
		t.Fatalf("unmarshal payload: %v", err)
	}
	if payload.SitePolicyCount != 0 {
		t.Fatalf("expected empty site policy count, got %d", payload.SitePolicyCount)
	}
}

func writeRequest(buffer *bytes.Buffer, request nativehost.Request) error {
	body, err := json.Marshal(request)
	if err != nil {
		return err
	}

	if err := binary.Write(buffer, binary.LittleEndian, uint32(len(body))); err != nil {
		return err
	}

	_, err = buffer.Write(body)
	return err
}

func readResponse(t *testing.T, buffer *bytes.Buffer) nativehost.Response {
	t.Helper()

	var size uint32
	if err := binary.Read(buffer, binary.LittleEndian, &size); err != nil {
		t.Fatalf("read size: %v", err)
	}

	body := make([]byte, size)
	if _, err := buffer.Read(body); err != nil {
		t.Fatalf("read body: %v", err)
	}

	var response nativehost.Response
	if err := json.Unmarshal(body, &response); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}

	return response
}
