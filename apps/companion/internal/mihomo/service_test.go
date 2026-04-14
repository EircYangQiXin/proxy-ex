package mihomo

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func TestApplyConfigReloadsRunningProcess(t *testing.T) {
	tempDir := t.TempDir()
	binaryPath := filepath.Join(tempDir, "mihomo.exe")
	if err := os.WriteFile(binaryPath, []byte("placeholder"), 0o644); err != nil {
		t.Fatalf("write binary placeholder: %v", err)
	}

	var requestMethod string
	var requestQuery string
	var requestBody string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Fatalf("read request body: %v", err)
		}

		requestMethod = r.Method
		requestQuery = r.URL.RawQuery
		requestBody = string(body)
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()

	service := &Service{
		generatedDir:     tempDir,
		binaryPath:       binaryPath,
		controllerURL:    server.URL,
		httpClient:       server.Client(),
		activeProfileID:  "profile-old",
		activeConfigPath: filepath.Join(tempDir, generatedConfigFileName),
		process:          &exec.Cmd{Process: &os.Process{Pid: os.Getpid()}},
	}

	if err := service.ApplyConfig("profile-new", "mixed-port: 7892"); err != nil {
		t.Fatalf("apply config: %v", err)
	}

	if requestMethod != http.MethodPut {
		t.Fatalf("expected PUT reload request, got %q", requestMethod)
	}
	if requestQuery != "force=true" {
		t.Fatalf("expected force=true query, got %q", requestQuery)
	}
	if !strings.Contains(requestBody, generatedConfigFileName) {
		t.Fatalf("expected reload body to reference generated config, got %q", requestBody)
	}

	content, err := os.ReadFile(filepath.Join(tempDir, generatedConfigFileName))
	if err != nil {
		t.Fatalf("read staged config: %v", err)
	}
	if string(content) != "mixed-port: 7892\n" {
		t.Fatalf("unexpected staged config content: %q", string(content))
	}
}

func TestApplyConfigRestartsWhenReloadFails(t *testing.T) {
	tempDir := t.TempDir()
	binaryPath := filepath.Join(tempDir, "mihomo.exe")
	if err := os.WriteFile(binaryPath, []byte("placeholder"), 0o644); err != nil {
		t.Fatalf("write binary placeholder: %v", err)
	}

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer server.Close()

	var startCount int32
	service := &Service{
		generatedDir:  tempDir,
		binaryPath:    binaryPath,
		controllerURL: server.URL,
		httpClient:    server.Client(),
		commandFactory: func(_, _ string) *exec.Cmd {
			atomic.AddInt32(&startCount, 1)
			return exec.Command("powershell.exe", "-Command", "Start-Sleep -Seconds 60")
		},
	}

	if err := service.StageConfig("profile-old", "mixed-port: 7892"); err != nil {
		t.Fatalf("stage initial config: %v", err)
	}
	if err := service.Start(); err != nil {
		t.Fatalf("start process: %v", err)
	}
	t.Cleanup(func() {
		_ = service.Stop()
	})

	oldPID := service.process.Process.Pid
	if err := service.ApplyConfig("profile-new", "mixed-port: 7893"); err != nil {
		t.Fatalf("apply config with restart fallback: %v", err)
	}

	if atomic.LoadInt32(&startCount) < 2 {
		t.Fatalf("expected process to restart after reload failure")
	}
	if service.process == nil || service.process.Process == nil {
		t.Fatalf("expected process to stay running after restart")
	}
	if service.process.Process.Pid == oldPID {
		t.Fatalf("expected restarted process pid to change")
	}
}
