package sitepolicy

type Service struct{}

func NewService() *Service {
	return &Service{}
}

func (s *Service) Count() int {
	return 0
}
