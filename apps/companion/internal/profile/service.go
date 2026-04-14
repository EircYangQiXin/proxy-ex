package profile

import "sync"

type ProfileRecord struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	SourceType    string `json:"sourceType,omitempty"`
	Format        string `json:"format,omitempty"`
	UpdatedAt     string `json:"updatedAt,omitempty"`
	RawContent    string `json:"rawContent,omitempty"`
	RuntimeConfig string `json:"runtimeConfig,omitempty"`
}

type SyncPayload struct {
	Profiles        []ProfileRecord `json:"profiles"`
	ActiveProfileID *string         `json:"activeProfileId"`
}

type Service struct {
	mu              sync.RWMutex
	profiles        []ProfileRecord
	activeProfileID string
}

type Summary struct {
	ActiveProfileID string `json:"activeProfileId,omitempty"`
	ProfileCount    int    `json:"profileCount"`
}

func NewService() *Service {
	return &Service{}
}

func (s *Service) ReplaceState(payload SyncPayload) Summary {
	s.mu.Lock()
	defer s.mu.Unlock()

	nextProfiles := append([]ProfileRecord(nil), payload.Profiles...)
	nextActiveProfileID := ""
	if payload.ActiveProfileID != nil {
		nextActiveProfileID = *payload.ActiveProfileID
	}
	if nextActiveProfileID != "" && !hasProfile(nextProfiles, nextActiveProfileID) {
		nextActiveProfileID = ""
	}

	s.profiles = nextProfiles
	s.activeProfileID = nextActiveProfileID

	return Summary{
		ActiveProfileID: s.activeProfileID,
		ProfileCount:    len(s.profiles),
	}
}

func (s *Service) Summary() Summary {
	s.mu.RLock()
	defer s.mu.RUnlock()

	return Summary{
		ActiveProfileID: s.activeProfileID,
		ProfileCount:    len(s.profiles),
	}
}

func (s *Service) ActiveProfile() (ProfileRecord, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	if s.activeProfileID == "" {
		return ProfileRecord{}, false
	}

	for _, profile := range s.profiles {
		if profile.ID == s.activeProfileID {
			return profile, true
		}
	}

	return ProfileRecord{}, false
}

func hasProfile(profiles []ProfileRecord, profileID string) bool {
	for _, profile := range profiles {
		if profile.ID == profileID {
			return true
		}
	}

	return false
}
