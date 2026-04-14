package nativehost

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
)

type Handler interface {
	Handle(ctx context.Context, request Request) Response
}

type Host struct {
	handler Handler
	input   io.Reader
	output  io.Writer
}

func NewHost(handler Handler, input io.Reader, output io.Writer) *Host {
	return &Host{
		handler: handler,
		input:   input,
		output:  output,
	}
}

func (h *Host) Serve(ctx context.Context) error {
	for {
		request, err := readMessage(h.input)
		if err != nil {
			if errors.Is(err, io.EOF) {
				return nil
			}
			return fmt.Errorf("read native message: %w", err)
		}

		response := h.handler.Handle(ctx, request)
		if err := writeMessage(h.output, response); err != nil {
			return fmt.Errorf("write native message: %w", err)
		}
	}
}

func readMessage(reader io.Reader) (Request, error) {
	var size uint32
	if err := binary.Read(reader, binary.LittleEndian, &size); err != nil {
		return Request{}, err
	}

	body := make([]byte, size)
	if _, err := io.ReadFull(reader, body); err != nil {
		return Request{}, err
	}

	var request Request
	if err := json.Unmarshal(body, &request); err != nil {
		return Request{}, err
	}

	return request, nil
}

func writeMessage(writer io.Writer, response Response) error {
	body, err := json.Marshal(response)
	if err != nil {
		return err
	}

	if err := binary.Write(writer, binary.LittleEndian, uint32(len(body))); err != nil {
		return err
	}

	_, err = writer.Write(body)
	return err
}
