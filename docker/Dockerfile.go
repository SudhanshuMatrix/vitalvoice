FROM golang:1.22-alpine AS builder

WORKDIR /app

# Copy dependency files
COPY go.mod go.sum ./
RUN go mod download

# Copy source code
COPY . .

# Build statically linked executable
RUN CGO_ENABLED=0 GOOS=linux go build -o vitalvoice-backend .

# Stage 2: Final runner image
FROM alpine:latest
RUN apk --no-cache add ca-certificates

WORKDIR /root/
COPY --from=builder /app/vitalvoice-backend .

EXPOSE 5000

CMD ["./vitalvoice-backend"]
