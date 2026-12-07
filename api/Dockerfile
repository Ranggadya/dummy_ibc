FROM golang:1.25-alpine AS builder
WORKDIR /app

# Install git (dibutuhkan untuk go mod download dengan GOPROXY=direct)
RUN apk add --no-cache git

# Gunakan Go proxy default (proxy.golang.org) agar download modul cepat dan stabil
ENV GOPROXY=https://proxy.golang.org,direct
ENV GOSUMDB=sum.golang.org

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN go build -o api ./cmd/server

FROM alpine:latest
WORKDIR /root/

COPY --from=builder /app/api .

EXPOSE 8000
CMD ["./api"]
