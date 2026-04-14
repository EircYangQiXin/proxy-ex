package mihomo

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	generatedConfigFileName = "active-mihomo.yaml"
	defaultControllerURL    = "http://127.0.0.1:9097"
	processStopTimeout      = 3 * time.Second
)

type Service struct {
	mu               sync.RWMutex
	generatedDir     string
	binaryPath       string
	controllerURL    string
	httpClient       *http.Client
	commandFactory   func(binaryPath string, configPath string) *exec.Cmd
	activeProfileID  string
	activeConfigPath string
	process          *exec.Cmd
	processDone      chan struct{}
}

type Status struct {
	Running             bool   `json:"running"`
	ControllerReachable bool   `json:"controllerReachable"`
	Mode                string `json:"mode"`
}

func NewService() *Service {
	return &Service{
		generatedDir: resolveGeneratedDir(),
		binaryPath:   resolveBinaryPath(),
		controllerURL: defaultControllerURL,
		httpClient: &http.Client{
			Timeout: 2 * time.Second,
		},
		commandFactory: defaultCommandFactory,
	}
}

func (s *Service) ApplyConfig(profileID string, runtimeConfig string) error {
	if err := s.StageConfig(profileID, runtimeConfig); err != nil {
		return err
	}
	if !s.isRunning() {
		return nil
	}

	reloadErr := s.reloadConfig()
	if reloadErr == nil {
		return nil
	}

	if restartErr := s.restart(); restartErr != nil {
		return fmt.Errorf("reload staged config: %w; restart fallback failed: %w", reloadErr, restartErr)
	}

	return nil
}

func (s *Service) StageConfig(profileID string, runtimeConfig string) error {
	if strings.TrimSpace(profileID) == "" {
		return errors.New("active profile id is required")
	}
	if strings.TrimSpace(runtimeConfig) == "" {
		return errors.New("runtime config is empty")
	}

	if err := os.MkdirAll(s.generatedDir, 0o755); err != nil {
		return err
	}

	configPath := filepath.Join(s.generatedDir, generatedConfigFileName)
	content := strings.TrimSpace(runtimeConfig) + "\n"
	if err := os.WriteFile(configPath, []byte(content), 0o644); err != nil {
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	s.activeProfileID = profileID
	s.activeConfigPath = configPath

	return nil
}

func (s *Service) Start() error {
	if err := s.stopIfRunning(); err != nil {
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	if strings.TrimSpace(s.activeProfileID) == "" || strings.TrimSpace(s.activeConfigPath) == "" {
		return errors.New("staged config is unavailable")
	}
	if err := validateBinaryPath(s.binaryPath); err != nil {
		return err
	}

	commandFactory := s.commandFactory
	if commandFactory == nil {
		commandFactory = defaultCommandFactory
	}

	command := commandFactory(s.binaryPath, s.activeConfigPath)
	command.Dir = filepath.Dir(s.binaryPath)
	command.Stdout = io.Discard
	command.Stderr = io.Discard
	command.Env = withSafePaths(command.Env, s.generatedDir)
	if err := command.Start(); err != nil {
		return err
	}

	done := make(chan struct{})
	s.process = command
	s.processDone = done
	go s.waitForExit(command, done)

	return nil
}

func (s *Service) Stop() error {
	s.mu.RLock()
	command := s.process
	done := s.processDone
	s.mu.RUnlock()

	if command == nil || command.Process == nil {
		return errors.New("mihomo is not running")
	}

	if err := command.Process.Kill(); err != nil && !errors.Is(err, os.ErrProcessDone) {
		return err
	}

	if done != nil {
		select {
		case <-done:
		case <-time.After(processStopTimeout):
			return errors.New("timed out waiting for mihomo to stop")
		}
	}

	return nil
}

func (s *Service) ClearStagedConfig() error {
	if err := s.stopIfRunning(); err != nil {
		return err
	}

	s.mu.Lock()
	configPath := s.activeConfigPath
	s.activeProfileID = ""
	s.activeConfigPath = ""
	s.mu.Unlock()

	if configPath == "" {
		return nil
	}

	if err := os.Remove(configPath); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}

	return nil
}

func (s *Service) Status() Status {
	s.mu.RLock()
	hasStagedConfig := s.activeConfigPath != ""
	running := isProcessRunning(s.process)
	s.mu.RUnlock()

	controllerReachable := false
	mode := "disconnected"
	switch {
	case running:
		controllerReachable = isControllerReachable()
		if controllerReachable {
			mode = "running"
		} else {
			mode = "starting"
		}
	case hasStagedConfig:
		mode = "staged"
	}

	return Status{
		Running:             running,
		ControllerReachable: controllerReachable,
		Mode:                mode,
	}
}

func (s *Service) stopIfRunning() error {
	if !s.isRunning() {
		return nil
	}

	return s.Stop()
}

func (s *Service) waitForExit(command *exec.Cmd, done chan struct{}) {
	_ = command.Wait()

	s.mu.Lock()
	if s.process == command {
		s.process = nil
		s.processDone = nil
	}
	s.mu.Unlock()

	close(done)
}

func validateBinaryPath(binaryPath string) error {
	resolvedPath := strings.TrimSpace(binaryPath)
	if resolvedPath == "" {
		return errors.New("mihomo binary path is not configured; set PROXYEX_MIHOMO_BINARY")
	}

	info, err := os.Stat(resolvedPath)
	if err != nil {
		return err
	}
	if info.IsDir() {
		return errors.New("mihomo binary path points to a directory")
	}

	return nil
}

func isControllerReachable() bool {
	client := &http.Client{
		Timeout: 300 * time.Millisecond,
	}

	response, err := client.Get(defaultControllerURL + "/version")
	if err != nil {
		return false
	}
	defer response.Body.Close()

	return response.StatusCode >= http.StatusOK && response.StatusCode < http.StatusMultipleChoices
}

func resolveGeneratedDir() string {
	if envDir := strings.TrimSpace(os.Getenv("PROXYEX_MIHOMO_GENERATED_DIR")); envDir != "" {
		return envDir
	}

	configDir, err := os.UserConfigDir()
	if err != nil {
		return filepath.Join(os.TempDir(), "ProxyEx", "generated")
	}

	return filepath.Join(configDir, "ProxyEx", "generated")
}

func resolveBinaryPath() string {
	return strings.TrimSpace(os.Getenv("PROXYEX_MIHOMO_BINARY"))
}

func defaultCommandFactory(binaryPath string, configPath string) *exec.Cmd {
	return exec.Command(binaryPath, "-f", configPath)
}

func withSafePaths(environment []string, generatedDir string) []string {
	base := append([]string(nil), environment...)
	if len(base) == 0 {
		base = os.Environ()
	}

	safePathsKey := "SAFE_PATHS="
	existingIndex := -1
	existingValue := ""
	for index, entry := range base {
		if strings.HasPrefix(entry, safePathsKey) {
			existingIndex = index
			existingValue = strings.TrimPrefix(entry, safePathsKey)
			break
		}
	}

	pathList := splitPathList(existingValue)
	if !containsPath(pathList, generatedDir) {
		pathList = append([]string{generatedDir}, pathList...)
	}

	updatedEntry := safePathsKey + strings.Join(pathList, string(os.PathListSeparator))
	if existingIndex >= 0 {
		base[existingIndex] = updatedEntry
		return base
	}

	return append(base, updatedEntry)
}

func splitPathList(value string) []string {
	if strings.TrimSpace(value) == "" {
		return []string{}
	}

	parts := strings.Split(value, string(os.PathListSeparator))
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			result = append(result, trimmed)
		}
	}

	return result
}

func containsPath(paths []string, candidate string) bool {
	for _, path := range paths {
		if strings.EqualFold(path, candidate) {
			return true
		}
	}

	return false
}

func (s *Service) isRunning() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()

	return isProcessRunning(s.process)
}

func isProcessRunning(command *exec.Cmd) bool {
	return command != nil && command.Process != nil
}

func (s *Service) reloadConfig() error {
	s.mu.RLock()
	configPath := s.activeConfigPath
	controllerURL := s.controllerURL
	httpClient := s.httpClient
	s.mu.RUnlock()

	if strings.TrimSpace(configPath) == "" {
		return errors.New("staged config path is empty")
	}
	if strings.TrimSpace(controllerURL) == "" {
		return errors.New("mihomo controller url is not configured")
	}
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 2 * time.Second}
	}

	requestBody, err := json.Marshal(map[string]string{
		"path": configPath,
	})
	if err != nil {
		return err
	}

	request, err := http.NewRequest(http.MethodPut, strings.TrimRight(controllerURL, "/")+"/configs?force=true", bytes.NewReader(requestBody))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")

	response, err := httpClient.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()

	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return fmt.Errorf("mihomo controller returned status %d", response.StatusCode)
	}

	return nil
}

func (s *Service) restart() error {
	if err := s.Stop(); err != nil {
		return err
	}

	return s.Start()
}
